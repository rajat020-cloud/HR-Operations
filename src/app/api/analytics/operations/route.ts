import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { Workflow, Task, Exception } from "@/models";

export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const [workflows, tasks, exceptions] = await Promise.all([
    Workflow.find().lean(),
    Task.find().lean(),
    Exception.find().lean(),
  ]);

  const statusDistribution = ["Active", "At Risk", "Completed", "Draft", "Deactivated"].map(
    (status) => ({
      status,
      count: workflows.filter((w) => w.status === status).length,
    })
  );

  const taskStatusDistribution = ["Completed", "Pending", "In Progress", "Blocked", "Overdue"].map(
    (status) => ({
      status,
      count: tasks.filter((t) => t.status === status).length,
    })
  );

  const severityDistribution = ["Critical", "High", "Medium", "Low"].map((severity) => ({
    severity,
    count: exceptions.filter((e) => e.severity === severity && e.status !== "Resolved" && e.status !== "Dismissed").length,
  }));

  return NextResponse.json({
    statusDistribution,
    taskStatusDistribution,
    severityDistribution,
    totals: {
      workflows: workflows.length,
      tasks: tasks.length,
      exceptions: exceptions.length,
    },
  });
}
