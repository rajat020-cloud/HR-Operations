import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Approval, Exception, Workflow, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { triggerNotification } from "@/services/notification-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { ensureSeeded } from "@/services/seed-service";
import { parseJsonBody, isValidObjectId } from "@/lib/api-utils";

export async function GET() {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const filter: Record<string, unknown> = {};
  if (session.role === "Employee") {
    filter.requestedById = session.userId;
  }

  const approvals = await Approval.find(filter)
    .populate("exceptionId", "exceptionCode title severity")
    .populate("workflowId", "title category")
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ approvals });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { data: body, error: jsonErr } = await parseJsonBody<{
    exceptionId?: string;
    workflowId?: string;
    approverRole?: "Admin" | "HR Manager" | "Department Manager";
    actionType?: "Escalate" | "Reassign" | "SLA Override" | "Access Provisioning" | "Workflow Override";
    title?: string;
    description?: string;
    payload?: Record<string, unknown>;
  }>(req);
  if (jsonErr) return jsonErr;

  await connectDB();

  const actionType = body.actionType || "Access Provisioning";
  const approverRole = body.approverRole || "HR Manager";
  const exceptionId = body.exceptionId && isValidObjectId(body.exceptionId) ? body.exceptionId : undefined;
  const workflowId = body.workflowId && isValidObjectId(body.workflowId) ? body.workflowId : undefined;

  // Prevent duplicate pending approval submissions for the same entity + actionType
  const dupFilter: Record<string, unknown> = { status: "Pending", actionType };
  if (exceptionId) dupFilter.exceptionId = exceptionId;
  else if (workflowId) dupFilter.workflowId = workflowId;
  else dupFilter.title = body.title || "Operational Action Approval";

  const existingPending = await Approval.findOne(dupFilter).lean();
  if (existingPending) {
    return NextResponse.json(
      { error: "A pending approval request for this item already exists", approval: existingPending },
      { status: 409 }
    );
  }

  const approval = await Approval.create({
    exceptionId,
    workflowId,
    requestedById: session.userId,
    requestedByName: session.name,
    approverRole,
    actionType,
    title: body.title || "Operational Action Approval",
    description: body.description || "Approval requested for HR operations.",
    payload: body.payload || {},
    status: "Pending",
  });

  let affectedDepartmentId: string | undefined;
  if (workflowId) {
    const wf = await Workflow.findById(workflowId).lean();
    if (wf?.departmentId) affectedDepartmentId = wf.departmentId.toString();
  }

  if (exceptionId) {
    const exc = await Exception.findById(exceptionId);
    if (exc) {
      if (exc.responsibleDepartmentId) {
        affectedDepartmentId = exc.responsibleDepartmentId.toString();
      }
      const prev = exc.status;
      exc.status = "Awaiting Approval";
      exc.resolutionHistory.push({
        action: `Requested Approval (${approval.actionType})`,
        actorId: session.userId as never,
        actorName: session.name,
        previousStatus: prev,
        newStatus: "Awaiting Approval",
        note: approval.title,
        timestamp: new Date(),
      });
      await exc.save();
    }
  }

  await triggerNotification({
    eventKey: `approval-req:${approval._id.toString()}`,
    type: "Approval Pending",
    category: "Approvals",
    severity: "High",
    title: `Approval Required: ${approval.title}`,
    message: `Requested by ${session.name} (${approval.actionType})`,
    entityType: "Approval",
    entityId: approval._id,
    actionUrl: "/action-center",
    recipientRole: approval.approverRole,
  });

  await publishRealtimeEvent({
    eventId: `appr_created_${approval._id.toString()}`,
    type: "APPROVAL_CREATED",
    actorUserId: session.userId,
    entityId: approval._id.toString(),
    entityType: "Approval",
    affectedUserIds: [session.userId],
    affectedRoles: ["Admin", "HR Manager", approval.approverRole],
    affectedDepartmentId,
    summaryFields: {
      title: approval.title,
      actionType: approval.actionType,
      status: approval.status,
      requestedByName: session.name,
    },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "REQUEST_APPROVAL",
    entityType: "Approval",
    entityId: approval._id.toString(),
    newState: { title: approval.title, actionType: approval.actionType },
  });

  return NextResponse.json({ approval }, { status: 201 });
}
