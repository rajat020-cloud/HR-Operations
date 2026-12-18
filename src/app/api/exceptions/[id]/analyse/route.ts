import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { analyseExceptionWithAI } from "@/services/ai-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!checkRateLimit(`ai-analyse:${session.userId}`, 15, 60_000)) {
    return NextResponse.json({ error: "Rate limit exceeded for AI analysis" }, { status: 429 });
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("exception");

  await connectDB();

  try {
    const analysis = await analyseExceptionWithAI(id);
    return NextResponse.json({ analysis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Analysis failed" },
      { status: 404 }
    );
  }
}
