import {
  Workflow,
  WorkflowTemplate,
  Task,
  TaskDependency,
  Department,
} from "@/models";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";
import { addDays } from "date-fns";

export async function createWorkflowFromTemplate(params: {
  templateId?: string;
  title: string;
  category:
    | "New Employee Onboarding"
    | "Recruitment Process"
    | "Employee Transfer"
    | "Employee Offboarding"
    | "Training and Development"
    | "Employee Document Verification";
  employeeId?: string;
  departmentId: string;
  ownerName?: string;
  priority?: "Critical" | "High" | "Medium" | "Low";
  targetDate?: Date;
  customTasks?: Array<{
    title: string;
    description?: string;
    departmentId?: string;
    ownerName: string;
    dueDate: Date;
    slaHours?: number;
    isMandatory?: boolean;
    dependsOnIndex?: number[];
  }>;
  isDemoData?: boolean;
}) {
  const startDate = new Date();
  const template = params.templateId
    ? await WorkflowTemplate.findById(params.templateId)
    : null;

  const targetDate =
    params.targetDate ?? addDays(startDate, template ? 7 : 10);

  const workflow = await Workflow.create({
    title: params.title,
    category: params.category,
    templateId: template?._id,
    employeeId: params.employeeId || undefined,
    departmentId: params.departmentId,
    ownerName: params.ownerName || "HR Operations",
    status: "Active",
    priority: params.priority || "High",
    startDate,
    targetDate,
    slaHours: template?.defaultSlaHours ?? 72,
    progress: 0,
    isDemoData: params.isDemoData ?? false,
  });

  const allDepts = await Department.find().lean();
  const deptByName = new Map(allDepts.map((d) => [d.name.toLowerCase(), d._id]));

  if (params.customTasks && params.customTasks.length > 0) {
    const createdTasks = [];
    for (let i = 0; i < params.customTasks.length; i++) {
      const ct = params.customTasks[i];
      const t = await Task.create({
        workflowId: workflow._id,
        employeeId: params.employeeId || undefined,
        departmentId: ct.departmentId || params.departmentId,
        ownerName: ct.ownerName,
        title: ct.title,
        description: ct.description || "",
        status: "Pending",
        priority: params.priority || "Medium",
        dueDate: ct.dueDate,
        slaHours: ct.slaHours ?? 48,
        isMandatory: ct.isMandatory ?? true,
        orderIndex: i,
        isDemoData: params.isDemoData ?? false,
      });
      createdTasks.push(t);
    }

    for (let i = 0; i < params.customTasks.length; i++) {
      const deps = params.customTasks[i].dependsOnIndex ?? [];
      for (const srcIdx of deps) {
        if (srcIdx >= 0 && srcIdx < createdTasks.length && srcIdx !== i) {
          await TaskDependency.create({
            workflowId: workflow._id,
            sourceTaskId: createdTasks[srcIdx]._id,
            targetTaskId: createdTasks[i]._id,
            dependencyType: "blocking",
            isDemoData: params.isDemoData ?? false,
          });
        }
      }
    }
  } else if (template && template.tasks.length > 0) {
    const keyToTaskId = new Map<string, string>();
    for (let i = 0; i < template.tasks.length; i++) {
      const tt = template.tasks[i];
      const deptId =
        deptByName.get(tt.departmentName.toLowerCase()) || params.departmentId;
      const t = await Task.create({
        workflowId: workflow._id,
        employeeId: params.employeeId || undefined,
        departmentId: deptId,
        ownerName: tt.ownerRole,
        title: tt.title,
        description: tt.description,
        status: "Pending",
        priority: tt.isMandatory ? "High" : "Medium",
        dueDate: addDays(startDate, tt.dueOffsetDays),
        slaHours: tt.slaHours,
        isMandatory: tt.isMandatory,
        orderIndex: i,
        isDemoData: params.isDemoData ?? false,
      });
      keyToTaskId.set(tt.key, t._id.toString());
    }

    for (const tt of template.tasks) {
      const targetId = keyToTaskId.get(tt.key);
      if (!targetId) continue;
      for (const depKey of tt.dependsOnKeys) {
        const sourceId = keyToTaskId.get(depKey);
        if (sourceId && sourceId !== targetId) {
          await TaskDependency.create({
            workflowId: workflow._id,
            sourceTaskId: sourceId,
            targetTaskId: targetId,
            dependencyType: "blocking",
            isDemoData: params.isDemoData ?? false,
          });
        }
      }
    }
  }

  await recalculateWorkflowDependencies(workflow._id);
  await runExceptionScan({ workflowId: workflow._id.toString(), actorName: "Workflow Engine" });

  return workflow;
}
