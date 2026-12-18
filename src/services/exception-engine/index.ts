import { Types } from "mongoose";
import {
  Workflow,
  Task,
  Employee,
  Approval,
  Exception,
  ExceptionCategory,
  ExceptionSeverity,
  ExceptionStatus,
  IRiskBreakdown,
  IWorkflow,
  WorkflowStatus,
  ITask,
} from "@/models";
import {
  recalculateWorkflowDependencies,
  getDependencyImpactAnalysis,
} from "@/services/dependency-engine";
import { triggerNotification } from "@/services/notification-engine";

export interface RiskWeights {
  businessImpact: number; // default 25
  deadlineProximity: number; // default 25
  blockedDependencies: number; // default 25
  workflowCriticality: number; // default 15
  slaBreach: number; // default 10
}

export const DEFAULT_RISK_WEIGHTS: RiskWeights = {
  businessImpact: 25,
  deadlineProximity: 25,
  blockedDependencies: 25,
  workflowCriticality: 15,
  slaBreach: 10,
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function calculateOperationalRiskScore(params: {
  dueDate?: Date | null;
  blockedCount: number;
  workflowPriority: "Critical" | "High" | "Medium" | "Low";
  isMandatory: boolean;
  slaBreached: boolean;
  weights?: RiskWeights;
}): { riskScore: number; severity: ExceptionSeverity; riskBreakdown: IRiskBreakdown } {
  const w = params.weights ?? DEFAULT_RISK_WEIGHTS;
  const now = Date.now();

  // 1. Business impact (0..w.businessImpact)
  const businessImpact = params.isMandatory
    ? w.businessImpact
    : Math.round(w.businessImpact * 0.6);

  // 2. Deadline proximity (0..w.deadlineProximity)
  let deadlineProximity = Math.round(w.deadlineProximity * 0.35);
  if (params.dueDate) {
    const hoursUntilDue = (new Date(params.dueDate).getTime() - now) / (1000 * 60 * 60);
    if (hoursUntilDue <= 0) {
      deadlineProximity = w.deadlineProximity; // Already overdue
    } else if (hoursUntilDue <= 24) {
      deadlineProximity = Math.round(w.deadlineProximity * 0.9);
    } else if (hoursUntilDue <= 72) {
      deadlineProximity = Math.round(w.deadlineProximity * 0.7);
    } else if (hoursUntilDue <= 120) {
      deadlineProximity = Math.round(w.deadlineProximity * 0.45);
    }
  }

  // 3. Blocked dependent tasks (0..w.blockedDependencies)
  const blockedRatio = clamp(params.blockedCount / 3, 0, 1);
  const blockedDependencies = Math.round(w.blockedDependencies * blockedRatio);

  // 4. Workflow criticality (0..w.workflowCriticality)
  const critMap = { Critical: 1, High: 0.85, Medium: 0.55, Low: 0.25 };
  const workflowCriticality = Math.round(
    w.workflowCriticality * (critMap[params.workflowPriority] ?? 0.55)
  );

  // 5. SLA breach (0 or w.slaBreach)
  const slaScore = params.slaBreached ? w.slaBreach : 0;

  const riskScore = clamp(
    businessImpact + deadlineProximity + blockedDependencies + workflowCriticality + slaScore,
    5,
    100
  );

  let severity: ExceptionSeverity = "Low";
  if (riskScore >= 80) severity = "Critical";
  else if (riskScore >= 60) severity = "High";
  else if (riskScore >= 35) severity = "Medium";

  return {
    riskScore,
    severity,
    riskBreakdown: {
      businessImpact,
      deadlineProximity,
      blockedDependenciesCount: params.blockedCount,
      workflowCriticality,
      slaBreached: params.slaBreached,
      weights: {
        businessImpact: w.businessImpact,
        deadlineProximity: w.deadlineProximity,
        blockedDependencies: w.blockedDependencies,
        workflowCriticality: w.workflowCriticality,
        slaBreach: w.slaBreach,
      },
    },
  };
}

function inferCategoryForTask(workflow: IWorkflow, task: ITask): ExceptionCategory {
  const titleLower = task.title.toLowerCase();
  if (titleLower.includes("it account") || titleLower.includes("access") || titleLower.includes("laptop")) {
    return "IT access provisioning delays";
  }
  if (titleLower.includes("interview") || titleLower.includes("feedback")) {
    return "Interview feedback delays";
  }
  if (titleLower.includes("document") || titleLower.includes("verification")) {
    return "Missing documentation";
  }
  if (titleLower.includes("training") || titleLower.includes("induction")) {
    return "Training completion delays";
  }
  if (titleLower.includes("approval") || task.requiresApproval) {
    return "Approval delays";
  }

  switch (workflow.category) {
    case "New Employee Onboarding":
      return "Onboarding delays";
    case "Recruitment Process":
      return "Recruitment bottlenecks";
    case "Employee Transfer":
      return "Employee transfer delays";
    case "Employee Offboarding":
      return "Offboarding gaps";
    case "Training and Development":
      return "Training completion delays";
    case "Employee Document Verification":
      return "Missing documentation";
    default:
      return "SLA violations";
  }
}

async function getNextExceptionCode(): Promise<string> {
  const last = await Exception.findOne().sort({ createdAt: -1, exceptionCode: -1 }).lean();
  if (!last || !last.exceptionCode) return "EXC-1001";
  const match = last.exceptionCode.match(/EXC-(\d+)/);
  const nextNum = match ? parseInt(match[1], 10) + 1 : 1001;
  return `EXC-${nextNum}`;
}

interface CandidateException {
  fingerprint: string;
  title: string;
  description: string;
  category: ExceptionCategory;
  severity: ExceptionSeverity;
  riskScore: number;
  riskBreakdown: IRiskBreakdown;
  rootCause: string;
  rootBlockerTaskId?: Types.ObjectId;
  affectedWorkflowId?: Types.ObjectId;
  affectedEmployeeId?: Types.ObjectId;
  responsibleDepartmentId?: Types.ObjectId;
  responsibleOwnerName: string;
  dueDate?: Date;
  relatedTaskIds: Types.ObjectId[];
  blockedTaskIds: Types.ObjectId[];
  recommendedResolution: string;
  isDemoData: boolean;
}

async function upsertException(candidate: CandidateException, actorName: string) {
  const unresolvedStatuses: ExceptionStatus[] = [
    "Open",
    "Investigating",
    "Action Required",
    "Awaiting Approval",
  ];
  const existing = await Exception.findOne({
    fingerprint: candidate.fingerprint,
    status: { $in: unresolvedStatuses },
  });

  if (existing) {
    existing.riskScore = candidate.riskScore;
    existing.severity = candidate.severity;
    existing.riskBreakdown = candidate.riskBreakdown;
    existing.blockedTaskIds = candidate.blockedTaskIds;
    existing.relatedTaskIds = candidate.relatedTaskIds;
    existing.description = candidate.description;
    existing.rootCause = candidate.rootCause;
    await existing.save();
    return { created: false, updated: true, exception: existing };
  }

  const exceptionCode = await getNextExceptionCode();
  const created = await Exception.create({
    ...candidate,
    exceptionCode,
    status: "Open",
    detectedAt: new Date(),
    resolutionHistory: [
      {
        action: "Exception Detected",
        actorName,
        newStatus: "Open",
        note: `Deterministic scan detected ${candidate.category} (Operational Risk Score: ${candidate.riskScore}/100).`,
        timestamp: new Date(),
      },
    ],
  });

  if (created.severity === "Critical" || created.severity === "High") {
    await triggerNotification({
      eventKey: `exc-created:${created.fingerprint}:${created._id.toString()}`,
      type: created.severity === "Critical" ? "Critical Exception" : "SLA Breached",
      severity: created.severity,
      title: `${created.severity} Exception: ${created.title}`,
      message: created.rootCause,
      entityType: "Exception",
      entityId: created._id,
      recipientRole: created.severity === "Critical" ? "Admin" : "HR Manager",
      escalationLevel: created.severity === "Critical" ? 3 : 2,
      isDemoData: created.isDemoData,
    });
  }

  return { created: true, updated: false, exception: created };
}

/**
 * Runs deterministic exception detection across active workflows, tasks, dependencies,
 * employee joining/exit timelines, and pending approvals.
 */
export async function runExceptionScan(options?: {
  workflowId?: string;
  actorName?: string;
  weights?: RiskWeights;
}) {
  const actorName = options?.actorName ?? "Sentinel Detection Engine";
  const weights = options?.weights ?? DEFAULT_RISK_WEIGHTS;
  const now = new Date();

  const workflows: IWorkflow[] = options?.workflowId
    ? await Workflow.find({ _id: options.workflowId })
    : await Workflow.find({ status: { $in: ["Active", "At Risk"] as WorkflowStatus[] } });

  let createdCount = 0;
  let updatedCount = 0;
  let scannedWorkflows = 0;

  for (const wf of workflows) {
    scannedWorkflows++;
    await recalculateWorkflowDependencies(wf._id);
    const { originalBlockers, blockedTaskIds } = await getDependencyImpactAnalysis(wf._id);
    const tasks = await Task.find({ workflowId: wf._id });
    const employee = wf.employeeId ? await Employee.findById(wf.employeeId) : null;

    // Rule 1: Root Dependency Blocker (avoid creating duplicate alerts for downstream tasks)
    for (const blocker of originalBlockers) {
      const bt = blocker.blockerTask;
      const slaBreached = bt.dueDate ? new Date(bt.dueDate) < now : false;
      const { riskScore, severity, riskBreakdown } = calculateOperationalRiskScore({
        dueDate: bt.dueDate,
        blockedCount: blocker.downstreamCount,
        workflowPriority: wf.priority,
        isMandatory: bt.isMandatory,
        slaBreached,
        weights,
      });

      const empPrefix = employee ? `${employee.name}: ` : "";
      const res = await upsertException(
        {
          fingerprint: `blocker:${wf._id.toString()}:${bt._id.toString()}`,
          title: `${empPrefix}${bt.title} blocking ${blocker.downstreamCount} downstream ${blocker.downstreamCount === 1 ? "task" : "tasks"}`,
          description: blocker.summary,
          category: inferCategoryForTask(wf, bt),
          severity,
          riskScore,
          riskBreakdown,
          rootCause: `${bt.title} is ${bt.status.toLowerCase()} and serves as a mandatory prerequisite for ${blocker.downstreamTasks.map((t) => t.title).join(", ")}.`,
          rootBlockerTaskId: bt._id,
          affectedWorkflowId: wf._id,
          affectedEmployeeId: wf.employeeId,
          responsibleDepartmentId: bt.departmentId,
          responsibleOwnerName: bt.ownerName,
          dueDate: bt.dueDate,
          relatedTaskIds: [bt._id, ...blocker.downstreamTasks.map((t) => t._id)],
          blockedTaskIds: blocker.downstreamTasks.map((t) => t._id),
          recommendedResolution: `Prioritise and complete "${bt.title}" (assigned to ${bt.ownerName}) to immediately unblock ${blocker.downstreamTasks.map((t) => t.title).join(" and ")}.`,
          isDemoData: wf.isDemoData,
        },
        actorName
      );
      if (res.created) createdCount++;
      if (res.updated) updatedCount++;
    }

    // Rule 2: Overdue standalone tasks (not already covered as a downstream blocked task or root blocker)
    const rootBlockerIds = new Set(originalBlockers.map((b) => b.blockerTask._id.toString()));
    for (const task of tasks) {
      if (task.status === "Completed") continue;
      const tid = task._id.toString();
      if (blockedTaskIds.has(tid) || rootBlockerIds.has(tid)) continue;

      if (task.status === "Overdue" || (task.dueDate && new Date(task.dueDate) < now)) {
        const { riskScore, severity, riskBreakdown } = calculateOperationalRiskScore({
          dueDate: task.dueDate,
          blockedCount: 0,
          workflowPriority: wf.priority,
          isMandatory: task.isMandatory,
          slaBreached: true,
          weights,
        });

        const empPrefix = employee ? `${employee.name}: ` : "";
        const res = await upsertException(
          {
            fingerprint: `overdue:${wf._id.toString()}:${tid}`,
            title: `${empPrefix}${task.title} is overdue`,
            description: `Task "${task.title}" in workflow "${wf.title}" exceeded its deadline (${new Date(task.dueDate).toLocaleDateString()}).`,
            category: inferCategoryForTask(wf, task),
            severity,
            riskScore,
            riskBreakdown,
            rootCause: `Task "${task.title}" assigned to ${task.ownerName} was not completed before its SLA due date.`,
            rootBlockerTaskId: task._id,
            affectedWorkflowId: wf._id,
            affectedEmployeeId: wf.employeeId,
            responsibleDepartmentId: task.departmentId,
            responsibleOwnerName: task.ownerName,
            dueDate: task.dueDate,
            relatedTaskIds: [task._id],
            blockedTaskIds: [],
            recommendedResolution: `Send reminder to ${task.ownerName} or escalate to the department manager to complete "${task.title}".`,
            isDemoData: wf.isDemoData,
          },
          actorName
        );
        if (res.created) createdCount++;
        if (res.updated) updatedCount++;
      }
    }

    // Rule 3: Joining date onboarding risk
    if (employee && wf.category === "New Employee Onboarding" && wf.status !== "Completed") {
      const hoursToJoin = (new Date(employee.joiningDate).getTime() - now.getTime()) / (1000 * 60 * 60);
      const incompleteMandatory = tasks.filter((t) => t.isMandatory && t.status !== "Completed");
      if (hoursToJoin <= 72 && incompleteMandatory.length > 0) {
        const { riskScore, severity, riskBreakdown } = calculateOperationalRiskScore({
          dueDate: employee.joiningDate,
          blockedCount: incompleteMandatory.length,
          workflowPriority: "Critical",
          isMandatory: true,
          slaBreached: hoursToJoin <= 0,
          weights,
        });

        const res = await upsertException(
          {
            fingerprint: `joining-risk:${wf._id.toString()}:${employee._id.toString()}`,
            title: `${employee.name} onboarding at risk ahead of joining date`,
            description: `${incompleteMandatory.length} mandatory onboarding tasks remain incomplete with joining date ${new Date(employee.joiningDate).toLocaleDateString()}.`,
            category: "Onboarding delays",
            severity,
            riskScore,
            riskBreakdown,
            rootCause: `Mandatory onboarding tasks (${incompleteMandatory.map((t) => t.title).join(", ")}) are still pending or blocked before ${employee.name}'s start date.`,
            affectedWorkflowId: wf._id,
            affectedEmployeeId: employee._id,
            responsibleDepartmentId: wf.departmentId,
            responsibleOwnerName: wf.ownerName,
            dueDate: employee.joiningDate,
            relatedTaskIds: incompleteMandatory.map((t) => t._id),
            blockedTaskIds: incompleteMandatory
              .filter((t) => t.status === "Blocked")
              .map((t) => t._id),
            recommendedResolution: `Coordinate with ${incompleteMandatory.map((t) => t.ownerName).filter((v, i, a) => a.indexOf(v) === i).join(", ")} to expedite readiness before Day 1.`,
            isDemoData: wf.isDemoData,
          },
          actorName
        );
        if (res.created) createdCount++;
        if (res.updated) updatedCount++;
      }
    }

    // Rule 4: Offboarding gap
    if (employee && wf.category === "Employee Offboarding" && wf.status !== "Completed") {
      const exitRef = employee.exitDate ?? wf.targetDate;
      const hoursToExit = (new Date(exitRef).getTime() - now.getTime()) / (1000 * 60 * 60);
      const incompleteMandatory = tasks.filter((t) => t.isMandatory && t.status !== "Completed");
      if (hoursToExit <= 72 && incompleteMandatory.length > 0) {
        const { riskScore, severity, riskBreakdown } = calculateOperationalRiskScore({
          dueDate: exitRef,
          blockedCount: incompleteMandatory.length,
          workflowPriority: "High",
          isMandatory: true,
          slaBreached: hoursToExit <= 0,
          weights,
        });

        const res = await upsertException(
          {
            fingerprint: `offboarding-gap:${wf._id.toString()}:${employee._id.toString()}`,
            title: `${employee.name} offboarding compliance gap`,
            description: `${incompleteMandatory.length} mandatory offboarding tasks remain incomplete before exit date.`,
            category: "Offboarding gaps",
            severity,
            riskScore,
            riskBreakdown,
            rootCause: `Pending offboarding steps (${incompleteMandatory.map((t) => t.title).join(", ")}) pose asset recovery and access revocation risk.`,
            affectedWorkflowId: wf._id,
            affectedEmployeeId: employee._id,
            responsibleDepartmentId: wf.departmentId,
            responsibleOwnerName: wf.ownerName,
            dueDate: exitRef,
            relatedTaskIds: incompleteMandatory.map((t) => t._id),
            blockedTaskIds: [],
            recommendedResolution: `Ensure IT access revocation and asset return are completed before ${new Date(exitRef).toLocaleDateString()}.`,
            isDemoData: wf.isDemoData,
          },
          actorName
        );
        if (res.created) createdCount++;
        if (res.updated) updatedCount++;
      }
    }
  }

  // Rule 5: Pending Approvals > 24h
  if (!options?.workflowId) {
    const threshold = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const pendingApprovals = await Approval.find({
      status: "Pending",
      createdAt: { $lte: threshold },
    });

    for (const appr of pendingApprovals) {
      const { riskScore, severity, riskBreakdown } = calculateOperationalRiskScore({
        dueDate: appr.createdAt,
        blockedCount: 1,
        workflowPriority: "High",
        isMandatory: true,
        slaBreached: true,
        weights,
      });

      const res = await upsertException(
        {
          fingerprint: `approval:${appr._id.toString()}`,
          title: `Approval bottleneck: ${appr.title}`,
          description: `Approval request "${appr.title}" has been pending for over 24 hours.`,
          category: "Approval delays",
          severity,
          riskScore,
          riskBreakdown,
          rootCause: `Pending ${appr.actionType} approval assigned to ${appr.approverRole} has exceeded the 24-hour approval SLA.`,
          affectedWorkflowId: appr.workflowId,
          responsibleOwnerName: appr.approverRole,
          dueDate: appr.createdAt,
          relatedTaskIds: [],
          blockedTaskIds: [],
          recommendedResolution: `Escalate approval request to ${appr.approverRole} or Admin in Action Center.`,
          isDemoData: appr.isDemoData,
        },
        actorName
      );
      if (res.created) createdCount++;
      if (res.updated) updatedCount++;
    }
  }

  return {
    scannedWorkflows,
    createdCount,
    updatedCount,
    timestamp: now.toISOString(),
  };
}
