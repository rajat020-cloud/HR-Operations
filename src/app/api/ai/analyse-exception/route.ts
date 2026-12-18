import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { analyseExceptionWithAI } from "@/services/ai-engine";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!checkRateLimit(`ai-analyse:${session.userId}`, 15, 60_000)) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  await connectDB();
  const body = await req.json();
  if (!body.exceptionId) {
    return NextResponse.json({ error: "exceptionId is required" }, { status: 400 });
  }

  try {
    const analysis = await analyseExceptionWithAI(body.exceptionId);
    return NextResponse.json({ analysis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Analysis failed" },
      { status: 404 }
    );
  }
}
