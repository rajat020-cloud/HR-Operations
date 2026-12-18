import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Task, TaskDependency, Workflow } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { getDependencyImpactAnalysis } from "@/services/dependency-engine";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("workflow");

  await connectDB();

  const wf = await Workflow.findById(id).lean();
  if (!wf) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  if (
    session.role === "Department Manager" &&
    (wf.category === "Recruitment Process" ||
      (session.departmentId && wf.departmentId.toString() !== session.departmentId))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [tasks, dependencies, impact] = await Promise.all([
    Task.find({ workflowId: id }).populate("departmentId", "name code").sort({ orderIndex: 1 }).lean(),
    TaskDependency.find({ workflowId: id }).lean(),
    getDependencyImpactAnalysis(id),
  ]);

  return NextResponse.json({
    tasks,
    dependencies,
    originalBlockers: impact.originalBlockers.map((b) => ({
      blockerTaskId: b.blockerTask._id,
      blockerTitle: b.blockerTask.title,
      downstreamCount: b.downstreamCount,
      downstreamTaskIds: b.downstreamTasks.map((t) => t._id),
      summary: b.summary,
    })),
  });
}
