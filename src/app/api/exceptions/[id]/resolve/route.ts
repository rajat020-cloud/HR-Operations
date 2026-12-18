import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Exception, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { triggerNotification } from "@/services/notification-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("exception");

  await connectDB();
  const body = await req.json().catch(() => ({}));
  const targetStatus = body.dismiss ? "Dismissed" : "Resolved";

  const exc = await Exception.findById(id);
  if (!exc) return NextResponse.json({ error: "Exception not found" }, { status: 404 });

  const prevStatus = exc.status;
  exc.status = targetStatus;
  exc.resolvedAt = new Date();
  exc.resolvedBy = session.userId as never;
  exc.resolutionNotes = body.resolutionNotes || `${targetStatus} by ${session.name}`;
  exc.resolutionHistory.push({
    action: targetStatus === "Dismissed" ? "Dismissed False Positive" : "Resolved Exception",
    actorId: session.userId as never,
    actorName: session.name,
    previousStatus: prevStatus,
    newStatus: targetStatus,
    note: exc.resolutionNotes || "",
    timestamp: new Date(),
  });
  await exc.save();

  await triggerNotification({
    eventKey: `exc-resolved:${exc._id.toString()}:${Date.now()}`,
    type: "Exception Resolved",
    severity: "Low",
    title: `${exc.exceptionCode} ${targetStatus}`,
    message: `${exc.title} was ${targetStatus.toLowerCase()} by ${session.name}.`,
    entityType: "Exception",
    entityId: exc._id,
    recipientRole: "HR Manager",
    escalationLevel: 0,
  });

  await publishRealtimeEvent({
    type: "EXCEPTION_RESOLVED",
    actorUserId: session.userId,
    entityId: exc._id.toString(),
    entityType: "Exception",
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: exc.responsibleDepartmentId?.toString(),
    summaryFields: { exceptionCode: exc.exceptionCode, status: targetStatus },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: targetStatus === "Dismissed" ? "DISMISS_EXCEPTION" : "RESOLVE_EXCEPTION",
    entityType: "Exception",
    entityId: exc._id.toString(),
    previousState: { status: prevStatus },
    newState: { status: targetStatus, resolutionNotes: exc.resolutionNotes },
  });

  return NextResponse.json({ exception: exc });
}
