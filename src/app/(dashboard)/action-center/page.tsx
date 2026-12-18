"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckSquare,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  History,
  ArrowUpRight,
  Plus,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Button,
  Badge,
  Input,
  Select,
  Skeleton,
} from "@/components/ui";
import { statusBadgeClass, severityBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";
import { PermissionGuard, usePermissions } from "@/components/shared/PermissionGuard";

interface ApprovalItem {
  _id: string;
  title: string;
  description: string;
  actionType: string;
  approverRole: string;
  requestedByName: string;
  status: string;
  decisionNote?: string;
  createdAt: string;
}

interface ExceptionItem {
  _id: string;
  exceptionCode: string;
  title: string;
  severity: string;
  status: string;
  riskScore: number;
  responsibleOwnerName: string;
  recommendedResolution: string;
  dueDate?: string;
}

interface AuditItem {
  _id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
}

function ActionCenterContent() {
  const { can, canView } = usePermissions();
  const canViewIssues = canView("issues");
  const canViewAudit = can("view_audit_logs");
  const searchParams = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "approvals" || !canViewIssues ? "approvals" : "queue";

  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [exceptions, setExceptions] = useState<ExceptionItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [tabOverride, setTabOverride] = useState<"queue" | "approvals" | "audit" | null>(null);
  const activeTab = tabOverride ?? initialTab;
  const setActiveTab = setTabOverride;
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Confirm Approve / Reject Modal
  const [confirmApprove, setConfirmApprove] = useState<ApprovalItem | null>(null);
  const [rejectModal, setRejectModal] = useState<ApprovalItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // New Request Form
  const [showNewReq, setShowNewReq] = useState(false);
  const [reqTitle, setReqTitle] = useState("");
  const [reqType, setReqType] = useState("Access Provisioning");
  const [reqDesc, setReqDesc] = useState("");
  const [submittingReq, setSubmittingReq] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [appRes, excRes, audRes] = await Promise.all([
        fetch("/api/approvals"),
        canViewIssues ? fetch("/api/exceptions?status=Unresolved&limit=15") : Promise.resolve(null),
        canViewAudit ? fetch("/api/audit-logs") : Promise.resolve(null),
      ]);
      if (appRes.ok) {
        const d = await appRes.json();
        setApprovals(d.approvals || []);
      }
      if (excRes && excRes.ok) {
        const d = await excRes.json();
        setExceptions(d.exceptions || []);
      }
      if (audRes && audRes.ok) {
        const d = await audRes.json();
        setAuditLogs(d.logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, [canViewIssues, canViewAudit]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/approvals").then((r) => (r.ok ? r.json() : null)),
      canViewIssues
        ? fetch("/api/exceptions?status=Unresolved&limit=15").then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      canViewAudit
        ? fetch("/api/audit-logs").then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ])
      .then(([appD, excD, audD]) => {
        if (cancelled) return;
        if (appD) setApprovals(appD.approvals || []);
        if (excD) setExceptions(excD.exceptions || []);
        if (audD) setAuditLogs(audD.logs || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewIssues, canViewAudit]);

  useRealtimeRefresh(() => {
    loadData();
  });

  const handleDecision = async (id: string, approve: boolean, note?: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/approvals/${id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: note?.trim() || (approve ? "Approved" : "Rejected"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "We couldn't complete this action right now. Please try again.");
        return;
      }
      toast.success(
        approve
          ? "Request approved successfully. The relevant teams have been notified."
          : "Request rejected. The requester has been notified."
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    setSubmittingReq(true);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: reqTitle.trim(),
          actionType: reqType,
          description: reqDesc.trim() || "Submitted from Employee Requests.",
          approverRole: "HR Manager",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "We couldn't submit your request right now.");
        return;
      }
      toast.success("Request submitted! Your manager and HR have been notified.");
      setShowNewReq(false);
      setReqTitle("");
      setReqDesc("");
      setActiveTab("approvals");
      await loadData();
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleQuickResolve = async (excId: string) => {
    setBusyId(excId);
    try {
      const res = await fetch(`/api/exceptions/${excId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolutionNotes: "Marked as resolved" }),
      });
      if (!res.ok) {
        toast.error("We couldn't mark this issue as resolved right now.");
        return;
      }
      toast.success("Issue marked as resolved.");
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const pendingApprovals = approvals.filter((a) => a.status === "Pending");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-emerald-500" />
            {activeTab === "approvals" ? "Employee Requests & Approvals" : "Tasks & Approvals"}
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Review employee requests, approve or reject items, and complete pending HR tasks.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowNewReq((v) => !v)}>
          <Plus className="h-4 w-4" />
          Submit New Request
        </Button>
      </div>

      {/* Submit New Request Form */}
      {showNewReq && (
        <Card className="border-emerald-500/40">
          <CardHeader>
            <CardTitle className="text-base">Submit a New Request</CardTitle>
            <CardDescription>
              Ask HR or your manager to approve access, equipment, or a workflow change.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateRequest} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="text-xs font-medium">What do you need? *</label>
                <Input
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="e.g. Laptop setup for new joiner"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Request Type</label>
                <Select value={reqType} onChange={(e) => setReqType(e.target.value)}>
                  <option value="Access Provisioning">IT & Access Setup</option>
                  <option value="Workflow Override">Onboarding / Transfer Change</option>
                  <option value="Escalate">Urgent Escalation</option>
                  <option value="SLA Override">Deadline Extension</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium">Reason (Optional)</label>
                <Input
                  value={reqDesc}
                  onChange={(e) => setReqDesc(e.target.value)}
                  placeholder="e.g. Joining on Monday"
                />
              </div>
              <div className="sm:col-span-3 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowNewReq(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submittingReq}>
                  {submittingReq ? "Submitting..." : "Send Request"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Top Pill Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={activeTab === "approvals" ? "primary" : "outline"}
          onClick={() => setActiveTab("approvals")}
        >
          Approvals ({pendingApprovals.length} pending)
        </Button>
        <PermissionGuard section="issues">
          <Button
            size="sm"
            variant={activeTab === "queue" ? "primary" : "outline"}
            onClick={() => setActiveTab("queue")}
          >
            Tasks to Follow Up ({exceptions.length})
          </Button>
        </PermissionGuard>
        <PermissionGuard action="view_audit_logs">
          <Button
            size="sm"
            variant={activeTab === "audit" ? "primary" : "outline"}
            onClick={() => setActiveTab("audit")}
          >
            Activity History ({auditLogs.length})
          </Button>
        </PermissionGuard>
      </div>

      {activeTab === "approvals" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Employee Requests & Approvals
            </CardTitle>
            <CardDescription>
              Review each request below and choose Approve or Reject.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {approvals.length === 0 ? (
              <p className="text-sm text-[var(--muted-foreground)] py-6 text-center">
                No requests are waiting right now.
              </p>
            ) : (
              approvals.map((app) => (
                <div
                  key={app._id}
                  className="p-4 rounded-xl border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={statusBadgeClass(app.status)}>{app.status}</Badge>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        {app.actionType} · Requested by <strong>{app.requestedByName}</strong>
                      </span>
                    </div>
                    <div className="text-sm font-semibold">{app.title}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">{app.description}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      Submitted {format(new Date(app.createdAt), "MMM dd, yyyy")}
                      {app.decisionNote ? ` · Note: ${app.decisionNote}` : ""}
                    </div>
                  </div>
                  {app.status === "Pending" && (
                    <PermissionGuard action="approve_requests">
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          disabled={busyId === app._id}
                          onClick={() => setConfirmApprove(app)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === app._id}
                          onClick={() => {
                            setRejectReason("");
                            setRejectModal(app);
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    </PermissionGuard>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "queue" && (
        <Card>
          <CardHeader>
            <CardTitle>Tasks & Issues to Follow Up</CardTitle>
            <CardDescription>
              Items that need your attention or follow-up with another team.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {exceptions.length === 0 ? (
              <p className="text-sm text-[var(--muted-foreground)] py-6 text-center">
                Nothing needs follow-up right now.
              </p>
            ) : (
              exceptions.map((exc) => (
                <div
                  key={exc._id}
                  className="p-4 rounded-xl border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={severityBadgeClass(exc.severity)}>
                        {exc.severity === "Critical" ? "Urgent" : exc.severity}
                      </Badge>
                      <span className="text-xs text-[var(--muted-foreground)]">
                        Owner: {exc.responsibleOwnerName}
                        {exc.dueDate ? ` · Due ${format(new Date(exc.dueDate), "MMM dd")}` : ""}
                      </span>
                    </div>
                    <div className="text-sm font-medium">{exc.title}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">
                      Next step: {exc.recommendedResolution}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link href={`/exceptions?selected=${exc._id}`}>
                      <Button size="sm" variant="outline">
                        View Details <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="sm"
                      disabled={busyId === exc._id}
                      onClick={() => handleQuickResolve(exc._id)}
                    >
                      Mark as Resolved
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "audit" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-emerald-500" />
              Activity History
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-[var(--muted-foreground)] py-4">No activity recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log._id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-3 rounded-lg bg-[var(--muted)]/40"
                  >
                    <div>
                      <strong>{log.actorName}</strong> ({log.actorRole}) performed{" "}
                      <span className="text-emerald-500 font-medium">{log.action.toLowerCase().replace(/_/g, " ")}</span>
                    </div>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {format(new Date(log.timestamp), "MMM dd, HH:mm")}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Approve Confirmation Modal */}
      {confirmApprove && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Confirm Approval</CardTitle>
              <CardDescription>
                Are you sure you want to approve &ldquo;{confirmApprove.title}&rdquo; requested by {confirmApprove.requestedByName}?
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmApprove(null)}>
                Go Back
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  const id = confirmApprove._id;
                  setConfirmApprove(null);
                  await handleDecision(id, true);
                }}
              >
                Confirm Approval
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Reject Request</CardTitle>
              <CardDescription>
                Please provide a short reason so {rejectModal.requestedByName} knows what to update.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Please attach manager confirmation first"
                required
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setRejectModal(null)}>
                  Go Back
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={!rejectReason.trim()}
                  onClick={async () => {
                    const id = rejectModal._id;
                    const reason = rejectReason.trim();
                    setRejectModal(null);
                    await handleDecision(id, false, reason);
                  }}
                >
                  Confirm Rejection
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function ActionCenterPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ActionCenterContent />
    </Suspense>
  );
}
