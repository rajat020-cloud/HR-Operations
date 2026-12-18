import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { Exception, Department, Task, Workflow } from "@/models";
import { subDays, format } from "date-fns";

export async function GET() {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const unresolvedStatuses = ["Open", "Investigating", "Action Required", "Awaiting Approval"];
  const isDeptMgr = session.role === "Department Manager" && session.departmentId;

  const [exceptions, departments, tasks, workflows] = await Promise.all([
    Exception.find(isDeptMgr ? { responsibleDepartmentId: session.departmentId } : {}).lean(),
    Department.find(isDeptMgr ? { _id: session.departmentId } : {}).lean(),
    Task.find(isDeptMgr ? { departmentId: session.departmentId } : {}).lean(),
    Workflow.find(isDeptMgr ? { departmentId: session.departmentId, category: { $ne: "Recruitment Process" } } : {}).lean(),
  ]);

  const openExceptions = exceptions.filter((e) => unresolvedStatuses.includes(e.status));

  // 1. Exceptions by category
  const catMap = new Map<string, number>();
  for (const e of openExceptions) {
    catMap.set(e.category, (catMap.get(e.category) ?? 0) + 1);
  }
  const exceptionsByCategory = [...catMap.entries()].map(([category, count]) => ({
    category,
    count,
  }));

  // 2. Department-wise unresolved issues
  const deptMap = new Map(departments.map((d) => [d._id.toString(), d.name]));
  const deptIssues = new Map<string, { department: string; openExceptions: number; overdueTasks: number; blockedTasks: number }>();
  for (const d of departments) {
    deptIssues.set(d.name, { department: d.name, openExceptions: 0, overdueTasks: 0, blockedTasks: 0 });
  }
  for (const e of openExceptions) {
    const name = e.responsibleDepartmentId ? deptMap.get(e.responsibleDepartmentId.toString()) : undefined;
    if (name && deptIssues.has(name)) deptIssues.get(name)!.openExceptions++;
  }
  for (const t of tasks) {
    const name = deptMap.get(t.departmentId.toString());
    if (name && deptIssues.has(name)) {
      if (t.status === "Overdue") deptIssues.get(name)!.overdueTasks++;
      if (t.status === "Blocked") deptIssues.get(name)!.blockedTasks++;
    }
  }

  // 3. Weekly exception trends (last 7 days)
  const weeklyTrends = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const day = subDays(now, i);
    const label = format(day, "MMM dd");
    const dayStr = format(day, "yyyy-MM-dd");
    const detected = exceptions.filter(
      (e) => format(new Date(e.detectedAt), "yyyy-MM-dd") === dayStr
    ).length;
    const resolved = exceptions.filter(
      (e) => e.resolvedAt && format(new Date(e.resolvedAt), "yyyy-MM-dd") === dayStr
    ).length;
    weeklyTrends.push({ day: label, detected, resolved });
  }

  // 4. Workflow completion rates by category
  const wfCatMap = new Map<string, { category: string; total: number; completed: number; avgProgress: number }>();
  for (const wf of workflows) {
    const cur = wfCatMap.get(wf.category) ?? { category: wf.category, total: 0, completed: 0, avgProgress: 0 };
    cur.total++;
    if (wf.status === "Completed") cur.completed++;
    cur.avgProgress += wf.progress;
    wfCatMap.set(wf.category, cur);
  }
  const workflowCompletionRates = [...wfCatMap.values()].map((item) => ({
    category: item.category.replace("New Employee ", "").replace("Employee ", ""),
    completionRate: Math.round(item.avgProgress / Math.max(1, item.total)),
    total: item.total,
  }));

  return NextResponse.json({
    exceptionsByCategory,
    departmentIssues: [...deptIssues.values()],
    weeklyTrends,
    workflowCompletionRates,
  });
}
