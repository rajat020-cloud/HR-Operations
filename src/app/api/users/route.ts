import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { User, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { hashPassword } from "@/lib/auth";
import { parseJsonBody, isValidObjectId } from "@/lib/api-utils";

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["Admin", "HR Manager", "Department Manager", "Employee"]),
  departmentId: z.string().optional(),
});

export async function GET() {
  const { error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  await connectDB();
  const users = await User.find()
    .select("-passwordHash -resetTokenHash -resetTokenExpiresAt")
    .populate("departmentId", "name code")
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin"]);
  if (error) return error;

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide valid name, email, password (min 6 chars), and role." },
      { status: 400 }
    );
  }

  await connectDB();
  const email = parsed.data.email.toLowerCase().trim();
  const existing = await User.findOne({ email });
  if (existing) {
    return NextResponse.json(
      { error: "A user with this email already exists." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const user = await User.create({
    name: parsed.data.name.trim(),
    email,
    passwordHash,
    role: parsed.data.role,
    departmentId:
      parsed.data.departmentId && isValidObjectId(parsed.data.departmentId)
        ? parsed.data.departmentId
        : undefined,
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "CREATE_USER",
    entityType: "User",
    entityId: user._id.toString(),
    newState: { email: user.email, role: user.role },
  });

  return NextResponse.json(
    {
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    },
    { status: 201 }
  );
}
