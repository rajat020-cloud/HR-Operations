"use client";

import React, { useEffect, useState, useSyncExternalStore, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Home,
  AlertCircle,
  UserCheck,
  Briefcase,
  FileCheck2,
  CheckSquare,
  Users,
  Network,
  BarChart3,
  Bot,
  Bell,
  HelpCircle,
  Settings,
  Search,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ShieldAlert,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { RealtimeProvider, useRealtime, useRealtimeRefresh } from "./RealtimeProvider";
import { NotificationDropdown } from "./NotificationDropdown";
import { OnboardingWalkthrough } from "./OnboardingWalkthrough";
import {
  SessionProvider,
  ProtectedRoute,
  type ClientSession,
} from "./PermissionGuard";
import {
  canAccessSection,
  getSectionForPath,
  type SectionKey,
} from "@/lib/permissions/matrix";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: SectionKey;
  matchPath: string;
  matchQuery?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home, section: "home", matchPath: "/" },
  {
    href: "/exceptions",
    label: "Issues to Resolve",
    icon: AlertCircle,
    section: "issues",
    matchPath: "/exceptions",
  },
  {
    href: "/workflows?category=New+Employee+Onboarding",
    label: "Employee Onboarding",
    icon: UserCheck,
    section: "onboarding",
    matchPath: "/workflows",
    matchQuery: "New Employee Onboarding",
  },
  {
    href: "/workflows?category=Recruitment+Process",
    label: "Recruitment",
    icon: Briefcase,
    section: "recruitment",
    matchPath: "/workflows",
    matchQuery: "Recruitment Process",
  },
  {
    href: "/action-center?tab=approvals",
    label: "Employee Requests",
    icon: FileCheck2,
    section: "requests",
    matchPath: "/action-center",
    matchQuery: "approvals",
  },
  {
    href: "/action-center",
    label: "Tasks & Approvals",
    icon: CheckSquare,
    section: "tasks",
    matchPath: "/action-center",
  },
  {
    href: "/dependency-map",
    label: "What Is Blocking Work?",
    icon: Network,
    section: "dependencies",
    matchPath: "/dependency-map",
  },
  {
    href: "/team",
    label: "Team & Employees",
    icon: Users,
    section: "employees",
    matchPath: "/team",
  },
  {
    href: "/analytics",
    label: "Reports",
    icon: BarChart3,
    section: "reports",
    matchPath: "/analytics",
  },
  { href: "/copilot", label: "AI Assistant", icon: Bot, section: "copilot", matchPath: "/copilot" },
  { href: "/notifications", label: "Notifications", icon: Bell, section: "notifications", matchPath: "/notifications" },
  { href: "/help", label: "Help Centre", icon: HelpCircle, section: "help", matchPath: "/help" },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    section: "settings",
    matchPath: "/settings",
  },
];

function ConnectionPill() {
  const { status } = useRealtime();
  return (
    <span
      title={`Live updates: ${status}`}
      className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--muted)]/50 text-[11px] font-medium"
    >
      <span
        className={`h-2 w-2 rounded-full ${
          status === "live"
            ? "bg-emerald-500 animate-pulse"
            : status === "polling"
              ? "bg-amber-500"
              : "bg-zinc-400"
        }`}
      />
      {status === "live" ? "Live" : status === "polling" ? "Syncing" : "Connecting"}
    </span>
  );
}

function PermissionSyncListener({ onPermissionsUpdated }: { onPermissionsUpdated: () => void }) {
  useRealtimeRefresh(
    () => {
      onPermissionsUpdated();
    },
    ["USER_PERMISSIONS_UPDATED", "STATE_RECONCILE"]
  );
  return null;
}

