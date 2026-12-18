import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";

export async function GET() {
  const { error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  await connectDB();
  const logs = await AuditLog.find().sort({ timestamp: -1 }).limit(50).lean();
  return NextResponse.json({ logs });
}
