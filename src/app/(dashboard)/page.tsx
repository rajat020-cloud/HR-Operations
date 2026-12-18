"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  FileCheck2,
  Sparkles,
  Users,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Button,
  Badge,
  Skeleton,
} from "@/components/ui";
import { statusBadgeClass, severityBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { format, formatDistanceToNow, isToday, isBefore, addDays } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";
import { PermissionGuard, usePermissions } from "@/components/shared/PermissionGuard";

interface SummaryData {
  kpis: {
    totalActiveWorkflows: number;
    openExceptions: number;
    criticalExceptions: number;
    atRiskEmployees: number;
    overdueTasks: number;
    avgResolutionHours: number;
    pendingApprovals: number;
  };
  topExceptions: Array<{
    _id: string;
    exceptionCode: string;
    title: string;
    category: string;
    severity: string;
    status: string;
    rootCause: string;
    recommendedResolution: string;
    dueDate?: string;
    affectedEmployeeId?: { name: string };
    responsibleDepartmentId?: { name: string };
  }>;
}

interface TaskItem {
  _id: string;
  title: string;
  ownerName: string;
  status: string;
  dueDate: string;
  blockedReason?: string;
  workflowId?: { title: string };
}

interface EmployeeItem {
  _id: string;
  name: string;
  roleTitle: string;
  status: string;
  joiningDate: string;
}

interface AuditItem {
  _id: string;
  actorName: string;
  action: string;
  entityType: string;
  timestamp: string;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function friendlyActionLabel(action: string): string {
  switch (action) {
    case "APPROVE_REQUEST":
      return "approved a request";
    case "REJECT_REQUEST":
      return "rejected a request";
    case "REQUEST_APPROVAL":
      return "submitted a request for approval";
    case "COMPLETE_TASK":
      return "completed a task";
    case "RESOLVE_EXCEPTION":
      return "resolved an HR issue";
    case "ASSIGN_EXCEPTION":
      return "reassigned an issue";
    case "CREATE_EMPLOYEE":
      return "added a new team member";
    case "CREATE_WORKFLOW":
      return "started a new HR process";
    case "RUN_EXCEPTION_SCAN":
      return "checked for pending issues";
    default:
      return "updated an item";
  }
}

export default function HomeDashboardPage() {
  const { can, canView } = usePermissions();
  const canViewEmployees = canView("employees");
  const canViewAudit = can("view_audit_logs");
  const [userName, setUserName] = useState("there");
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [activity, setActivity] = useState<AuditItem[]>([]);
  const [briefing, setBriefing] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [confirmResolve, setConfirmResolve] = useState<{ id: string; title: string } | null>(null);

  const loadHome = useCallback(async () => {
    try {
      const [sessRes, sumRes, taskRes, empRes, audRes, brRes] = await Promise.all([
        fetch("/api/auth/session"),
        fetch("/api/dashboard/summary"),
        fetch("/api/tasks"),
        canViewEmployees ? fetch("/api/employees") : Promise.resolve(null),
        canViewAudit ? fetch("/api/audit-logs") : Promise.resolve(null),
        fetch("/api/ai/daily-briefing", { method: "POST" }),
      ]);
      if (sessRes.ok) {
        const sd = await sessRes.json();
        if (sd.user?.name) setUserName(sd.user.name.split(" ")[0]);
      }
      if (sumRes.ok) setSummary(await sumRes.json());
      if (taskRes.ok) {
        const td = await taskRes.json();
        setTasks(td.tasks || []);
      }
      if (empRes && empRes.ok) {
        const ed = await empRes.json();
        setEmployees(ed.employees || []);
      }
      if (audRes && audRes.ok) {
        const ad = await audRes.json();
        setActivity(ad.logs || []);
      }
      if (brRes.ok) {
        const bd = await brRes.json();
        setBriefing(bd.briefing || "");
      }
    } catch {
      toast.error("We couldn't load your Home summary right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [canViewEmployees, canViewAudit]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/auth/session").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/dashboard/summary").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/tasks").then((r) => (r.ok ? r.json() : null)),
      canViewEmployees ? fetch("/api/employees").then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
      canViewAudit ? fetch("/api/audit-logs").then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null),
      fetch("/api/ai/daily-briefing", { method: "POST" }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([sessD, sumD, taskD, empD, audD, brD]) => {
        if (cancelled) return;
        if (sessD?.user?.name) setUserName(sessD.user.name.split(" ")[0]);
        if (sumD) setSummary(sumD);
        if (taskD) setTasks(taskD.tasks || []);
        if (empD) setEmployees(empD.employees || []);
        if (audD) setActivity(audD.logs || []);
        if (brD) setBriefing(brD.briefing || "");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewEmployees, canViewAudit]);

  useRealtimeRefresh(() => {
    loadHome();
  });

  const handleCheckIssues = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/exceptions/scan", { method: "POST" });
      if (!res.ok) {
        toast.error("We couldn't check for issues right now. Please try again.");
        return;
      }
      toast.success("All workflows checked. Your Home dashboard is up to date.");
      await loadHome();
    } finally {
      setChecking(false);
    }
  };

  const handleSendReminder = async (excId: string, deptName: string) => {
    try {
      const res = await fetch(`/api/exceptions/${excId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "Investigating",
          action: "Sent Reminder",
          note: `Friendly reminder sent to ${deptName}`,
        }),
      });
      if (!res.ok) {
        toast.error("We couldn't send the reminder right now. Please try again.");
        return;
      }
      toast.success(`Reminder sent to the ${deptName} team.`);
      await loadHome();
    } catch {
      toast.error("We couldn't send the reminder right now. Please try again.");
    }
  };

  const handleResolveIssue = async (excId: string) => {
    try {
      const res = await fetch(`/api/exceptions/${excId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolutionNotes: "Marked as resolved from Home" }),
      });
      if (!res.ok) {
        toast.error("We couldn't mark this issue as resolved right now.");
        return;
      }
      toast.success("Issue marked as resolved.");
      await loadHome();
    } catch {
      toast.error("We couldn't mark this issue as resolved right now.");
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    setBusyTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}/complete`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "We couldn't complete this task right now.");
        return;
      }
      toast.success("Task marked as complete!");
      await loadHome();
    } finally {
      setBusyTaskId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const now = new Date();
  const weekFromNow = addDays(now, 7);
  const joiningSoon = employees.filter(
    (e) =>
      e.status === "Pre-Boarding" &&
      isBefore(new Date(e.joiningDate), weekFromNow)
  );
  const openTasks = tasks.filter((t) => t.status !== "Completed");
  const tasksDueTodayOrOverdue = openTasks.filter(
    (t) => isToday(new Date(t.dueDate)) || isBefore(new Date(t.dueDate), now)
  );

  const summaryCards = [
    {
      label: "Pending Approvals",
      value: summary?.kpis.pendingApprovals ?? 0,
      hint: "Waiting for a decision",
      icon: FileCheck2,
      href: "/action-center?tab=approvals",
      visible: true,
    },
    {
      label: "Issues Requiring Attention",
      value: summary?.kpis.openExceptions ?? 0,
      hint: "Need follow-up",
      icon: AlertCircle,
      href: "/exceptions",
      accent: (summary?.kpis.openExceptions ?? 0) > 0 ? "text-amber-500" : undefined,
      visible: canView("issues"),
    },
    {
      label: "Employees Joining Soon",
      value: joiningSoon.length,
      hint: "Starting within 7 days",
      icon: Users,
      href: "/team",
      visible: canView("employees"),
    },
    {
      label: "Tasks Due Today",
      value: tasksDueTodayOrOverdue.length,
      hint: "Due today or overdue",
      icon: Clock,
      href: "/action-center",
      accent: tasksDueTodayOrOverdue.length > 0 ? "text-red-500" : undefined,
      visible: true,
    },
  ].filter((c) => c.visible);

  const needsAttention = summary?.topExceptions.slice(0, 4) || [];

  return (
    <div className="space-y-6">
      {/* Warm Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {getGreeting()}, {userName}!
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            What would you like to take care of today?
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PermissionGuard action="scan_issues">
            <Button variant="outline" size="sm" onClick={handleCheckIssues} disabled={checking}>
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Checking..." : "Check for Pending Issues"}
            </Button>
          </PermissionGuard>
          <Link href="/copilot">
            <Button size="sm">
              <Sparkles className="h-3.5 w-3.5" />
              Ask AI Assistant
            </Button>
          </Link>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} href={card.href}>
              <Card className="hover:border-emerald-500/50 transition-colors h-full">
                <CardContent className="p-5 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-[var(--muted-foreground)]">
                      {card.label}
                    </div>
                    <div className={`text-3xl font-bold tabular-nums ${card.accent ?? ""}`}>
                      {card.value}
                    </div>
                    <div className="text-xs text-[var(--muted-foreground)]">{card.hint}</div>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-500 shrink-0">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Section D: AI Daily Summary */}
      <Card className="border-emerald-500/30 bg-emerald-500/[0.04]">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-500" />
            Today&apos;s HR Summary
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed">
            {briefing || "Everything looks steady right now. Check below for any tasks or approvals waiting for you."}
          </p>
        </CardContent>
      </Card>

      {/* Section A: Needs Your Attention + Section B: Your Pending Tasks */}
      <div className={`grid grid-cols-1 ${canView("issues") ? "lg:grid-cols-2" : ""} gap-6`}>
        <PermissionGuard section="issues">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Needs Your Attention</CardTitle>
              <CardDescription>Important items that may delay onboarding or team work.</CardDescription>
            </div>
            <Link href="/exceptions" className="text-xs text-emerald-500 hover:underline inline-flex items-center gap-1">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {needsAttention.length === 0 ? (
              <div className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                Great news! Nothing is blocked or delayed right now.
              </div>
            ) : (
              needsAttention.map((exc) => {
                const dept = exc.responsibleDepartmentId?.name || "responsible";
                return (
                  <div
                    key={exc._id}
                    className="p-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold">{exc.title}</div>
                      <Badge className={severityBadgeClass(exc.severity)}>
                        {exc.severity === "Critical" ? "Urgent" : exc.severity}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      <strong>Why:</strong> {exc.rootCause}
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      <strong>Next step:</strong> {exc.recommendedResolution}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSendReminder(exc._id, dept)}
                      >
                        <Bell className="h-3.5 w-3.5" />
                        Send Reminder to {dept}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => setConfirmResolve({ id: exc._id, title: exc.title })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark as Resolved
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
        </PermissionGuard>

        {/* Section B: Your Pending Tasks */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Your Pending Tasks</CardTitle>
              <CardDescription>Tasks waiting to be completed by you or your team.</CardDescription>
            </div>
            <Link href="/action-center" className="text-xs text-emerald-500 hover:underline inline-flex items-center gap-1">
              Open Tasks <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {openTasks.length === 0 ? (
              <div className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                You have no pending tasks.
              </div>
            ) : (
              openTasks.slice(0, 6).map((t) => (
                <div
                  key={t._id}
                  className="p-3.5 rounded-xl border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-medium truncate">{t.title}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">
                      Owner: {t.ownerName} · Due {format(new Date(t.dueDate), "MMM dd")}
                    </div>
                    {t.blockedReason && (
                      <div className="text-xs text-amber-500">{t.blockedReason}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge className={statusBadgeClass(t.status)}>{t.status}</Badge>
                    {t.status !== "Blocked" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyTaskId === t._id}
                        onClick={() => handleCompleteTask(t._id)}
                      >
                        {busyTaskId === t._id ? "Saving..." : "Mark Done"}
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Section C: Recent Activity */}
      <PermissionGuard action="view_audit_logs">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Activity</CardTitle>
          <CardDescription>Latest approvals, task completions, and team updates.</CardDescription>
        </CardHeader>
        <CardContent>
          {activity.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)] py-4">No recent activity yet.</p>
          ) : (
            <div className="space-y-2">
              {activity.slice(0, 6).map((a) => (
                <div
                  key={a._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-3 rounded-lg bg-[var(--muted)]/40 text-xs"
                >
                  <div>
                    <strong className="text-[var(--foreground)]">{a.actorName}</strong>{" "}
                    <span className="text-[var(--muted-foreground)]">
                      {friendlyActionLabel(a.action)}.
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    {formatDistanceToNow(new Date(a.timestamp), { addSuffix: true })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      </PermissionGuard>

      {/* Friendly Confirmation Modal */}
      {confirmResolve && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Mark this issue as resolved?</CardTitle>
              <CardDescription>
                Are you sure you want to mark &ldquo;{confirmResolve.title}&rdquo; as resolved?
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmResolve(null)}>
                Go Back
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  const id = confirmResolve.id;
                  setConfirmResolve(null);
                  await handleResolveIssue(id);
                }}
              >
                Confirm Resolution
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
