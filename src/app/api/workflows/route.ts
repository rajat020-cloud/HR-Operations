import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Workflow, Task, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { createWorkflowSchema } from "@/lib/validations";
import { createWorkflowFromTemplate } from "@/services/workflow-engine";
import { ensureSeeded } from "@/services/seed-service";
import { publishRealtimeEvent } from "@/services/realtime-engine";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const status = req.nextUrl.searchParams.get("status");
  const category = req.nextUrl.searchParams.get("category");

  if (
    category === "Recruitment Process" &&
    session.role !== "Admin" &&
    session.role !== "HR Manager"
  ) {
    return NextResponse.json(
      { error: "Forbidden: recruitment records are restricted to HR and Admin roles" },
      { status: 403 }
    );
  }

  const filter: Record<string, unknown> = {};
  if (session.role === "Employee") {
    if (!session.employeeId) {
      return NextResponse.json({ workflows: [] });
    }
    filter.employeeId = session.employeeId;
    filter.category = { $ne: "Recruitment Process" };
  } else if (session.role === "Department Manager") {
    if (session.departmentId) filter.departmentId = session.departmentId;
    filter.category = { $ne: "Recruitment Process" };
  }

  if (status && status !== "All") filter.status = status;
  if (category && category !== "All") filter.category = category;

  const workflows = await Workflow.find(filter)
    .populate("employeeId", "name roleTitle joiningDate status")
    .populate("departmentId", "name code")
    .sort({ createdAt: -1 })
    .lean();

  const wfIds = workflows.map((w) => w._id);
  const tasks = await Task.find({ workflowId: { $in: wfIds } }).lean();

  const taskStatsByWf = new Map<string, { total: number; completed: number; blocked: number; overdue: number }>();
  for (const t of tasks) {
    const id = t.workflowId.toString();
    const s = taskStatsByWf.get(id) ?? { total: 0, completed: 0, blocked: 0, overdue: 0 };
    s.total++;
    if (t.status === "Completed") s.completed++;
    if (t.status === "Blocked") s.blocked++;
    if (t.status === "Overdue") s.overdue++;
    taskStatsByWf.set(id, s);
  }

  const enriched = workflows.map((w) => ({
    ...w,
    taskStats: taskStatsByWf.get(w._id.toString()) ?? { total: 0, completed: 0, blocked: 0, overdue: 0 },
  }));

  return NextResponse.json({ workflows: enriched });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  const body = await req.json();
  const parsed = createWorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  if (
    parsed.data.category === "Recruitment Process" &&
    session.role !== "Admin" &&
    session.role !== "HR Manager"
  ) {
    return NextResponse.json(
      { error: "Forbidden: only HR Manager or Admin can create recruitment workflows" },
      { status: 403 }
    );
  }

  const workflow = await createWorkflowFromTemplate({
    ...parsed.data,
    targetDate: parsed.data.targetDate ? new Date(parsed.data.targetDate) : undefined,
    customTasks: parsed.data.customTasks?.map((t) => ({
      ...t,
      dueDate: new Date(t.dueDate),
    })),
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "CREATE_WORKFLOW",
    entityType: "Workflow",
    entityId: workflow._id.toString(),
    newState: { title: workflow.title, category: workflow.category },
  });

  await publishRealtimeEvent({
    type: "WORKFLOW_UPDATED",
    actorUserId: session.userId,
    entityId: workflow._id.toString(),
    entityType: "Workflow",
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: workflow.departmentId.toString(),
    summaryFields: { title: workflow.title, status: workflow.status },
  });

  return NextResponse.json({ workflow }, { status: 201 });
}
