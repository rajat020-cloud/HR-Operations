import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { Exception } from "@/models";

export async function GET() {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const filter: Record<string, unknown> = { status: "Resolved" };
  if (session.role === "Department Manager" && session.departmentId) {
    filter.responsibleDepartmentId = session.departmentId;
  }

  const resolved = await Exception.find(filter).sort({ resolvedAt: 1 }).lean();

  const trend = resolved.map((e) => {
    const start = new Date(e.detectedAt).getTime();
    const end = e.resolvedAt ? new Date(e.resolvedAt).getTime() : start;
    const hours = Math.round(Math.max(1, (end - start) / (1000 * 60 * 60)) * 10) / 10;
    return {
      code: e.exceptionCode,
      category: e.category,
      severity: e.severity,
      resolutionHours: hours,
      resolvedAt: e.resolvedAt,
    };
  });

  const avgHours =
    trend.length > 0
      ? Math.round((trend.reduce((a, b) => a + b.resolutionHours, 0) / trend.length) * 10) / 10
      : 0;

  return NextResponse.json({ trend, avgHours, totalResolved: trend.length });
}
