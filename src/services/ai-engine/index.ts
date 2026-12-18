import { z } from "zod";
import { getGeminiClient, GEMINI_MODEL } from "@/lib/gemini";
import {
  Exception,
  Workflow,
  Task,
  TaskDependency,
  Employee,
  Department,
  AIAnalysis,
  UserRole,
  ExceptionStatus,
} from "@/models";

export const aiRootCauseSchema = z.object({
  rootCause: z.string().min(1),
  explanation: z.string().min(1),
  businessImpact: z.string().min(1),
  riskLevel: z.enum(["Critical", "High", "Medium", "Low"]),
  affectedTasks: z.array(z.string()),
  recommendedActions: z
    .array(
      z.object({
        action: z.string().min(1),
        priority: z.enum(["Critical", "High", "Medium", "Low"]),
        requiresApproval: z.boolean(),
      })
    )
    .min(1),
  preventionSuggestion: z.string().min(1),
});

export type AIRootCauseOutput = z.infer<typeof aiRootCauseSchema>;

export async function analyseExceptionWithAI(exceptionId: string) {
  const exc = await Exception.findById(exceptionId).lean();
  if (!exc) throw new Error("Exception not found");

  const [workflow, employee, department, relatedTasks, blockedTasks] = await Promise.all([
    exc.affectedWorkflowId ? Workflow.findById(exc.affectedWorkflowId).lean() : null,
    exc.affectedEmployeeId ? Employee.findById(exc.affectedEmployeeId).lean() : null,
    exc.responsibleDepartmentId ? Department.findById(exc.responsibleDepartmentId).lean() : null,
    exc.relatedTaskIds?.length ? Task.find({ _id: { $in: exc.relatedTaskIds } }).lean() : [],
    exc.blockedTaskIds?.length ? Task.find({ _id: { $in: exc.blockedTaskIds } }).lean() : [],
  ]);

  const affectedTaskNames = [
    ...new Set([
      ...relatedTasks.map((t) => `${t.title} (${t.status})`),
      ...blockedTasks.map((t) => `${t.title} (Blocked)`),
    ]),
  ];

  // Deterministic fallback builder
  const buildFallback = (): AIRootCauseOutput => ({
    rootCause: exc.rootCause,
    explanation:
      blockedTasks.length > 0
        ? `${exc.description} ${blockedTasks.length} downstream task(s) (${blockedTasks.map((t) => t.title).join(", ")}) cannot proceed until the root blocker is resolved.`
        : exc.description,
    businessImpact:
      exc.category === "Onboarding delays" || exc.category === "IT access provisioning delays"
        ? `Delayed readiness for ${employee?.name ?? "the employee"} may prevent Day-1 system access, hardware availability, and scheduled induction.`
        : exc.category === "Offboarding gaps"
          ? `Incomplete offboarding steps increase security and asset recovery exposure.`
          : `Unresolved ${exc.category.toLowerCase()} in ${department?.name ?? "HR Operations"} risks SLA breach and downstream workflow delays.`,
    riskLevel: exc.severity,
    affectedTasks: affectedTaskNames,
    recommendedActions: [
      {
        action: exc.recommendedResolution,
        priority: exc.severity === "Critical" ? "Critical" : "High",
        requiresApproval: exc.severity === "Critical",
      },
      {
        action: `Notify ${department?.name ?? "responsible"} department head (${department?.headName ?? exc.responsibleOwnerName}) for immediate triage.`,
        priority: "High",
        requiresApproval: true,
      },
    ],
    preventionSuggestion:
      "Configure automated pre-deadline reminders 48 hours before SLA expiry and enforce prerequisite handoff checklists.",
  });

  const ai = getGeminiClient();
  let parsedOutput: AIRootCauseOutput | null = null;
  let source: "gemini" | "deterministic-fallback" = "deterministic-fallback";
  let modelName = "deterministic-rules-v1";

  if (ai) {
    try {
      const contextPayload = {
        exception: {
          code: exc.exceptionCode,
          title: exc.title,
          category: exc.category,
          severity: exc.severity,
          riskScore: exc.riskScore,
          rootCause: exc.rootCause,
          dueDate: exc.dueDate,
        },
        workflow: workflow ? { title: workflow.title, category: workflow.category, status: workflow.status } : null,
        employee: employee ? { name: employee.name, roleTitle: employee.roleTitle, joiningDate: employee.joiningDate } : null,
        department: department ? { name: department.name, headName: department.headName } : null,
        affectedTasks: affectedTaskNames,
        previousHistory: exc.resolutionHistory?.slice(-5) ?? [],
      };

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are an Enterprise HR Operations Intelligence analyst for PeopleOps Sentinel.
Analyse this operational exception and return ONLY valid JSON matching the schema. Do not invent any employee names or database IDs not present in the context.
Context:
${JSON.stringify(contextPayload, null, 2)}`,
        config: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      });

      const rawText = response.text;
      if (rawText) {
        const json = JSON.parse(rawText);
        const validated = aiRootCauseSchema.safeParse(json);
        if (validated.success) {
          parsedOutput = validated.data;
          source = "gemini";
          modelName = GEMINI_MODEL;
        }
      }
    } catch (err) {
      console.warn("[AI Engine] Gemini analysis failed, using deterministic fallback:", err);
    }
  }

  const finalOutput = parsedOutput ?? buildFallback();

  const saved = await AIAnalysis.create({
    exceptionId: exc._id,
    source,
    modelName,
    ...finalOutput,
  });

  return saved;
}

export async function generateDailyBriefing() {
  const unresolvedStatuses: ExceptionStatus[] = [
    "Open",
    "Investigating",
    "Action Required",
    "Awaiting Approval",
  ];
  const [openExceptions, workflows, overdueTasks, departments] = await Promise.all([
    Exception.find({ status: { $in: unresolvedStatuses } }).sort({ riskScore: -1 }).lean(),
    Workflow.find({ status: { $in: ["Active", "At Risk"] as const } }).lean(),
    Task.find({ status: "Overdue" }).lean(),
    Department.find().lean(),
  ]);

  const deptMap = new Map(departments.map((d) => [d._id.toString(), d.name]));
  const criticalCount = openExceptions.filter((e) => e.severity === "Critical").length;
  const atRiskWorkflows = workflows.filter((w) => w.status === "At Risk");
  const blockedOnboarding = openExceptions.filter(
    (e) => e.category === "Onboarding delays" || e.category === "IT access provisioning delays"
  );

  const deptCounts = new Map<string, number>();
  for (const e of openExceptions) {
    if (e.responsibleDepartmentId) {
      const name = deptMap.get(e.responsibleDepartmentId.toString()) ?? "Unknown";
      deptCounts.set(name, (deptCounts.get(name) ?? 0) + 1);
    }
  }
  const topDept = [...deptCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  const deterministicBriefing =
    openExceptions.length === 0
      ? "All active HR workflows are operating within SLA thresholds with zero open operational exceptions."
      : `${atRiskWorkflows.length} workflow(s) are currently at risk across ${openExceptions.length} open exception(s) (${criticalCount} critical). ${
          blockedOnboarding.length > 0
            ? `${blockedOnboarding.length} onboarding/provisioning issue(s) require attention due to pending prerequisite tasks. `
            : ""
        }${overdueTasks.length} task(s) are currently overdue.${
          topDept ? ` The ${topDept[0]} department has the highest number of unresolved issues (${topDept[1]}).` : ""
        }`;

  const ai = getGeminiClient();
  if (ai && openExceptions.length > 0) {
    try {
      const summaryFacts = {
        openExceptionsCount: openExceptions.length,
        criticalCount,
        atRiskWorkflowsCount: atRiskWorkflows.length,
        overdueTasksCount: overdueTasks.length,
        topBottleneckDepartment: topDept ? { name: topDept[0], count: topDept[1] } : null,
        topExceptions: openExceptions.slice(0, 4).map((e) => ({
          title: e.title,
          category: e.category,
          severity: e.severity,
          riskScore: e.riskScore,
        })),
      };

      const res = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Write a concise 3-sentence executive HR operations daily briefing using ONLY these exact database facts. Do not invent any numbers or names.\n${JSON.stringify(summaryFacts)}`,
        config: { temperature: 0.2 },
      });

      if (res.text && res.text.trim().length > 20) {
        return {
          briefing: res.text.trim(),
          source: "gemini" as const,
          generatedAt: new Date().toISOString(),
          metrics: summaryFacts,
        };
      }
    } catch (err) {
      console.warn("[AI Engine] Daily briefing Gemini fallback:", err);
    }
  }

  return {
    briefing: deterministicBriefing,
    source: "deterministic-fallback" as const,
    generatedAt: new Date().toISOString(),
    metrics: {
      openExceptionsCount: openExceptions.length,
      criticalCount,
      atRiskWorkflowsCount: atRiskWorkflows.length,
      overdueTasksCount: overdueTasks.length,
      topBottleneckDepartment: topDept ? { name: topDept[0], count: topDept[1] } : null,
    },
  };
}

