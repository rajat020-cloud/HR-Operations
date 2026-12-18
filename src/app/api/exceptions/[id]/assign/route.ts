import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Exception, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { triggerNotification } from "@/services/notification-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("exception");

  const { data: body, error: jsonErr } = await parseJsonBody<{ ownerName?: string; departmentId?: string }>(req);
  if (jsonErr) return jsonErr;

  const ownerName = String(body.ownerName || "").trim();
  if (!ownerName) {
    return NextResponse.json({ error: "ownerName is required" }, { status: 400 });
  }

  await connectDB();
  const exc = await Exception.findById(id);
  if (!exc) return NextResponse.json({ error: "Exception not found" }, { status: 404 });

  const prevOwner = exc.responsibleOwnerName;
  exc.responsibleOwnerName = ownerName;
  if (body.departmentId && isValidObjectId(body.departmentId)) {
    exc.responsibleDepartmentId = body.departmentId as never;
  }
  exc.resolutionHistory.push({
    action: "Reassigned Owner",
    actorId: session.userId as never,
    actorName: session.name,
    previousStatus: exc.status,
    newStatus: exc.status,
    note: `Reassigned from ${prevOwner} to ${ownerName}`,
    timestamp: new Date(),
  });
  await exc.save();

  await triggerNotification({
    eventKey: `exc-assigned:${exc._id.toString()}:${ownerName}:${Date.now()}`,
    type: "Task Assigned",
    severity: exc.severity,
    title: `${exc.exceptionCode} assigned to ${ownerName}`,
    message: exc.title,
    entityType: "Exception",
    entityId: exc._id,
    recipientRole: "Department Manager",
  });

  await publishRealtimeEvent({
    type: "EXCEPTION_ASSIGNED",
    actorUserId: session.userId,
    entityId: exc._id.toString(),
    entityType: "Exception",
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: exc.responsibleDepartmentId?.toString(),
    summaryFields: { exceptionCode: exc.exceptionCode, ownerName },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "ASSIGN_EXCEPTION",
    entityType: "Exception",
    entityId: exc._id.toString(),
    previousState: { responsibleOwnerName: prevOwner },
    newState: { responsibleOwnerName: ownerName },
  });

  return NextResponse.json({ exception: exc });
}
