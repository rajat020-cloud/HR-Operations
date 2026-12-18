import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Notification } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { buildNotificationScopeFilter } from "@/services/notification-engine";
import { isValidObjectId, invalidIdResponse } from "@/lib/api-utils";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { id } = await context.params;
  await connectDB();
  const body = await req.json().catch(() => ({ isRead: true }));
  const scope = buildNotificationScopeFilter(session);

  if (id === "mark-all-read") {
    await Notification.updateMany({ $and: [scope, { isRead: false }] }, { isRead: true });
    return NextResponse.json({ ok: true });
  }

  if (!isValidObjectId(id)) return invalidIdResponse("notification");

  const notification = await Notification.findOneAndUpdate(
    { $and: [{ _id: id }, scope] },
    { isRead: body.isRead !== false },
    { new: true }
  ).lean();

  if (!notification) {
    return NextResponse.json({ error: "Notification not found or forbidden" }, { status: 404 });
  }

  return NextResponse.json({ notification });
}
