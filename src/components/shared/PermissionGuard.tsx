"use client";

import React, { createContext, useContext } from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import {
  hasPermission,
  canAccessSection,
  type ActionKey,
  type SectionKey,
} from "@/lib/permissions/matrix";
import type { UserRole } from "@/models/User";
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui";

export interface ClientSession {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId?: string;
  employeeId?: string;
}

const SessionContext = createContext<ClientSession | null>(null);

export function SessionProvider({
  session,
  children,
}: {
  session: ClientSession;
  children: React.ReactNode;
}) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession(): ClientSession | null {
  return useContext(SessionContext);
}

export function usePermissions() {
  const session = useSession();
  return {
    role: session?.role,
    can: (action: ActionKey) => hasPermission(session?.role, action),
    canView: (section: SectionKey) => canAccessSection(session?.role, section),
  };
}

export function PermissionGuard({
  action,
  section,
  fallback = null,
  children,
}: {
  action?: ActionKey;
  section?: SectionKey;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const session = useSession();
  if (!session) return <>{fallback}</>;
  if (action && !hasPermission(session.role, action)) return <>{fallback}</>;
  if (section && !canAccessSection(session.role, section)) return <>{fallback}</>;
  return <>{children}</>;
}

export function ProtectedRoute({
  section,
  children,
}: {
  section: SectionKey;
  children: React.ReactNode;
}) {
  const session = useSession();
  if (!session) return null;

  if (!canAccessSection(session.role, section)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-red-500/30">
          <CardHeader>
            <div className="h-10 w-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 mb-2">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <CardTitle>Access Restricted</CardTitle>
            <CardDescription>
              Your current role ({session.role}) does not have permission to view this section.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/">
              <Button size="sm">
                <ArrowLeft className="h-4 w-4" />
                Return to Home
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
