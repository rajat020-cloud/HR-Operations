import { NextResponse } from "next/server";
import { getServerSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models";
import { ROLE_POLICIES } from "@/lib/permissions";

export async function GET() {
  try {
    await connectDB();
    const tokenSession = await getServerSession();
    if (!tokenSession) {
      return NextResponse.json({ user: null }, { status: 200 });
    }

    const dbUser = await User.findById(tokenSession.userId)
      .select("name email role departmentId employeeId isActive")
      .lean();

    if (!dbUser || !dbUser.isActive) {
      return NextResponse.json({ user: null }, { status: 200 });
    }

    const liveUser = {
      userId: dbUser._id.toString(),
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      departmentId: dbUser.departmentId?.toString(),
      employeeId: dbUser.employeeId?.toString(),
      permissions: ROLE_POLICIES[dbUser.role],
    };

    return NextResponse.json({ user: liveUser }, { status: 200 });
  } catch (err) {
    console.error("Session error:", err);
    return NextResponse.json({ user: null }, { status: 200 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
