import { Types } from "mongoose";
import { Task, ITask, TaskDependency, Workflow } from "@/models";

export interface DependencyImpactNode {
  blockerTask: ITask;
  downstreamTasks: ITask[];
  downstreamCount: number;
  summary: string;
}

/**
 * Checks whether adding sourceTaskId -> targetTaskId would create a cycle in the workflow DAG.
 */
export async function wouldCreateCycle(
  workflowId: string | Types.ObjectId,
  sourceTaskId: string | Types.ObjectId,
  targetTaskId: string | Types.ObjectId
): Promise<boolean> {
  const src = sourceTaskId.toString();
  const tgt = targetTaskId.toString();
  if (src === tgt) return true;

  const deps = await TaskDependency.find({ workflowId }).lean();
  const adj = new Map<string, string[]>();
  for (const d of deps) {
    const u = d.sourceTaskId.toString();
    const v = d.targetTaskId.toString();
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u)!.push(v);
  }

  // If tgt can already reach src, adding src -> tgt creates a cycle
  const visited = new Set<string>();
  const queue: string[] = [tgt];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === src) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of adj.get(curr) ?? []) {
      if (!visited.has(next)) queue.push(next);
    }
  }
  return false;
}

/**
 * Recalculates task blocked/overdue statuses and workflow progress/status based on dependencies.
 */
export async function recalculateWorkflowDependencies(
  workflowId: string | Types.ObjectId
): Promise<{ tasks: ITask[]; updatedCount: number }> {
  const tasks = await Task.find({ workflowId }).sort({ orderIndex: 1 });
  const deps = await TaskDependency.find({ workflowId, dependencyType: "blocking" }).lean();

  const taskMap = new Map<string, ITask>();
  for (const t of tasks) {
    taskMap.set(t._id.toString(), t);
  }

  const prerequisitesByTarget = new Map<string, string[]>();
  for (const d of deps) {
    const tgt = d.targetTaskId.toString();
    if (!prerequisitesByTarget.has(tgt)) prerequisitesByTarget.set(tgt, []);
    prerequisitesByTarget.get(tgt)!.push(d.sourceTaskId.toString());
  }

  const now = new Date();
  let updatedCount = 0;

  for (const task of tasks) {
    if (task.status === "Completed") continue;

    const prereqIds = prerequisitesByTarget.get(task._id.toString()) ?? [];
    const incompletePrereqs = prereqIds
      .map((id) => taskMap.get(id))
      .filter((t): t is ITask => Boolean(t && t.status !== "Completed"));

    let nextStatus = task.status;
    let nextBlockedReason = "";

    if (incompletePrereqs.length > 0) {
      nextStatus = "Blocked";
      nextBlockedReason = `Waiting on: ${incompletePrereqs.map((p) => p.title).join(", ")}`;
    } else {
      if (task.dueDate && new Date(task.dueDate) < now) {
        nextStatus = "Overdue";
      } else if (task.status === "Blocked") {
        nextStatus = "Pending";
      }
      nextBlockedReason = "";
    }

    if (task.status !== nextStatus || (task.blockedReason || "") !== nextBlockedReason) {
      task.status = nextStatus;
      task.blockedReason = nextBlockedReason;
      await task.save();
      updatedCount++;
    }
  }

  // Update parent workflow progress and status
  const workflow = await Workflow.findById(workflowId);
  if (workflow && workflow.status !== "Deactivated" && workflow.status !== "Draft") {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "Completed").length;
    const progress = total === 0 ? 0 : Math.round((completed / total) * 100);
    const hasRisk = tasks.some((t) => t.status === "Blocked" || t.status === "Overdue");

    let wfStatus = workflow.status;
    if (total > 0 && completed === total) {
      wfStatus = "Completed";
      if (!workflow.completedAt) workflow.completedAt = now;
    } else if (hasRisk) {
      wfStatus = "At Risk";
      workflow.completedAt = undefined;
    } else {
      wfStatus = "Active";
      workflow.completedAt = undefined;
    }

    if (workflow.progress !== progress || workflow.status !== wfStatus) {
      workflow.progress = progress;
      workflow.status = wfStatus;
      await workflow.save();
    }
  }

  return { tasks, updatedCount };
}

/**
 * Adds a dependency edge after validating no circular dependency is introduced.
 */
