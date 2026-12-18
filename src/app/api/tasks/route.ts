import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Task, Workflow } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { createTaskSchema } from "@/lib/validations";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { triggerNotification } from "@/services/notification-engine";
import { User } from "@/models";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  const filter: Record<string, unknown> = {};

  if (session.role === "Employee") {
    if (!session.employeeId) return NextResponse.json({ tasks: [] });
    filter.employeeId = session.employeeId;
  } else if (session.role === "Department Manager" && session.departmentId) {
    filter.departmentId = session.departmentId;
  }

  const workflowId = req.nextUrl.searchParams.get("workflowId");
  const status = req.nextUrl.searchParams.get("status");
  if (workflowId) filter.workflowId = workflowId;
  if (status && status !== "All") filter.status = status;

  const tasks = await Task.find(filter)
    .populate("departmentId", "name code")
    .populate("workflowId", "title category")
    .sort({ dueDate: 1 })
    .lean();

  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  const body = await req.json();
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const wf = await Workflow.findById(parsed.data.workflowId);
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  const existingCount = await Task.countDocuments({ workflowId: wf._id });
  const task = await Task.create({
    ...parsed.data,
    employeeId: parsed.data.employeeId || wf.employeeId,
    dueDate: new Date(parsed.data.dueDate),
    orderIndex: existingCount,
  });

  await recalculateWorkflowDependencies(wf._id);
  await runExceptionScan({ workflowId: wf._id.toString(), actorName: session.name });

  const affectedUsers = task.employeeId
    ? await User.find({ employeeId: task.employeeId }).select("_id").lean()
    : [];
  const affectedUserIds = affectedUsers.map((u) => u._id.toString());

  await triggerNotification({
    eventKey: `task-created:${task._id.toString()}`,
    type: "Task Assigned",
    category: "Task assignments",
    severity: "Medium",
    title: `New Task Assigned: ${task.title}`,
    message: `Assigned to ${task.ownerName} in "${wf.title}".`,
    entityType: "Task",
    entityId: task._id,
    actionUrl: `/dependency-map?workflowId=${wf._id.toString()}`,
    recipientRole: "Department Manager",
  });

  await publishRealtimeEvent({
    type: "TASK_CREATED",
    actorUserId: session.userId,
    entityId: task._id.toString(),
    entityType: "Task",
    affectedUserIds,
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: task.departmentId.toString(),
    summaryFields: { title: task.title, ownerName: task.ownerName },
  });

  return NextResponse.json({ task }, { status: 201 });
}
