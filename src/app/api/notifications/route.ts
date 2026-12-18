import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Notification } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { buildNotificationScopeFilter } from "@/services/notification-engine";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const scope = buildNotificationScopeFilter(session);
  const category = req.nextUrl.searchParams.get("category");
  const filter: Record<string, unknown> =
    category && category !== "All" ? { $and: [scope, { category }] } : scope;

  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({ $and: [scope, { isRead: false }] }),
  ]);

  return NextResponse.json({ notifications, unreadCount });
}
