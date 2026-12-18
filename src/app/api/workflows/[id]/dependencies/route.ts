import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Task, TaskDependency } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { getDependencyImpactAnalysis } from "@/services/dependency-engine";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth();
  if (error) return error;

  const { id } = await context.params;
  await connectDB();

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
