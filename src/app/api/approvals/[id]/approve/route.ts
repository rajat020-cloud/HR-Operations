import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Approval, Exception, Workflow, Task, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";
import { triggerNotification } from "@/services/notification-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("approval");

  await connectDB();
  const existingCheck = await Approval.findById(id).lean();
  if (!existingCheck) {
    return NextResponse.json({ error: "Approval not found" }, { status: 404 });
  }
  if (existingCheck.requestedById?.toString() === session.userId) {
    return NextResponse.json(
      { error: "Forbidden: you cannot approve your own request." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const decisionNote = body.note || "Approved via Action Center";

  // Atomic check-and-set to prevent simultaneous double-approval
  const approval = await Approval.findOneAndUpdate(
    { _id: id, status: "Pending" },
    {
      $set: {
        status: "Approved",
        approverId: session.userId,
        approverName: session.name,
        decisionNote,
        decidedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!approval) {
    const existing = await Approval.findById(id).lean();
    if (!existing) {
      return NextResponse.json({ error: "Approval not found" }, { status: 404 });
    }
    return NextResponse.json(
      {
        error: `Conflict: this approval request has already been ${existing.status.toLowerCase()}.`,
        code: "ALREADY_DECIDED",
      },
      { status: 409 }
    );
  }

  let affectedDepartmentId: string | undefined;

  if (approval.exceptionId) {
    const exc = await Exception.findById(approval.exceptionId);
    if (exc) {
      if (exc.responsibleDepartmentId) affectedDepartmentId = exc.responsibleDepartmentId.toString();
      if (exc.status === "Awaiting Approval") {
        exc.status = "Action Required";
        exc.resolutionHistory.push({
          action: `Approval Granted (${approval.actionType})`,
          actorId: session.userId as never,
          actorName: session.name,
          previousStatus: "Awaiting Approval",
          newStatus: "Action Required",
          note: decisionNote,
          timestamp: new Date(),
        });
        await exc.save();
      }
    }
  }

  if (approval.workflowId) {
    const wf = await Workflow.findById(approval.workflowId);
    if (wf) {
      affectedDepartmentId = wf.departmentId.toString();
      await Task.updateMany(
        { workflowId: wf._id, requiresApproval: true, approvalStatus: "Pending" },
        { $set: { approvalStatus: "Approved", status: "Completed", completedAt: new Date() } }
      );
      await recalculateWorkflowDependencies(wf._id);
    }
  }

  const affectedUserIds: string[] = [session.userId];
  if (approval.requestedById) {
    const reqUid = approval.requestedById.toString();
    if (!affectedUserIds.includes(reqUid)) affectedUserIds.push(reqUid);

    await triggerNotification({
      eventKey: `appr-emp:${approval._id.toString()}:${reqUid}`,
      type: "Exception Resolved",
      category: "Approvals",
      severity: "Low",
      title: `Approval Granted: ${approval.title}`,
      message: "Your request has been approved.",
      entityType: "Approval",
      entityId: approval._id,
      actionUrl: "/action-center",
      recipientUserId: reqUid,
    });
  }

  await triggerNotification({
    eventKey: `appr-mgr:${approval._id.toString()}`,
    type: "Task Assigned",
    category: "Approvals",
    severity: "Medium",
    title: `Approval Completed: ${approval.title}`,
    message: "Approval completed. Please review any remaining department or IT provisioning tasks.",
    entityType: "Approval",
    entityId: approval._id,
    actionUrl: approval.workflowId ? `/dependency-map?workflowId=${approval.workflowId.toString()}` : "/action-center",
    recipientRole: "Department Manager",
  });

  await publishRealtimeEvent({
    eventId: `appr_approved_${approval._id.toString()}`,
    type: "APPROVAL_APPROVED",
    actorUserId: session.userId,
    entityId: approval._id.toString(),
    entityType: "Approval",
    affectedUserIds,
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId,
    summaryFields: {
      title: approval.title,
      status: "Approved",
      approverName: session.name,
    },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "APPROVE_REQUEST",
    entityType: "Approval",
    entityId: approval._id.toString(),
    newState: { status: "Approved", note: decisionNote },
  });

  return NextResponse.json({ approval });
}
