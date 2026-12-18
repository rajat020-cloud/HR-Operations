import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { resetAndSeedDemoData } from "@/services/seed-service";
import { AuditLog } from "@/models";

export async function POST() {
  const { session, error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  await connectDB();
  const result = await resetAndSeedDemoData();

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "RESET_DEMO_DATA",
    entityType: "System",
    entityId: "demo-seed",
    metadata: result,
  });

  return NextResponse.json({ ok: true, ...result });
}
