import { NextResponse } from "next/server";
import { getServerSession, SessionUser } from "@/lib/auth";
import type { UserRole } from "@/models";

export async function requireAuth(allowedRoles?: UserRole[]): Promise<
  | { session: SessionUser; error: null }
  | { session: null; error: NextResponse }
> {
  const session = await getServerSession();
  if (!session) {
    return {
      session: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: `Forbidden: requires one of [${allowedRoles.join(", ")}]` },
        { status: 403 }
      ),
    };
  }

  return { session, error: null };
}

export function canManageOperations(role: UserRole): boolean {
  return role === "Admin" || role === "HR Manager";
}

export function canApproveActions(role: UserRole): boolean {
  return role === "Admin" || role === "HR Manager" || role === "Department Manager";
}