// Controlled Copilot Tools with RBAC enforcement
export async function executeCopilotTool(
  toolName: string,
  params: Record<string, string>,
  auth: { role: UserRole; departmentId?: string; employeeId?: string }
) {
  const isRestrictedEmployee = auth.role === "Employee";
  const isDeptManager = auth.role === "Department Manager";

  const scopeExceptionFilter: Record<string, unknown> = {
    status: { $in: ["Open", "Investigating", "Action Required", "Awaiting Approval"] },
  };
  if (isRestrictedEmployee && auth.employeeId) {
    scopeExceptionFilter.affectedEmployeeId = auth.employeeId;
  } else if (isDeptManager && auth.departmentId) {
    scopeExceptionFilter.responsibleDepartmentId = auth.departmentId;
  }

  switch (toolName) {
    case "getOpenExceptions": {
      const items = await Exception.find(scopeExceptionFilter)
        .sort({ riskScore: -1 })
        .limit(10)
        .populate("affectedEmployeeId", "name roleTitle")
        .populate("responsibleDepartmentId", "name")
        .lean();
      return items;
    }
    case "getEmployeeOnboardingStatus": {
      const empFilter: Record<string, unknown> = {};
      if (params.employeeName) {
        empFilter.name = { $regex: params.employeeName, $options: "i" };
      }
      if (isRestrictedEmployee && auth.employeeId) {
        empFilter._id = auth.employeeId;
      } else if (isDeptManager && auth.departmentId) {
        empFilter.departmentId = auth.departmentId;
      }
      const employees = await Employee.find(empFilter).limit(5).populate("departmentId", "name").lean();
      const results = [];
      for (const emp of employees) {
        const wfs = await Workflow.find({ employeeId: emp._id }).lean();
        const tasks = await Task.find({ employeeId: emp._id }).sort({ orderIndex: 1 }).lean();
        results.push({ employee: emp, workflows: wfs, tasks });
      }
      return results;
    }
    case "getDepartmentBottlenecks": {
      if (isRestrictedEmployee) {
        return { notice: "Department-wide bottleneck analytics are restricted to HR and Management roles." };
      }
      const match: Record<string, unknown> = {
        status: { $in: ["Open", "Investigating", "Action Required", "Awaiting Approval"] },
      };
      if (isDeptManager && auth.departmentId) {
        match.responsibleDepartmentId = auth.departmentId;
      }
      const depts = await Department.find().lean();
      const deptMap = new Map(depts.map((d) => [d._id.toString(), d.name]));
      const excs = await Exception.find(match).lean();
      const tasks = await Task.find({ status: { $in: ["Overdue", "Blocked"] } }).lean();

      const summary = new Map<string, { department: string; openExceptions: number; overdueOrBlockedTasks: number }>();
      for (const e of excs) {
        const name = e.responsibleDepartmentId ? deptMap.get(e.responsibleDepartmentId.toString()) ?? "General" : "General";
        const cur = summary.get(name) ?? { department: name, openExceptions: 0, overdueOrBlockedTasks: 0 };
        cur.openExceptions++;
        summary.set(name, cur);
      }
      for (const t of tasks) {
        const name = deptMap.get(t.departmentId.toString()) ?? "General";
        const cur = summary.get(name) ?? { department: name, openExceptions: 0, overdueOrBlockedTasks: 0 };
        cur.overdueOrBlockedTasks++;
        summary.set(name, cur);
      }
      return [...summary.values()].sort((a, b) => b.openExceptions + b.overdueOrBlockedTasks - (a.openExceptions + a.overdueOrBlockedTasks));
    }
    case "getOverdueTasks": {
      const filter: Record<string, unknown> = { status: "Overdue" };
      if (isRestrictedEmployee && auth.employeeId) filter.employeeId = auth.employeeId;
      else if (isDeptManager && auth.departmentId) filter.departmentId = auth.departmentId;
      return Task.find(filter).limit(15).populate("departmentId", "name").lean();
    }
    case "getWorkflowStatus": {
      const filter: Record<string, unknown> = {};
      if (isRestrictedEmployee && auth.employeeId) filter.employeeId = auth.employeeId;
      else if (isDeptManager && auth.departmentId) filter.departmentId = auth.departmentId;
      return Workflow.find(filter).sort({ updatedAt: -1 }).limit(10).populate("departmentId", "name").lean();
    }
    case "getTaskDependencies": {
      const wfFilter: Record<string, unknown> = { status: "At Risk" };
      if (isRestrictedEmployee && auth.employeeId) wfFilter.employeeId = auth.employeeId;
      const wfs = await Workflow.find(wfFilter).limit(5).lean();
      const out = [];
      for (const wf of wfs) {
        const deps = await TaskDependency.find({ workflowId: wf._id })
          .populate("sourceTaskId", "title status")
          .populate("targetTaskId", "title status")
          .lean();
        out.push({ workflow: wf.title, dependencies: deps });
      }
      return out;
    }
    case "getResolutionHistory": {
      const filter: Record<string, unknown> = { status: "Resolved" };
      if (isRestrictedEmployee && auth.employeeId) filter.affectedEmployeeId = auth.employeeId;
      return Exception.find(filter).sort({ resolvedAt: -1 }).limit(8).lean();
    }
    default:
      return [];
  }
}

