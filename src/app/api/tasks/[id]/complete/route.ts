import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Task, User, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { triggerNotification } from "@/services/notification-engine";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("task");

  await connectDB();

  const task = await Task.findById(id);
  if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });

  if (
    session.role === "Employee" &&
    session.employeeId &&
    task.employeeId?.toString() !== session.employeeId
  ) {
    return NextResponse.json({ error: "Forbidden: cannot complete another employee's task" }, { status: 403 });
  }

  if (task.status === "Blocked") {
    return NextResponse.json(
      { error: `Cannot complete blocked task. ${task.blockedReason}` },
      { status: 409 }
    );
  }

  const prevStatus = task.status;
  task.status = "Completed";
  task.completedAt = new Date();
  task.blockedReason = "";
  await task.save();

  const { tasks } = await recalculateWorkflowDependencies(task.workflowId);
  await runExceptionScan({ workflowId: task.workflowId.toString(), actorName: session.name });

  const affectedUsers = task.employeeId
    ? await User.find({ employeeId: task.employeeId }).select("_id").lean()
    : [];
  const affectedUserIds = affectedUsers.map((u) => u._id.toString());

  for (const uid of affectedUserIds) {
    await triggerNotification({
      eventKey: `task-done:${task._id.toString()}:${uid}`,
      type: "Exception Resolved",
      category: "Task updates",
      severity: "Low",
      title: `Task Completed: ${task.title}`,
      message: `${task.title} was completed by ${session.name}.`,
      entityType: "Workflow",
      entityId: task.workflowId,
      actionUrl: `/dependency-map?workflowId=${task.workflowId.toString()}`,
      recipientUserId: uid,
    });
  }

  await publishRealtimeEvent({
    type: "TASK_COMPLETED",
    actorUserId: session.userId,
    entityId: task._id.toString(),
    entityType: "Task",
    affectedUserIds,
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: task.departmentId.toString(),
    summaryFields: { title: task.title, workflowId: task.workflowId.toString() },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "COMPLETE_TASK",
    entityType: "Task",
    entityId: task._id.toString(),
    previousState: { status: prevStatus },
    newState: { status: "Completed" },
  });

  return NextResponse.json({ task, workflowTasks: tasks });
}
