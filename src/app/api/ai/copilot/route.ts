import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { copilotQuerySchema } from "@/lib/validations";
import { runCopilotQuery } from "@/services/ai-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { ensureSeeded } from "@/services/seed-service";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!checkRateLimit(`ai-copilot:${session.userId}`, 20, 60_000)) {
    return NextResponse.json({ error: "Rate limit exceeded for AI Copilot" }, { status: 429 });
  }

  await connectDB();
  await ensureSeeded();

  const body = await req.json();
  const parsed = copilotQuerySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid operational question." }, { status: 400 });
  }

  const result = await runCopilotQuery({
    query: parsed.data.query,
    role: session.role,
    departmentId: session.departmentId,
    employeeId: session.employeeId,
  });

  return NextResponse.json(result);
}
