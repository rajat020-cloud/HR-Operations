import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { Workflow, Task, TaskDependency } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { getDependencyImpactAnalysis } from "@/services/dependency-engine";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";

const patchWorkflowSchema = z.object({
  title: z.string().min(3).optional(),
  priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
  status: z.enum(["Draft", "Active", "At Risk", "Completed", "Deactivated"]).optional(),
  ownerName: z.string().min(2).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("workflow");

  await connectDB();

  const workflow = await Workflow.findById(id)
    .populate("employeeId", "name roleTitle joiningDate status")
    .populate("departmentId", "name code")
    .lean();

  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  if (
    session.role === "Employee" &&
    workflow.employeeId?._id?.toString() !== session.employeeId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (
    session.role === "Department Manager" &&
    (workflow.category === "Recruitment Process" ||
      (session.departmentId && workflow.departmentId?._id?.toString() !== session.departmentId))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [tasks, dependencies, impact] = await Promise.all([
    Task.find({ workflowId: id }).populate("departmentId", "name code").sort({ orderIndex: 1 }).lean(),
    TaskDependency.find({ workflowId: id }).lean(),
    getDependencyImpactAnalysis(id),
  ]);

  return NextResponse.json({
    workflow,
    tasks,
    dependencies,
    impact: {
      originalBlockers: impact.originalBlockers.map((b) => ({
        blockerTaskId: b.blockerTask._id,
        blockerTitle: b.blockerTask.title,
        downstreamCount: b.downstreamCount,
        downstreamTaskIds: b.downstreamTasks.map((t) => t._id),
        summary: b.summary,
      })),
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("workflow");

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = patchWorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  await connectDB();
  const workflow = await Workflow.findByIdAndUpdate(id, parsed.data, { new: true }).lean();
  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  return NextResponse.json({ workflow });
}
