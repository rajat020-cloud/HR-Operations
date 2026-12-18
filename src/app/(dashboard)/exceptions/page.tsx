"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Radar,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  XCircle,
  UserPlus,
  ShieldAlert,
  Clock,
  GitBranch,
  Send,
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
import { severityBadgeClass, statusBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";

interface ExceptionItem {
  _id: string;
  exceptionCode: string;
  title: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  riskScore: number;
  riskBreakdown?: {
    businessImpact: number;
    deadlineProximity: number;
    blockedDependenciesCount: number;
    workflowCriticality: number;
    slaBreached: boolean;
  };
  rootCause: string;
  responsibleOwnerName: string;
  detectedAt: string;
  dueDate?: string;
  recommendedResolution: string;
  affectedEmployeeId?: { name: string; roleTitle: string };
  affectedWorkflowId?: { _id: string; title: string; category: string };
  responsibleDepartmentId?: { name: string; headName?: string };
  relatedTaskIds?: Array<{ _id: string; title: string; status: string; ownerName?: string }>;
  blockedTaskIds?: Array<{ _id: string; title: string; status: string; blockedReason?: string }>;
  resolutionHistory?: Array<{
    action: string;
    actorName: string;
    previousStatus?: string;
    newStatus?: string;
    note: string;
    timestamp: string;
  }>;
}

interface AIAnalysisData {
  source: "gemini" | "deterministic-fallback";
  modelName: string;
  rootCause: string;
  explanation: string;
  businessImpact: string;
  riskLevel: string;
  affectedTasks: string[];
  recommendedActions: Array<{
    action: string;
    priority: string;
    requiresApproval: boolean;
  }>;
  preventionSuggestion: string;
}

const CATEGORIES = [
  "All",
  "Onboarding delays",
  "Recruitment bottlenecks",
  "Interview feedback delays",
  "Approval delays",
  "Employee transfer delays",
  "Offboarding gaps",
  "Missing documentation",
  "Training completion delays",
  "IT access provisioning delays",
  "SLA violations",
];

function ExceptionRadarContent() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";
  const initialSelected = searchParams.get("selected") || "";
  const initialSeverity = searchParams.get("severity") || "All";

  const [exceptions, setExceptions] = useState<ExceptionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialSelected);
  const [selectedDetail, setSelectedDetail] = useState<ExceptionItem | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisData | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"overview" | "dependencies" | "ai" | "history">("overview");
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState("Unresolved");
  const [severityFilter, setSeverityFilter] = useState(initialSeverity);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [departmentFilter, setDepartmentFilter] = useState("All");
  const [sortBy, setSortBy] = useState("riskScore");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [departments, setDepartments] = useState<Array<{ _id: string; name: string }>>([]);
  const [confirmAction, setConfirmAction] = useState<{ type: "resolve" | "dismiss" } | null>(null);
  const [search, setSearch] = useState(initialSearch);
  const [reassignName, setReassignName] = useState("");
  const [noteText, setNoteText] = useState("");

  const fetchExceptions = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set("status", statusFilter);
      params.set("severity", severityFilter);
      params.set("category", categoryFilter);
      params.set("departmentId", departmentFilter);
      params.set("sort", sortBy);
      params.set("page", String(page));
      params.set("limit", "10");
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/exceptions?${params.toString()}`);
      const data = await res.json();
      const list: ExceptionItem[] = data.exceptions || [];
      setExceptions(list);
      setTotalPages(data.pagination?.pages || 1);
      if (list.length > 0 && (!selectedId || !list.some((e) => e._id === selectedId))) {
        setSelectedId(list[0]._id);
      } else if (list.length === 0) {
        setSelectedDetail(null);
      }
    } catch {
      toast.error("Failed to fetch exceptions");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, severityFilter, categoryFilter, departmentFilter, sortBy, page, search, selectedId]);

  const fetchDetail = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const res = await fetch(`/api/exceptions/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setSelectedDetail(data.exception);
      setAiAnalysis(data.latestAnalysis || null);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : { departments: [] }))
      .then((d) => {
        if (!cancelled) setDepartments(d.departments || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    params.set("status", statusFilter);
    params.set("severity", severityFilter);
    params.set("category", categoryFilter);
    params.set("departmentId", departmentFilter);
    params.set("sort", sortBy);
    params.set("page", String(page));
    params.set("limit", "10");
    if (search.trim()) params.set("search", search.trim());

    fetch(`/api/exceptions?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: ExceptionItem[] = data.exceptions || [];
        setExceptions(list);
        setTotalPages(data.pagination?.pages || 1);
        if (list.length > 0 && (!selectedId || !list.some((e) => e._id === selectedId))) {
          setSelectedId(list[0]._id);
        } else if (list.length === 0) {
          setSelectedDetail(null);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to fetch exceptions");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, severityFilter, categoryFilter, departmentFilter, sortBy, page, search, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    fetch(`/api/exceptions/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setSelectedDetail(data.exception);
        setAiAnalysis(data.latestAnalysis || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useRealtimeRefresh(() => {
    fetchExceptions();
    if (selectedId) fetchDetail(selectedId);
  });

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/exceptions/scan", { method: "POST" });
      const data = await res.json();
      toast.success(`Scan finished: ${data.createdCount} new, ${data.updatedCount} updated.`);
      await fetchExceptions();
      if (selectedId) await fetchDetail(selectedId);
    } catch {
      toast.error("Scan failed");
    } finally {
      setScanning(false);
    }
  };

  const handleAnalyseAI = async () => {
    if (!selectedDetail) return;
    setAnalysing(true);
    setInspectorTab("ai");
    try {
      const res = await fetch(`/api/exceptions/${selectedDetail._id}/analyse`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Analysis failed");
        return;
      }
      setAiAnalysis(data.analysis);
      toast.success(
        data.analysis.source === "gemini"
          ? "Gemini AI root-cause analysis complete"
          : "Deterministic root-cause analysis complete"
      );
    } catch {
      toast.error("AI analysis failed");
    } finally {
      setAnalysing(false);
    }
  };

  const handleStatusUpdate = async (newStatus: string, actionLabel: string) => {
    if (!selectedDetail) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/exceptions/${selectedDetail._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          action: actionLabel,
          note: noteText.trim() || `${actionLabel} by operator`,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Update failed");
        return;
      }
      setNoteText("");
      toast.success(`Exception marked as ${newStatus}`);
      await fetchDetail(selectedDetail._id);
      await fetchExceptions();
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolve = async (dismiss = false) => {
    if (!selectedDetail) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/exceptions/${selectedDetail._id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dismiss,
          resolutionNotes: noteText.trim() || (dismiss ? "Dismissed as false positive" : "Resolved via Exception Radar"),
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Resolution failed");
        return;
      }
      setNoteText("");
      toast.success(dismiss ? "Exception dismissed" : "Exception resolved");
      await fetchExceptions();
      await fetchDetail(selectedDetail._id);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    if (!reassignName.trim()) {
      toast.error("Please enter or choose a person's name before clicking Assign.");
      return;
    }
    setActionBusy(true);
    try {
      const res = await fetch(`/api/exceptions/${selectedDetail._id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerName: reassignName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "We couldn't reassign this issue right now. Please try again.");
        return;
      }
      toast.success(`Issue assigned to ${reassignName.trim()}.`);
      setReassignName("");
      await Promise.all([fetchDetail(selectedDetail._id), fetchExceptions()]);
    } catch {
      toast.error("We couldn't reassign this issue right now. Please try again.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestApproval = async () => {
    if (!selectedDetail) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exceptionId: selectedDetail._id,
          workflowId: selectedDetail.affectedWorkflowId?._id,
          actionType: "Escalate",
          approverRole: "HR Manager",
          title: `Escalation Approval: ${selectedDetail.exceptionCode}`,
          description: selectedDetail.recommendedResolution,
        }),
      });
      if (!res.ok) {
        toast.error("Failed to request approval");
        return;
      }
      toast.success("Approval request sent to Action Center");
      await fetchDetail(selectedDetail._id);
      await fetchExceptions();
    } finally {
      setActionBusy(false);
    }
  };

  const severityCounts = {
    All: exceptions.length,
    Critical: exceptions.filter((e) => e.severity === "Critical").length,
    High: exceptions.filter((e) => e.severity === "High").length,
    Medium: exceptions.filter((e) => e.severity === "Medium").length,
    Low: exceptions.filter((e) => e.severity === "Low").length,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Radar className="h-5 w-5 text-emerald-500" />
            Issues to Resolve
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            See what is delayed, understand why it happened, and send reminders or resolve issues in one click.
          </p>
        </div>
        <Button size="sm" onClick={handleScan} disabled={scanning}>
          <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
          {scanning ? "Checking..." : "Check for Pending Issues"}
        </Button>
      </div>

      {/* Severity Pill Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(["All", "Critical", "High", "Medium", "Low"] as const).map((sev) => (
          <Button
            key={sev}
            size="sm"
            variant={severityFilter === sev ? "primary" : "outline"}
            onClick={() => setSeverityFilter(sev)}
          >
            {sev} ({severityCounts[sev]})
          </Button>
        ))}
      </div>

      {/* Search & Secondary Filters */}
      <Card>
        <CardContent className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Input
            aria-label="Search exceptions"
            placeholder="Search title, code, root cause..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="Unresolved">Unresolved Only</option>
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Investigating">Investigating</option>
            <option value="Action Required">Action Required</option>
            <option value="Awaiting Approval">Awaiting Approval</option>
            <option value="Resolved">Resolved</option>
            <option value="Dismissed">Dismissed</option>
          </Select>
          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "All" ? "All Categories" : c}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(e) => {
              setPage(1);
              setDepartmentFilter(e.target.value);
            }}
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort exceptions"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="riskScore">Sort: Risk Score</option>
            <option value="dueDate">Sort: Deadline</option>
            <option value="detectedAt">Sort: Most Recent</option>
          </Select>
        </CardContent>
      </Card>

      {/* Split Master-Detail View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-2.5">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)
          ) : exceptions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                No exceptions match the selected filters.
              </CardContent>
            </Card>
          ) : (
            exceptions.map((exc) => {
              const active = exc._id === selectedId;
              return (
                <button
                  key={exc._id}
                  onClick={() => setSelectedId(exc._id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? "border-emerald-500 bg-emerald-500/[0.06]"
                      : "border-[var(--border)] bg-[var(--card)] hover:border-emerald-500/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {exc.exceptionCode} · {exc.category}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge className={severityBadgeClass(exc.severity)}>{exc.severity}</Badge>
                      <span
                        className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                          exc.riskScore >= 80
                            ? "bg-red-500/15 text-red-500"
                            : exc.riskScore >= 60
                              ? "bg-amber-500/15 text-amber-500"
                              : "bg-emerald-500/15 text-emerald-500"
                        }`}
                      >
                        {exc.riskScore}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-medium leading-snug">{exc.title}</div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                    <span>Owner: {exc.responsibleOwnerName}</span>
                    <Badge className={statusBadgeClass(exc.status)}>{exc.status}</Badge>
                  </div>
                </button>
              );
            })
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-[var(--muted-foreground)]">
                Page {page} of {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </div>

        {/* Right Detail Inspector */}
        <div className="lg:col-span-7">
          {!selectedDetail ? (
            <Card>
              <CardContent className="py-16 text-center text-sm text-[var(--muted-foreground)]">
                Select an exception from the radar to inspect root cause, blocked tasks, and AI recommendations.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="border-b border-[var(--border)] pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[var(--muted-foreground)]">
                        {selectedDetail.exceptionCode}
                      </span>
                      <Badge className={severityBadgeClass(selectedDetail.severity)}>
                        {selectedDetail.severity}
                      </Badge>
                      <Badge className={statusBadgeClass(selectedDetail.status)}>
                        {selectedDetail.status}
                      </Badge>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--muted)]">
                        Risk Score: <strong>{selectedDetail.riskScore}</strong>
                      </span>
                    </div>
                    <CardTitle className="text-base">{selectedDetail.title}</CardTitle>
                    <CardDescription>{selectedDetail.description}</CardDescription>
                  </div>
                  <Button
                    size="sm"
                    disabled={actionBusy}
                    onClick={() => setConfirmAction({ type: "resolve" })}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark as Resolved
                  </Button>
                </div>

                {/* 4 Inspector Tabs */}
                <div className="flex flex-wrap gap-1 pt-3">
                  {(
                    [
                      { id: "overview", label: "Overview" },
                      { id: "dependencies", label: `Waiting Tasks (${selectedDetail.blockedTaskIds?.length ?? 0})` },
                      { id: "ai", label: "Why Is This Happening?" },
                      { id: "history", label: `Activity History (${selectedDetail.resolutionHistory?.length ?? 0})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setInspectorTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        inspectorTab === tab.id
                          ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                          : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="p-5 space-y-5">
                {inspectorTab === "overview" && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-2.5 rounded-lg bg-[var(--muted)]/50">
                        <div className="text-[var(--muted-foreground)]">Affected Employee</div>
                        <div className="font-medium mt-0.5">
                          {selectedDetail.affectedEmployeeId?.name ?? "Organization"}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--muted)]/50">
                        <div className="text-[var(--muted-foreground)]">Department</div>
                        <div className="font-medium mt-0.5">
                          {selectedDetail.responsibleDepartmentId?.name ?? "HR Ops"}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--muted)]/50">
                        <div className="text-[var(--muted-foreground)]">Owner</div>
                        <div className="font-medium mt-0.5">{selectedDetail.responsibleOwnerName}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[var(--muted)]/50">
                        <div className="text-[var(--muted-foreground)]">Deadline</div>
                        <div className="font-medium mt-0.5">
                          {selectedDetail.dueDate
                            ? format(new Date(selectedDetail.dueDate), "MMM dd, yyyy")
                            : "—"}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] text-xs space-y-2.5">
                      <div>
                        <div className="font-semibold text-emerald-500">What happened?</div>
                        <div className="mt-0.5">{selectedDetail.title}</div>
                      </div>
                      <div>
                        <div className="font-semibold text-emerald-500">Why did it happen?</div>
                        <div className="mt-0.5">{selectedDetail.rootCause}</div>
                      </div>
                      <div>
                        <div className="font-semibold text-emerald-500">Who needs to take action?</div>
                        <div className="mt-0.5">
                          {selectedDetail.responsibleDepartmentId?.name ?? "HR"} ({selectedDetail.responsibleOwnerName})
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-emerald-500">What should I do?</div>
                        <div className="mt-0.5">{selectedDetail.recommendedResolution}</div>
                      </div>
                      {selectedDetail.blockedTaskIds && selectedDetail.blockedTaskIds.length > 0 && (
                        <div>
                          <div className="font-semibold text-emerald-500">What happens next?</div>
                          <div className="mt-0.5 text-[var(--muted-foreground)]">
                            Once this is resolved, {selectedDetail.blockedTaskIds.map((t) => t.title).join(" and ")} can proceed automatically.
                          </div>
                        </div>
                      )}
                    </div>

                    {selectedDetail.riskBreakdown && (
                      <details className="p-3.5 rounded-xl border border-[var(--border)] text-xs">
                        <summary className="cursor-pointer font-medium flex items-center gap-1.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                          <ShieldAlert className="h-3.5 w-3.5 text-emerald-500" />
                          Technical Details (Priority Score Breakdown)
                        </summary>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] text-[var(--muted-foreground)] pt-3">
                          <div>Impact: <strong className="text-[var(--foreground)]">{selectedDetail.riskBreakdown.businessImpact}</strong></div>
                          <div>Deadline: <strong className="text-[var(--foreground)]">{selectedDetail.riskBreakdown.deadlineProximity}</strong></div>
                          <div>Blocked: <strong className="text-[var(--foreground)]">{selectedDetail.riskBreakdown.blockedDependenciesCount}</strong></div>
                          <div>Priority: <strong className="text-[var(--foreground)]">{selectedDetail.riskBreakdown.workflowCriticality}</strong></div>
                          <div>SLA Breach: <strong className="text-[var(--foreground)]">{selectedDetail.riskBreakdown.slaBreached ? "Yes" : "No"}</strong></div>
                        </div>
                      </details>
                    )}
                  </>
                )}

                {inspectorTab === "dependencies" && (
                  <div className="space-y-3">
                    <div className="text-xs font-medium flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5 text-red-500" />
                      Downstream Blocked Tasks ({selectedDetail.blockedTaskIds?.length ?? 0})
                    </div>
                    {selectedDetail.blockedTaskIds && selectedDetail.blockedTaskIds.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {selectedDetail.blockedTaskIds.map((bt) => (
                          <div
                            key={bt._id}
                            className="p-3 rounded-xl border border-red-500/25 bg-red-500/5 text-xs"
                          >
                            <div className="font-medium">{bt.title}</div>
                            <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                              {bt.blockedReason || "Blocked by prerequisite"}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--muted-foreground)]">
                        No downstream tasks are blocked by this exception.
                      </p>
                    )}
                  </div>
                )}

                {inspectorTab === "ai" && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-emerald-500" />
                        <span className="text-xs font-semibold">AI Root Cause Analysis</span>
                        {aiAnalysis && (
                          <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                            {aiAnalysis.source === "gemini" ? "Gemini AI" : "Rule-Generated Fallback"}
                          </Badge>
                        )}
                      </div>
                      <Button size="sm" variant="outline" onClick={handleAnalyseAI} disabled={analysing}>
                        <Sparkles className="h-3.5 w-3.5" />
                        {analysing ? "Analysing..." : aiAnalysis ? "Re-Analyse" : "Run AI Analysis"}
                      </Button>
                    </div>

                    {aiAnalysis ? (
                      <div className="space-y-2.5 text-xs">
                        <div><span className="font-semibold">Root Cause: </span>{aiAnalysis.rootCause}</div>
                        <div><span className="font-semibold">Explanation: </span>{aiAnalysis.explanation}</div>
                        <div><span className="font-semibold">Business Impact: </span>{aiAnalysis.businessImpact}</div>
                        <div>
                          <span className="font-semibold">Recommended Actions:</span>
                          <ul className="mt-1.5 space-y-1.5">
                            {aiAnalysis.recommendedActions.map((act, idx) => (
                              <li key={idx} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--card)] border border-[var(--border)]">
                                <span>{act.action}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Badge className={severityBadgeClass(act.priority)}>{act.priority}</Badge>
                                  {act.requiresApproval && (
                                    <Badge className="bg-zinc-500/10 text-zinc-400 border-zinc-500/20">
                                      Approval Req
                                    </Badge>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          <strong>Prevention:</strong> {aiAnalysis.preventionSuggestion}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--muted-foreground)]">
                        Click &ldquo;Run AI Analysis&rdquo; to generate structured root-cause reasoning and mitigation steps.
                      </p>
                    )}
                  </div>
                )}

                {inspectorTab === "history" && (
                  <div className="space-y-2">
                    {selectedDetail.resolutionHistory && selectedDetail.resolutionHistory.length > 0 ? (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {[...selectedDetail.resolutionHistory].reverse().map((h, idx) => (
                          <div key={idx} className="text-xs p-2.5 rounded-lg bg-[var(--muted)]/50 flex justify-between gap-2">
                            <div>
                              <span className="font-semibold">{h.action}</span> by {h.actorName}
                              {h.note ? ` — ${h.note}` : ""}
                            </div>
                            <span className="text-[11px] text-[var(--muted-foreground)] shrink-0">
                              {format(new Date(h.timestamp), "MMM dd, HH:mm")}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--muted-foreground)]">No resolution history yet.</p>
                    )}
                  </div>
                )}

                {/* Operator Actions Footer */}
                <div className="space-y-3 pt-3 border-t border-[var(--border)]">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      placeholder="Add internal resolution note..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                    />
                    <form onSubmit={handleAssign} className="flex gap-2 shrink-0">
                      <Input
                        list="owner-suggestions"
                        aria-label="Assign to person"
                        placeholder="Enter or pick owner..."
                        value={reassignName}
                        onChange={(e) => setReassignName(e.target.value)}
                        className="w-44"
                      />
                      <datalist id="owner-suggestions">
                        {departments
                          .map((d) => (d as { _id: string; name: string; headName?: string }).headName)
                          .filter(Boolean)
                          .map((head) => (
                            <option key={head} value={head} />
                          ))}
                      </datalist>
                      <Button type="submit" variant="outline" size="sm" disabled={actionBusy}>
                        <UserPlus className="h-3.5 w-3.5" />
                        {actionBusy ? "Assigning..." : "Assign"}
                      </Button>
                    </form>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionBusy}
                      onClick={() => handleStatusUpdate("Investigating", "Sent Reminder")}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Send Reminder
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionBusy}
                      onClick={handleRequestApproval}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Request Approval
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleAnalyseAI}
                      disabled={analysing}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Analyse AI
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={actionBusy}
                      onClick={() => setConfirmAction({ type: "dismiss" })}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmAction && selectedDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card className="w-full max-w-md border-[var(--border)]">
            <CardHeader>
              <CardTitle id="confirm-dialog-title">
                {confirmAction.type === "dismiss"
                  ? "Dismiss False Positive?"
                  : "Resolve Exception?"}
              </CardTitle>
              <CardDescription>
                {confirmAction.type === "dismiss"
                  ? `This will mark ${selectedDetail.exceptionCode} as Dismissed and record it in the audit trail.`
                  : `This will mark ${selectedDetail.exceptionCode} as Resolved.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </Button>
              <Button
                variant={confirmAction.type === "dismiss" ? "danger" : "primary"}
                size="sm"
                disabled={actionBusy}
                onClick={async () => {
                  const isDismiss = confirmAction.type === "dismiss";
                  setConfirmAction(null);
                  await handleResolve(isDismiss);
                }}
              >
                Confirm
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function ExceptionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ExceptionRadarContent />
    </Suspense>
  );
}
