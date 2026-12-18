import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { runExceptionScan } from "@/services/exception-engine";
import { publishRealtimeEvent } from "@/services/realtime-engine";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  const body = await req.json().catch(() => ({}));
  const result = await runExceptionScan({
    workflowId: body.workflowId,
    actorName: session.name,
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "RUN_EXCEPTION_SCAN",
    entityType: "ExceptionEngine",
    entityId: body.workflowId || "all",
    metadata: result,
  });

  if (result.createdCount > 0 || result.updatedCount > 0) {
    await publishRealtimeEvent({
      type: "EXCEPTION_CREATED",
      actorUserId: session.userId,
      entityId: body.workflowId || "scan",
      entityType: "Exception",
      affectedRoles: ["Admin", "HR Manager", "Department Manager"],
      summaryFields: {
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
      },
    });
  }

  return NextResponse.json(result);
}
