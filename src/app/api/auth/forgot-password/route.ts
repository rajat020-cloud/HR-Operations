import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { User, AuditLog } from "@/models";
import { parseJsonBody } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";

const forgotSchema = z.object({
  email: z.string().email(),
});

export async function POST(req: NextRequest) {
  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid work email address." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase().trim();
  if (!checkRateLimit(`forgot-pwd:${email}`, 5, 60_000)) {
    return NextResponse.json(
      { error: "Too many reset requests. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  await connectDB();
  const user = await User.findOne({ email, isActive: true });

  if (user) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

    user.resetTokenHash = tokenHash;
    user.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    await AuditLog.create({
      actorId: user._id,
      actorName: user.name,
      actorRole: user.role,
      action: "REQUEST_PASSWORD_RESET",
      entityType: "User",
      entityId: user._id.toString(),
    });

    // In local development without an SMTP provider, return a dev-only reset path
    const devResetUrl =
      process.env.NODE_ENV !== "production"
        ? `/reset-password?token=${rawToken}`
        : undefined;

    return NextResponse.json({
      message:
        "If an account exists for that email address, password reset instructions have been sent.",
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  }

  // Generic response prevents account enumeration
  return NextResponse.json({
    message:
      "If an account exists for that email address, password reset instructions have been sent.",
  });
}