export async function addTaskDependency(params: {
  workflowId: string;
  sourceTaskId: string;
  targetTaskId: string;
  dependencyType?: "blocking" | "informational";
  isDemoData?: boolean;
}) {
  const { workflowId, sourceTaskId, targetTaskId, dependencyType = "blocking", isDemoData = false } =
    params;

  const [sourceTask, targetTask] = await Promise.all([
    Task.findOne({ _id: sourceTaskId, workflowId }),
    Task.findOne({ _id: targetTaskId, workflowId }),
  ]);

  if (!sourceTask || !targetTask) {
    throw new Error("Both tasks must exist within the specified workflow");
  }

  const hasCycle = await wouldCreateCycle(workflowId, sourceTaskId, targetTaskId);
  if (hasCycle) {
    throw new Error(
      `Circular dependency detected: "${sourceTask.title}" -> "${targetTask.title}" would form a cycle.`
    );
  }

  const existing = await TaskDependency.findOne({ workflowId, sourceTaskId, targetTaskId });
  if (existing) {
    return existing;
  }

  const dep = await TaskDependency.create({
    workflowId,
    sourceTaskId,
    targetTaskId,
    dependencyType,
    isDemoData,
  });

  await recalculateWorkflowDependencies(workflowId);
  return dep;
}

/**
 * Removes a dependency edge and recalculates downstream task statuses.
 */
export async function removeTaskDependency(dependencyId: string) {
  const dep = await TaskDependency.findByIdAndDelete(dependencyId);
  if (!dep) throw new Error("Dependency not found");
  await recalculateWorkflowDependencies(dep.workflowId);
  return dep;
}

/**
 * Identifies original root blockers and all downstream tasks impacted by each blocker.
 */
export async function getDependencyImpactAnalysis(
  workflowId: string | Types.ObjectId
): Promise<{
  originalBlockers: DependencyImpactNode[];
  blockedTaskIds: Set<string>;
}> {
  const tasks = await Task.find({ workflowId }).sort({ orderIndex: 1 });
  const deps = await TaskDependency.find({ workflowId, dependencyType: "blocking" }).lean();

  const taskMap = new Map<string, ITask>();
  for (const t of tasks) taskMap.set(t._id.toString(), t);

  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();

  for (const d of deps) {
    const src = d.sourceTaskId.toString();
    const tgt = d.targetTaskId.toString();
    if (!outgoing.has(src)) outgoing.set(src, []);
    outgoing.get(src)!.push(tgt);
    if (!incoming.has(tgt)) incoming.set(tgt, []);
    incoming.get(tgt)!.push(src);
  }

  const originalBlockers: DependencyImpactNode[] = [];
  const allBlockedTaskIds = new Set<string>();

  for (const task of tasks) {
    if (task.status === "Completed") continue;
    const tid = task._id.toString();

    // Check if this task has any incomplete prerequisite itself
    const prereqs = incoming.get(tid) ?? [];
    const hasIncompletePrereq = prereqs.some((pid) => {
      const pt = taskMap.get(pid);
      return pt && pt.status !== "Completed";
    });

    if (hasIncompletePrereq) continue; // Not an original blocker

    // BFS to find all downstream incomplete tasks
    const downstreamTasks: ITask[] = [];
    const visited = new Set<string>([tid]);
    const queue = [...(outgoing.get(tid) ?? [])];

    while (queue.length > 0) {
      const currId = queue.shift()!;
      if (visited.has(currId)) continue;
      visited.add(currId);
      const currTask = taskMap.get(currId);
      if (currTask && currTask.status !== "Completed") {
        downstreamTasks.push(currTask);
        allBlockedTaskIds.add(currId);
        for (const nextId of outgoing.get(currId) ?? []) {
          if (!visited.has(nextId)) queue.push(nextId);
        }
      }
    }

    if (downstreamTasks.length > 0) {
      const names = downstreamTasks.map((t) => t.title).join(", ");
      originalBlockers.push({
        blockerTask: task,
        downstreamTasks,
        downstreamCount: downstreamTasks.length,
        summary: `${task.title} is blocking ${names}. Resolve ${task.title} to unblock ${downstreamTasks.length} downstream ${downstreamTasks.length === 1 ? "activity" : "activities"}.`,
      });
    }
  }

  return { originalBlockers, blockedTaskIds: allBlockedTaskIds };
}
