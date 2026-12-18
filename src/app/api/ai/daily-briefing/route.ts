import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { generateDailyBriefing } from "@/services/ai-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { ensureSeeded } from "@/services/seed-service";

export async function POST() {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!checkRateLimit(`ai-briefing:${session.userId}`, 15, 60_000)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  await connectDB();
  await ensureSeeded();

  const result = await generateDailyBriefing();
  return NextResponse.json(result);
}
