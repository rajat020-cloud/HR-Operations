import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Approval, Exception, Workflow, Task, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";
import { triggerNotification } from "@/services/notification-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";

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
      { error: "Forbidden: you cannot reject your own request." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const decisionNote = body.note || "Rejected via Action Center";

  // Atomic check-and-set to prevent simultaneous double-decision
  const approval = await Approval.findOneAndUpdate(
    { _id: id, status: "Pending" },
    {
      $set: {
        status: "Rejected",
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
        exc.status = "Open";
        exc.resolutionHistory.push({
          action: `Approval Rejected (${approval.actionType})`,
          actorId: session.userId as never,
          actorName: session.name,
          previousStatus: "Awaiting Approval",
          newStatus: "Open",
          note: decisionNote,
          timestamp: new Date(),
        });
        await exc.save();
      }
    }
  }

  if (approval.workflowId) {
    const wf = await Workflow.findById(approval.workflowId).lean();
    if (wf?.departmentId) affectedDepartmentId = wf.departmentId.toString();
    await Task.updateMany(
      { workflowId: approval.workflowId, requiresApproval: true, approvalStatus: "Pending" },
      { $set: { approvalStatus: "Rejected" } }
    );
  }

  const affectedUserIds: string[] = [session.userId];
  if (approval.requestedById) {
    const reqUid = approval.requestedById.toString();
    if (!affectedUserIds.includes(reqUid)) affectedUserIds.push(reqUid);

    await triggerNotification({
      eventKey: `appr-rej:${approval._id.toString()}:${reqUid}`,
      type: "Critical Exception",
      category: "Rejections",
      severity: "High",
      title: `Approval Rejected: ${approval.title}`,
      message: `Your request was rejected by ${session.name}: ${decisionNote}`,
      entityType: "Approval",
      entityId: approval._id,
      actionUrl: "/action-center",
      recipientUserId: reqUid,
    });
  }

  await publishRealtimeEvent({
    eventId: `appr_rejected_${approval._id.toString()}`,
    type: "APPROVAL_REJECTED",
    actorUserId: session.userId,
    entityId: approval._id.toString(),
    entityType: "Approval",
    affectedUserIds,
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId,
    summaryFields: {
      title: approval.title,
      status: "Rejected",
      approverName: session.name,
    },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "REJECT_REQUEST",
    entityType: "Approval",
    entityId: approval._id.toString(),
    newState: { status: "Rejected", note: decisionNote },
  });

  return NextResponse.json({ approval });
}