const emptySubscribe = () => () => {};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [session, setSession] = useState<ClientSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/session");
      const data = await r.json();
      if (!data.user) {
        router.replace("/login");
      } else {
        setSession(data.user);
      }
    } catch {
      // ignore transient error
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (!data.user) {
          router.replace("/login");
        } else {
          setSession(data.user);
          fetch("/api/notifications")
            .then((nr) => (nr.ok ? nr.json() : { unreadCount: 0 }))
            .then((nd) => {
              if (!cancelled) setUnreadCount(nd.unreadCount || 0);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) router.replace("/login");
      })
      .finally(() => {
        if (!cancelled) setLoadingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !session) return;
    if (canAccessSection(session.role, "issues")) {
      router.push(`/exceptions?search=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      router.push("/action-center");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Signed out safely.");
    router.replace("/login");
  };

  if (loadingSession || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white">
            <ShieldAlert className="h-5 w-5 animate-pulse" />
          </div>
          <p className="text-sm text-[var(--muted-foreground)]">
            Loading PeopleOps Sentinel...
          </p>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) =>
    canAccessSection(session.role, item.section)
  );

  const currentCat = searchParams.get("category") || "";
  const currentTab = searchParams.get("tab") || "";
  const currentSection = getSectionForPath(pathname, currentCat);

  const isNavActive = (item: NavItem) => {
    if (item.href === "/") return pathname === "/";
    if (item.matchPath === "/workflows") {
      return pathname === "/workflows" && currentCat === (item.matchQuery || "");
    }
    if (item.matchPath === "/action-center") {
      if (item.matchQuery === "approvals") {
        return pathname === "/action-center" && currentTab === "approvals";
      }
      return pathname === "/action-center" && currentTab !== "approvals";
    }
    return pathname.startsWith(item.matchPath);
  };

  return (
    <RealtimeProvider userId={session.userId}>
      <SessionProvider session={session}>
        <PermissionSyncListener onPermissionsUpdated={refreshSession} />
        <div className="min-h-screen flex bg-[var(--background)] text-[var(--foreground)] overflow-x-hidden">
          {mobileOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
          )}

          <aside
            aria-label="Primary navigation"
            className={cn(
              "fixed inset-y-0 left-0 z-50 flex flex-col bg-[var(--sidebar)] text-[var(--sidebar-foreground)] border-r border-zinc-800/80 transition-all duration-200 lg:static lg:translate-x-0",
              collapsed ? "lg:w-20" : "lg:w-64",
              mobileOpen ? "w-64 translate-x-0" : "w-64 -translate-x-full"
            )}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-800/80">
              <Link href="/" className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <ShieldAlert className="h-4.5 w-4.5" />
                </div>
                {!collapsed && (
                  <div className="truncate">
                    <div className="text-sm font-semibold tracking-tight text-white">
                      PeopleOps Sentinel
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-400/90">
                      HR Operations
                    </div>
                  </div>
                )}
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="lg:hidden text-zinc-400 hover:text-white p-1"
              >
                <X className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="hidden lg:inline-flex text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                      active
                        ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                        : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60"
                    )}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && item.href === "/notifications" && unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500 text-zinc-950">
                        {unreadCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="p-3 border-t border-zinc-800/80">
              {collapsed ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="w-full flex items-center justify-center p-2.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800/60 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              ) : (
                <div className="rounded-lg bg-zinc-900/90 border border-zinc-800 p-3">
                  <div className="text-xs font-medium text-white truncate">
                    {session.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {session.email}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                      {session.role}
                    </span>
                    <button
                      type="button"
                      onClick={handleLogout}
                      aria-label="Sign out"
                      className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-red-400 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>

          <div className="flex-1 flex flex-col min-w-0">
            <header className="h-16 sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-1 max-w-md min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Open navigation menu"
                  className="lg:hidden p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] shrink-0"
                >
                  <Menu className="h-4 w-4" />
                </button>
                {canAccessSection(session.role, "issues") && (
                  <form onSubmit={handleSearch} className="relative flex-1 min-w-0">
                    <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
                    <input
                      aria-label="Search employees or issues"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search employees, issues, or tasks..."
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </form>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <ConnectionPill />
                <NotificationDropdown />

                {mounted && (
                  <button
                    type="button"
                    aria-label="Toggle color theme"
                    onClick={() =>
                      setTheme(resolvedTheme === "dark" ? "light" : "dark")
                    }
                    className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
                    title="Toggle light or dark mode"
                  >
                    {resolvedTheme === "dark" ? (
                      <Sun className="h-4 w-4" />
                    ) : (
                      <Moon className="h-4 w-4" />
                    )}
                  </button>
                )}

                <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[var(--border)]">
                  <div className="h-8 w-8 rounded-full bg-emerald-600/15 border border-emerald-600/30 flex items-center justify-center text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {session.name
                      .split(" ")
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)}
                  </div>
                  <div className="leading-tight">
                    <div className="text-xs font-medium">{session.name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {session.role}
                    </div>
                  </div>
                </div>
              </div>
            </header>

            <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto min-w-0">
              <ProtectedRoute section={currentSection}>{children}</ProtectedRoute>
            </main>
          </div>

          <OnboardingWalkthrough />
        </div>
      </SessionProvider>
    </RealtimeProvider>
  );
}
