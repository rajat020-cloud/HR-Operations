import { NextResponse } from "next/server";
import { getServerSession, SessionUser } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { User, type UserRole } from "@/models";
import {
  ROLE_POLICIES,
  hasPermission,
  canAccessSection,
  canPerformAction,
  type ActionKey,
  type SectionKey,
} from "./matrix";

export {
  ROLE_POLICIES,
  hasPermission,
  canAccessSection,
  canPerformAction,
  type ActionKey,
  type SectionKey,
};

/**
 * Authenticates the request using the server-side JWT cookie AND refreshes the
 * user's live role, departmentId, employeeId, and active status from MongoDB
 * so real-time role/permission changes take effect immediately.
 */
export async function requireAuth(allowedRoles?: UserRole[]): Promise<
  | { session: SessionUser; error: null }
  | { session: null; error: NextResponse }
> {
  const tokenSession = await getServerSession();
  if (!tokenSession) {
    return {
      session: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  let liveSession: SessionUser = tokenSession;
  try {
    await connectDB();
    const dbUser = await User.findById(tokenSession.userId)
      .select("name email role departmentId employeeId isActive")
      .lean();

    if (!dbUser || !dbUser.isActive) {
      return {
        session: null,
        error: NextResponse.json({ error: "Account is inactive or no longer exists" }, { status: 401 }),
      };
    }

    liveSession = {
      userId: dbUser._id.toString(),
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      departmentId: dbUser.departmentId?.toString(),
      employeeId: dbUser.employeeId?.toString(),
    };
  } catch {
    // If DB lookup fails transiently, fall back to verified token session
  }

  if (allowedRoles && !allowedRoles.includes(liveSession.role)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: `Forbidden: requires one of [${allowedRoles.join(", ")}]` },
        { status: 403 }
      ),
    };
  }

  return { session: liveSession, error: null };
}

export function requirePermission(session: SessionUser, action: ActionKey): NextResponse | null {
  if (!hasPermission(session.role, action)) {
    return NextResponse.json(
      { error: "Forbidden: you do not have permission to perform this action" },
      { status: 403 }
    );
  }
  return null;
}

export function canManageOperations(role: UserRole): boolean {
  return role === "Admin" || role === "HR Manager";
}

export function canApproveActions(role: UserRole): boolean {
  return role === "Admin" || role === "HR Manager" || role === "Department Manager";
}