export async function runCopilotQuery(params: {
  query: string;
  role: UserRole;
  departmentId?: string;
  employeeId?: string;
}) {
  const qLower = params.query.toLowerCase();

  // Determine relevant internal tools
  const toolsToRun: Array<{ name: string; args: Record<string, string> }> = [];
  const addTool = (name: string, args: Record<string, string> = {}) => {
    if (!toolsToRun.some((t) => t.name === name)) {
      toolsToRun.push({ name, args });
    }
  };

  // Extract employee name only if it's not a question/common word
  const stopWords = new Set(["Which", "What", "Why", "Who", "Where", "When", "How", "Show", "Tell", "List", "Find", "Give", "Are", "The"]);
  const nameMatch = params.query.match(/\b([A-Z][a-z]{2,})\b(?='s|\s+onboarding|\s+offboarding|\s+transfer|\s+workflow|\s+status)/);
  const candidateName = nameMatch && !stopWords.has(nameMatch[1]) ? nameMatch[1] : undefined;

  if (candidateName || qLower.includes("onboarding") || qLower.includes("joining")) {
    addTool("getEmployeeOnboardingStatus", candidateName ? { employeeName: candidateName } : {});
  }
  if (qLower.includes("workflow") || qLower.includes("process") || qLower.includes("at risk") || qLower.includes("recruitment") || qLower.includes("offboarding") || qLower.includes("transfer")) {
    addTool("getWorkflowStatus");
  }
  if (qLower.includes("department") || qLower.includes("most overdue") || qLower.includes("bottleneck")) {
    addTool("getDepartmentBottlenecks");
  }
  if (qLower.includes("overdue") || qLower.includes("task")) {
    addTool("getOverdueTasks");
  }
  if (qLower.includes("dependenc") || qLower.includes("block") || qLower.includes("unresolved")) {
    addTool("getTaskDependencies");
  }
  if (/\bresolved\b/.test(qLower) || qLower.includes("history")) {
    addTool("getResolutionHistory");
  }
  if (toolsToRun.length === 0 || qLower.includes("exception") || qLower.includes("critical") || qLower.includes("priorit") || qLower.includes("today") || qLower.includes("risk")) {
    addTool("getOpenExceptions");
  }
  // Ensure broad fallback coverage for general queries
  if (toolsToRun.length === 1 && toolsToRun[0].name === "getOpenExceptions") {
    addTool("getWorkflowStatus");
  }

  const toolResults: Record<string, unknown> = {};
  for (const t of toolsToRun) {
    toolResults[t.name] = await executeCopilotTool(t.name, t.args, {
      role: params.role,
      departmentId: params.departmentId,
      employeeId: params.employeeId,
    });
  }

  const ai = getGeminiClient();
  let answer = "";
  let source: "gemini" | "deterministic-fallback" = "deterministic-fallback";

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are PeopleOps Sentinel Copilot, an enterprise HR Operations AI assistant.
User role: ${params.role}
User question: "${params.query}"

Authorised database records retrieved from internal tools:
${JSON.stringify(toolResults, null, 2)}

Instructions:
- Answer clearly, concisely, and accurately using ONLY the provided records.
- Highlight root causes, affected employees/workflows, and recommended next actions.
- Do not fabricate any records or claim actions have been executed.`,
        config: { temperature: 0.2 },
      });
      if (response.text) {
        answer = response.text.trim();
        source = "gemini";
      }
    } catch (err) {
      console.warn("[Copilot] Gemini call failed, using deterministic summary:", err);
    }
  }

  if (!answer) {
    // Deterministic structured response from toolResults
    const parts: string[] = [];
    if (toolResults.getOpenExceptions && Array.isArray(toolResults.getOpenExceptions)) {
      const excs = toolResults.getOpenExceptions as Array<{ exceptionCode: string; title: string; severity: string; riskScore: number; rootCause: string }>;
      if (excs.length > 0) {
        parts.push(
          `Found ${excs.length} open exception(s) prioritised by operational risk:\n` +
            excs
              .slice(0, 5)
              .map((e) => `• [${e.exceptionCode}] (${e.severity}, Risk ${e.riskScore}/100) ${e.title} — ${e.rootCause}`)
              .join("\n")
        );
      } else {
        parts.push("No open exceptions matched your access scope.");
      }
    }
    if (toolResults.getEmployeeOnboardingStatus && Array.isArray(toolResults.getEmployeeOnboardingStatus)) {
      const emps = toolResults.getEmployeeOnboardingStatus as Array<{
        employee: { name: string; roleTitle: string };
        tasks: Array<{ title: string; status: string; blockedReason?: string }>;
      }>;
      for (const item of emps) {
        const blocked = item.tasks.filter((t) => t.status === "Blocked");
        const pending = item.tasks.filter((t) => t.status === "Pending" || t.status === "Overdue");
        parts.push(
          `${item.employee.name} (${item.employee.roleTitle}): ${item.tasks.filter((t) => t.status === "Completed").length}/${item.tasks.length} tasks completed. ` +
            (blocked.length > 0 ? `Blocked tasks: ${blocked.map((b) => `${b.title} (${b.blockedReason})`).join("; ")}. ` : "") +
            (pending.length > 0 ? `Pending/Overdue: ${pending.map((p) => p.title).join(", ")}.` : "")
        );
      }
    }
    if (toolResults.getDepartmentBottlenecks && Array.isArray(toolResults.getDepartmentBottlenecks)) {
      const depts = toolResults.getDepartmentBottlenecks as Array<{ department: string; openExceptions: number; overdueOrBlockedTasks: number }>;
      if (depts.length > 0) {
        parts.push(
          "Department bottlenecks:\n" +
            depts.map((d) => `• ${d.department}: ${d.openExceptions} open exception(s), ${d.overdueOrBlockedTasks} overdue/blocked task(s)`).join("\n")
        );
      }
    }
    if (toolResults.getWorkflowStatus && Array.isArray(toolResults.getWorkflowStatus)) {
      const wfs = toolResults.getWorkflowStatus as Array<{
        title: string;
        category: string;
        status: string;
        progress: number;
      }>;
      const atRisk = wfs.filter((w) => w.status === "At Risk");
      const targetList = qLower.includes("at risk") ? atRisk : wfs;
      if (targetList.length > 0) {
        parts.push(
          `${qLower.includes("at risk") ? "At-risk workflows" : "Workflows"} (${targetList.length}):\n` +
            targetList
              .slice(0, 6)
              .map((w) => `• ${w.title} [${w.category}] — ${w.status} (${w.progress}% complete)`)
              .join("\n")
        );
      }
    }
    if (toolResults.getTaskDependencies && Array.isArray(toolResults.getTaskDependencies)) {
      const depGroups = toolResults.getTaskDependencies as Array<{
        workflow: string;
        dependencies: Array<{
          sourceTaskId?: { title: string; status: string };
          targetTaskId?: { title: string; status: string };
        }>;
      }>;
      const unresolvedLines: string[] = [];
      for (const g of depGroups) {
        const activeDeps = (g.dependencies || []).filter(
          (d) => d.sourceTaskId && d.sourceTaskId.status !== "Completed"
        );
        if (activeDeps.length > 0) {
          unresolvedLines.push(
            `• ${g.workflow}: ${activeDeps
              .map((d) => `"${d.sourceTaskId?.title}" (${d.sourceTaskId?.status}) → blocks "${d.targetTaskId?.title}" (${d.targetTaskId?.status})`)
              .join("; ")}`
          );
        }
      }
      if (unresolvedLines.length > 0) {
        parts.push(`Workflows with unresolved dependencies (${unresolvedLines.length}):\n` + unresolvedLines.join("\n"));
      }
    }
    if (toolResults.getOverdueTasks && Array.isArray(toolResults.getOverdueTasks)) {
      const overdue = toolResults.getOverdueTasks as Array<{ title: string; ownerName: string }>;
      if (overdue.length > 0) {
        parts.push(`Overdue tasks (${overdue.length}): ${overdue.map((t) => `${t.title} (${t.ownerName})`).join(", ")}.`);
      }
    }
    if (toolResults.getResolutionHistory && Array.isArray(toolResults.getResolutionHistory)) {
      const resolved = toolResults.getResolutionHistory as Array<{ exceptionCode: string; title: string; resolutionNotes?: string }>;
      if (resolved.length > 0) {
        parts.push(
          `Recently resolved exceptions (${resolved.length}):\n` +
            resolved.slice(0, 5).map((r) => `• [${r.exceptionCode}] ${r.title} — ${r.resolutionNotes || "Resolved"}`).join("\n")
        );
      }
    }
    answer = parts.join("\n\n") || "All queried HR operations are currently within normal thresholds with no matching exceptions.";
  }

  return {
    answer,
    source,
    toolsUsed: toolsToRun.map((t) => t.name),
    supportingRecords: toolResults,
  };
}
