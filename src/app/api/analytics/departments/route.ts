import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { Department, Exception, Task, Workflow } from "@/models";

export async function GET() {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const deptFilter =
    session.role === "Department Manager" && session.departmentId
      ? { _id: session.departmentId }
      : {};

  const [departments, exceptions, tasks, workflows] = await Promise.all([
    Department.find(deptFilter).lean(),
    Exception.find().lean(),
    Task.find().lean(),
    Workflow.find().lean(),
  ]);

  const unresolvedStatuses = ["Open", "Investigating", "Action Required", "Awaiting Approval"];

  const rows = departments.map((dept) => {
    const id = dept._id.toString();
    const deptExcs = exceptions.filter(
      (e) => e.responsibleDepartmentId?.toString() === id && unresolvedStatuses.includes(e.status)
    );
    const deptTasks = tasks.filter((t) => t.departmentId.toString() === id);
    const deptWfs = workflows.filter((w) => w.departmentId.toString() === id);
    const overdue = deptTasks.filter((t) => t.status === "Overdue").length;
    const blocked = deptTasks.filter((t) => t.status === "Blocked").length;
    const completed = deptTasks.filter((t) => t.status === "Completed").length;

    return {
      departmentId: id,
      name: dept.name,
      code: dept.code,
      headName: dept.headName,
      slaDefaultHours: dept.slaDefaultHours,
      openExceptions: deptExcs.length,
      criticalExceptions: deptExcs.filter((e) => e.severity === "Critical").length,
      overdueTasks: overdue,
      blockedTasks: blocked,
      completedTasks: completed,
      totalTasks: deptTasks.length,
      activeWorkflows: deptWfs.filter((w) => w.status === "Active" || w.status === "At Risk").length,
    };
  });

  return NextResponse.json({ departments: rows });
}
