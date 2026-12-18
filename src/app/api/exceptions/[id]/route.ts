import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { Exception, AIAnalysis, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";

const patchExceptionSchema = z.object({
  status: z
    .enum(["Open", "Investigating", "Action Required", "Awaiting Approval", "Resolved", "Dismissed"])
    .optional(),
  severity: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
  note: z.string().max(1000).optional(),
  action: z.string().max(120).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("exception");

  await connectDB();

  const exception = await Exception.findById(id)
    .populate("affectedEmployeeId", "name email roleTitle joiningDate status")
    .populate("affectedWorkflowId", "title category status progress targetDate")
    .populate("responsibleDepartmentId", "name code headName headEmail")
    .populate("relatedTaskIds", "title status dueDate ownerName blockedReason")
    .populate("blockedTaskIds", "title status dueDate ownerName blockedReason")
    .lean();

  if (!exception) return NextResponse.json({ error: "Exception not found" }, { status: 404 });

  if (
    session.role === "Department Manager" &&
    session.departmentId &&
    exception.responsibleDepartmentId?._id?.toString() !== session.departmentId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const latestAnalysis = await AIAnalysis.findOne({ exceptionId: id })
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ exception, latestAnalysis });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("exception");

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = patchExceptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  await connectDB();
  const exc = await Exception.findById(id);
  if (!exc) return NextResponse.json({ error: "Exception not found" }, { status: 404 });

  const prevStatus = exc.status;
  const prevSeverity = exc.severity;

  if (parsed.data.status) exc.status = parsed.data.status;
  if (parsed.data.severity) exc.severity = parsed.data.severity;
  if (parsed.data.note || parsed.data.action) {
    exc.resolutionHistory.push({
      action: parsed.data.action || "Status / Note Update",
      actorId: session.userId as never,
      actorName: session.name,
      previousStatus: prevStatus,
      newStatus: exc.status,
      note: parsed.data.note || `Updated status to ${exc.status}`,
      timestamp: new Date(),
    });
  }

  await exc.save();

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "UPDATE_EXCEPTION",
    entityType: "Exception",
    entityId: exc._id.toString(),
    previousState: { status: prevStatus, severity: prevSeverity },
    newState: { status: exc.status, severity: exc.severity },
    metadata: { note: parsed.data.note },
  });

  return NextResponse.json({ exception: exc });
}
