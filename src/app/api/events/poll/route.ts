import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { queryAuthorizedEvents } from "@/services/realtime-engine";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();

  const sinceParam = req.nextUrl.searchParams.get("since");
  let since = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 30_000);
  if (Number.isNaN(since.getTime())) {
    since = new Date(Date.now() - 30_000);
  }

  const events = await queryAuthorizedEvents(session, since);
  return NextResponse.json({
    events,
    serverTime: new Date().toISOString(),
  });
}
