import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { User, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";
import { publishRealtimeEvent } from "@/services/realtime-engine";

const patchUserSchema = z.object({
  role: z.enum(["Admin", "HR Manager", "Department Manager", "Employee"]).optional(),
  departmentId: z.string().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("user");

  if (id === session.userId) {
    return NextResponse.json(
      { error: "Administrators cannot modify or deactivate their own role." },
      { status: 400 }
    );
  }

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
  }

  await connectDB();
  const updateData: Record<string, unknown> = {};
  if (parsed.data.role) updateData.role = parsed.data.role;
  if (typeof parsed.data.isActive === "boolean") updateData.isActive = parsed.data.isActive;
  if (parsed.data.departmentId && isValidObjectId(parsed.data.departmentId)) {
    updateData.departmentId = parsed.data.departmentId;
  }

  const user = await User.findByIdAndUpdate(id, updateData, { new: true })
    .select("-passwordHash -resetTokenHash -resetTokenExpiresAt")
    .lean();

  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  await publishRealtimeEvent({
    type: "USER_PERMISSIONS_UPDATED",
    actorUserId: session.userId,
    entityId: id,
    entityType: "User",
    affectedUserIds: [id],
    affectedRoles: ["Admin"],
    summaryFields: { role: user.role },
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "UPDATE_USER_ROLE",
    entityType: "User",
    entityId: id,
    newState: updateData,
  });

  return NextResponse.json({ user });
}
