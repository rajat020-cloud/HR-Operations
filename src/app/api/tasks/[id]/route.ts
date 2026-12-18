import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { Task, User } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { triggerNotification } from "@/services/notification-engine";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";

const patchTaskSchema = z.object({
  title: z.string().min(2).optional(),
  ownerName: z.string().min(2).optional(),
  priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
  status: z.enum(["Pending", "In Progress", "Blocked", "Completed", "Overdue"]).optional(),
  dueDate: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("task");

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = patchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  await connectDB();
  const updateData = {
    ...parsed.data,
    ...(parsed.data.dueDate ? { dueDate: new Date(parsed.data.dueDate) } : {}),
  };

  const task = await Task.findByIdAndUpdate(id, updateData, { new: true });
  if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });

  await recalculateWorkflowDependencies(task.workflowId);
  await runExceptionScan({ workflowId: task.workflowId.toString(), actorName: session.name });

  const updated = await Task.findById(id).lean();

  if (updated) {
    const affectedUsers = updated.employeeId
      ? await User.find({ employeeId: updated.employeeId }).select("_id").lean()
      : [];
    const affectedUserIds = affectedUsers.map((u) => u._id.toString());

    if (parsed.data.ownerName) {
      await triggerNotification({
        eventKey: `task-assigned:${updated._id.toString()}:${parsed.data.ownerName}:${Date.now()}`,
        type: "Task Assigned",
        category: "Task assignments",
        severity: "Medium",
        title: `Task Assigned: ${updated.title}`,
        message: `Assigned to ${parsed.data.ownerName}.`,
        entityType: "Task",
        entityId: updated._id,
        actionUrl: `/dependency-map?workflowId=${updated.workflowId.toString()}`,
        recipientRole: "Department Manager",
      });
    }

    await publishRealtimeEvent({
      type: parsed.data.ownerName ? "TASK_ASSIGNED" : "WORKFLOW_UPDATED",
      actorUserId: session.userId,
      entityId: updated._id.toString(),
      entityType: "Task",
      affectedUserIds,
      affectedRoles: ["Admin", "HR Manager", "Department Manager"],
      affectedDepartmentId: updated.departmentId.toString(),
      summaryFields: { title: updated.title, status: updated.status, ownerName: updated.ownerName },
    });
  }

  return NextResponse.json({ task: updated });
}
