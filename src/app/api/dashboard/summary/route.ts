import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { Workflow, Exception, Task, Department, Approval } from "@/models";

export async function GET() {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const unresolvedStatuses = ["Open", "Investigating", "Action Required", "Awaiting Approval"];

  const wfFilter: Record<string, unknown> = { status: { $in: ["Active", "At Risk"] } };
  const excFilter: Record<string, unknown> = { status: { $in: unresolvedStatuses } };
  const taskFilter: Record<string, unknown> = {};

  if (session.role === "Employee" && session.employeeId) {
    wfFilter.employeeId = session.employeeId;
    excFilter.affectedEmployeeId = session.employeeId;
    taskFilter.employeeId = session.employeeId;
  } else if (session.role === "Department Manager" && session.departmentId) {
    wfFilter.departmentId = session.departmentId;
    excFilter.responsibleDepartmentId = session.departmentId;
    taskFilter.departmentId = session.departmentId;
  }

  const [
    activeWorkflows,
    openExceptions,
    resolvedExceptions,
    overdueTasksCount,
    blockedTasksCount,
    pendingApprovalsCount,
    departments,
  ] = await Promise.all([
    Workflow.find(wfFilter).lean(),
    Exception.find(excFilter)
      .sort({ riskScore: -1 })
      .populate("affectedEmployeeId", "name roleTitle joiningDate")
      .populate("affectedWorkflowId", "title category status")
      .populate("responsibleDepartmentId", "name code")
      .lean(),
    Exception.find({ status: "Resolved", resolvedAt: { $exists: true } }).lean(),
    Task.countDocuments({ ...taskFilter, status: "Overdue" }),
    Task.countDocuments({ ...taskFilter, status: "Blocked" }),
    Approval.countDocuments({ status: "Pending" }),
    Department.find().lean(),
  ]);

  const criticalExceptions = openExceptions.filter((e) => e.severity === "Critical");
  const atRiskWorkflows = activeWorkflows.filter((w) => w.status === "At Risk");
  const atRiskEmployeeIds = new Set(
    openExceptions
      .map((e) => e.affectedEmployeeId?._id?.toString())
      .filter(Boolean)
  );

  // Average Resolution Time (in hours) from resolved exceptions
  let avgResolutionHours = 0;
  if (resolvedExceptions.length > 0) {
    const totalHours = resolvedExceptions.reduce((acc, e) => {
      const start = new Date(e.detectedAt).getTime();
      const end = e.resolvedAt ? new Date(e.resolvedAt).getTime() : start;
      return acc + Math.max(1, (end - start) / (1000 * 60 * 60));
    }, 0);
    avgResolutionHours = Math.round((totalHours / resolvedExceptions.length) * 10) / 10;
  }

  // Transparent Operational Health Score (0-100)
  const slaBreaches = openExceptions.filter((e) => e.riskBreakdown?.slaBreached).length;
  const penalties = {
    criticalExceptions: criticalExceptions.length * 10,
    overdueTasks: overdueTasksCount * 4,
    atRiskWorkflows: atRiskWorkflows.length * 5,
    unresolvedDependencies: blockedTasksCount * 4,
    slaBreaches: slaBreaches * 5,
  };
  const totalPenalty =
    penalties.criticalExceptions +
    penalties.overdueTasks +
    penalties.atRiskWorkflows +
    penalties.unresolvedDependencies +
    penalties.slaBreaches;

  const healthScore = Math.max(12, Math.min(100, 100 - totalPenalty));

  return NextResponse.json({
    kpis: {
      totalActiveWorkflows: activeWorkflows.length,
      openExceptions: openExceptions.length,
      criticalExceptions: criticalExceptions.length,
      atRiskEmployees: atRiskEmployeeIds.size,
      overdueTasks: overdueTasksCount,
      avgResolutionHours,
      pendingApprovals: pendingApprovalsCount,
    },
    health: {
      score: healthScore,
      status: healthScore >= 80 ? "Healthy" : healthScore >= 55 ? "Attention Required" : "At Risk",
      formula: "100 - (Critical*10 + Overdue*4 + AtRiskWorkflows*5 + BlockedDeps*4 + SLABreaches*5)",
      penalties,
      counts: {
        criticalExceptions: criticalExceptions.length,
        overdueTasks: overdueTasksCount,
        atRiskWorkflows: atRiskWorkflows.length,
        unresolvedDependencies: blockedTasksCount,
        slaBreaches,
      },
    },
    topExceptions: openExceptions.slice(0, 6),
    departmentsCount: departments.length,
  });
}
