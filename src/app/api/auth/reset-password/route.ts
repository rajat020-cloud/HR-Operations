import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { User, AuditLog } from "@/models";
import { hashPassword } from "@/lib/auth";
import { parseJsonBody } from "@/lib/api-utils";

const resetSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function POST(req: NextRequest) {
  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid reset token and a password of at least 8 characters." },
      { status: 400 }
    );
  }

  await connectDB();
  const tokenHash = crypto
    .createHash("sha256")
    .update(parsed.data.token)
    .digest("hex");

  const user = await User.findOne({
    resetTokenHash: tokenHash,
    resetTokenExpiresAt: { $gt: new Date() },
    isActive: true,
  });

  if (!user) {
    return NextResponse.json(
      { error: "This reset link is invalid or has expired. Please request a new one." },
      { status: 400 }
    );
  }

  user.passwordHash = await hashPassword(parsed.data.password);
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  await user.save();

  await AuditLog.create({
    actorId: user._id,
    actorName: user.name,
    actorRole: user.role,
    action: "RESET_PASSWORD",
    entityType: "User",
    entityId: user._id.toString(),
  });

  return NextResponse.json({
    message: "Your password has been updated. You can now sign in.",
  });
}
