"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  MarkerType,
  Position,
  ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Network,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Maximize2,
  ArrowDown,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Button,
  Badge,
  Select,
  Skeleton,
} from "@/components/ui";
import { statusBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";

interface WorkflowSummary {
  _id: string;
  title: string;
  category: string;
  status: string;
  progress: number;
}

interface TaskItem {
  _id: string;
  title: string;
  status: string;
  ownerName: string;
  dueDate: string;
  orderIndex: number;
  blockedReason?: string;
  departmentId?: { name: string };
}

interface DepItem {
  _id: string;
  sourceTaskId: string;
  targetTaskId: string;
  dependencyType: string;
}

interface BlockerImpact {
  blockerTaskId: string;
  blockerTitle: string;
  downstreamCount: number;
  downstreamTaskIds: string[];
  summary: string;
}

function DependencyMapContent() {
  const searchParams = useSearchParams();
  const initialWf = searchParams.get("workflowId") || "";

  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [selectedWfId, setSelectedWfId] = useState(initialWf);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [deps, setDeps] = useState<DepItem[]>([]);
  const [blockers, setBlockers] = useState<BlockerImpact[]>([]);
  const [loading, setLoading] = useState(true);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance | null>(null);

  const [sourceTaskId, setSourceTaskId] = useState("");
  const [targetTaskId, setTargetTaskId] = useState("");
  const [busy, setBusy] = useState(false);

  const loadWorkflows = useCallback(async () => {
    const res = await fetch("/api/workflows");
    const data = await res.json();
    const list: WorkflowSummary[] = data.workflows || [];
    setWorkflows(list);
    if (list.length > 0 && !selectedWfId) {
      const rahul = list.find((w) => w.title.toLowerCase().includes("rahul"));
      setSelectedWfId(rahul?._id || list[0]._id);
    }
  }, [selectedWfId]);

  const loadGraph = useCallback(async (wfId: string) => {
    if (!wfId) return;
    try {
      const res = await fetch(`/api/workflows/${wfId}/dependencies`);
      const data = await res.json();
      setTasks(data.tasks || []);
      setDeps(data.dependencies || []);
      setBlockers(data.originalBlockers || []);
      if (data.tasks?.length >= 2) {
        setSourceTaskId(data.tasks[0]._id);
        setTargetTaskId(data.tasks[1]._id);
      }
    } catch {
      toast.error("Failed to load dependency graph");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/workflows")
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list: WorkflowSummary[] = data.workflows || [];
        setWorkflows(list);
        if (list.length > 0 && !selectedWfId) {
          const rahul = list.find((w) => w.title.toLowerCase().includes("rahul"));
          setSelectedWfId(rahul?._id || list[0]._id);
        } else if (list.length === 0) {
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWfId]);

  useRealtimeRefresh(() => {
    if (selectedWfId) loadGraph(selectedWfId);
    loadWorkflows();
  });

  useEffect(() => {
    if (!selectedWfId) return;
    let cancelled = false;
    fetch(`/api/workflows/${selectedWfId}/dependencies`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setTasks(data.tasks || []);
        setDeps(data.dependencies || []);
        setBlockers(data.originalBlockers || []);
        if (data.tasks?.length >= 2) {
          setSourceTaskId(data.tasks[0]._id);
          setTargetTaskId(data.tasks[1]._id);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load dependency graph");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWfId]);

  useRealtimeRefresh(() => {
    if (selectedWfId) loadGraph(selectedWfId);
    loadWorkflows();
  });

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWfId || !sourceTaskId || !targetTaskId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/dependencies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: selectedWfId,
          sourceTaskId,
          targetTaskId,
          dependencyType: "blocking",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not add dependency");
        return;
      }
      toast.success("Dependency added and workflow recalculated");
      await loadGraph(selectedWfId);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveDep = async (depId: string) => {
    setBusy(true);
    try {
      await fetch(`/api/dependencies/${depId}`, { method: "DELETE" });
      toast.success("Dependency removed");
      await loadGraph(selectedWfId);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/complete`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Cannot complete task");
        return;
      }
      toast.success("Task completed — downstream dependencies updated!");
      await loadGraph(selectedWfId);
      await loadWorkflows();
    } finally {
      setBusy(false);
    }
  };

  // Compute layered DAG layout for React Flow
  const blockerIds = new Set(blockers.map((b) => b.blockerTaskId));
  const depthMap = new Map<string, number>();
  for (const t of tasks) depthMap.set(t._id, 0);
  for (let pass = 0; pass < tasks.length; pass++) {
    for (const d of deps) {
      const sDepth = depthMap.get(d.sourceTaskId) ?? 0;
      const tDepth = depthMap.get(d.targetTaskId) ?? 0;
      if (tDepth <= sDepth) {
        depthMap.set(d.targetTaskId, sDepth + 1);
      }
    }
  }

  const colBuckets = new Map<number, TaskItem[]>();
  for (const t of tasks) {
    const col = depthMap.get(t._id) ?? 0;
    if (!colBuckets.has(col)) colBuckets.set(col, []);
    colBuckets.get(col)!.push(t);
  }

  const nodes: Node[] = [];
  for (const [col, colTasks] of colBuckets.entries()) {
    colTasks.forEach((t, rowIdx) => {
      const isRootBlocker = blockerIds.has(t._id);
      const borderColor =
        t.status === "Completed"
          ? "#10b981"
          : isRootBlocker || t.status === "Overdue"
            ? "#ef4444"
            : t.status === "Blocked"
              ? "#f59e0b"
              : "#64748b";

      nodes.push({
        id: t._id,
        position: { x: col * 290 + 30, y: rowIdx * 130 + 30 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        style: {
          width: 235,
          borderRadius: 12,
          border: `2px solid ${borderColor}`,
          background: "var(--card)",
          color: "var(--foreground)",
          padding: 12,
          fontSize: 12,
        },
        data: {
          label: (
            <div className="space-y-1 text-left">
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold truncate">{t.title}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                    t.status === "Completed"
                      ? "bg-emerald-500/15 text-emerald-500"
                      : t.status === "Overdue" || isRootBlocker
                        ? "bg-red-500/15 text-red-500"
                        : t.status === "Blocked"
                          ? "bg-amber-500/15 text-amber-500"
                          : "bg-zinc-500/15 text-zinc-400"
                  }`}
                >
                  {isRootBlocker ? "ROOT BLOCKER" : t.status}
                </span>
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                {t.departmentId?.name ?? "HR"} · {t.ownerName}
              </div>
            </div>
          ),
        },
      });
    });
  }

  const edges: Edge[] = deps.map((d) => {
    const srcTask = tasks.find((t) => t._id === d.sourceTaskId);
    const isBlockedEdge = srcTask && srcTask.status !== "Completed";
    return {
      id: d._id,
      source: d.sourceTaskId,
      target: d.targetTaskId,
      animated: Boolean(isBlockedEdge),
      style: { stroke: isBlockedEdge ? "#ef4444" : "#10b981", strokeWidth: 2 },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isBlockedEdge ? "#ef4444" : "#10b981",
      },
    };
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Network className="h-5 w-5 text-emerald-500" />
            Dependency Intelligence Engine
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Directed dependency graph identifying original root blockers, downstream cascade impact, and cycle prevention.
          </p>
        </div>
        <div className="w-full sm:w-80">
          <Select
            aria-label="Select workflow"
            value={selectedWfId}
            onChange={(e) => {
              setLoading(true);
              setSelectedWfId(e.target.value);
            }}
          >
            {workflows.map((w) => (
              <option key={w._id} value={w._id}>
                {w.title} ({w.progress}%)
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Original Blocker Intelligence Banner */}
      {blockers.length > 0 && (
        <div className="space-y-2">
          {blockers.map((b) => (
            <div
              key={b.blockerTaskId}
              className="p-4 rounded-xl border border-red-500/30 bg-red-500/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-red-500">
                    Root Cause Detected
                  </div>
                  <div className="text-sm font-medium mt-0.5">{b.summary}</div>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => handleCompleteTask(b.blockerTaskId)}
                disabled={busy}
                className="shrink-0"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Resolve & Complete Blocker
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Desktop React Flow Canvas + Mobile Vertical Dependency Flow */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Interactive Workflow Dependency Graph</CardTitle>
            <CardDescription>
              Red edges indicate active blocking dependencies; emerald edges indicate cleared prerequisites.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="hidden md:inline-flex"
            onClick={() => rfInstance?.fitView({ padding: 0.2, duration: 300 })}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit View
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-[420px]" />
          ) : (
            <>
              {/* Desktop / Tablet Graph */}
              <div className="hidden md:block h-[420px] w-full rounded-lg border border-[var(--border)] overflow-hidden bg-[var(--muted)]/20">
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  onInit={setRfInstance}
                  fitView
                >
                  <Background gap={16} size={1} />
                  <Controls />
                  <MiniMap zoomable pannable />
                </ReactFlow>
              </div>

              {/* Mobile Vertically Connected Dependency View */}
              <div className="md:hidden space-y-2">
                {tasks.map((t, idx) => {
                  const isRootBlocker = blockerIds.has(t._id);
                  const incomingDeps = deps
                    .filter((d) => d.targetTaskId === t._id)
                    .map((d) => tasks.find((x) => x._id === d.sourceTaskId)?.title)
                    .filter(Boolean);
                  return (
                    <div key={t._id} className="space-y-1.5">
                      {idx > 0 && (
                        <div className="flex justify-center">
                          <ArrowDown className="h-4 w-4 text-[var(--muted-foreground)]" />
                        </div>
                      )}
                      <div
                        className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                          isRootBlocker
                            ? "border-red-500 bg-red-500/8"
                            : t.status === "Completed"
                              ? "border-emerald-500/40 bg-emerald-500/5"
                              : "border-[var(--border)] bg-[var(--muted)]/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{t.title}</span>
                          <Badge className={statusBadgeClass(t.status)}>
                            {isRootBlocker ? "ROOT BLOCKER" : t.status}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {t.departmentId?.name ?? "HR"} · {t.ownerName}
                        </div>
                        {incomingDeps.length > 0 && (
                          <div className="text-[11px] text-amber-500">
                            Depends on: {incomingDeps.join(", ")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Manage Dependencies & Task Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Add Task Dependency (Cycle-Safe)</CardTitle>
            <CardDescription>
              Circular dependencies are automatically detected and prevented.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddDependency} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <div>
                <label className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  Prerequisite (Source)
                </label>
                <Select value={sourceTaskId} onChange={(e) => setSourceTaskId(e.target.value)}>
                  {tasks.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--muted-foreground)]">
                  Dependent (Target)
                </label>
                <Select value={targetTaskId} onChange={(e) => setTargetTaskId(e.target.value)}>
                  {tasks.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit" size="sm" disabled={busy || tasks.length < 2}>
                <Plus className="h-3.5 w-3.5" />
                Add Link
              </Button>
            </form>

            <div className="space-y-1.5">
              <div className="text-xs font-medium">Active Dependency Edges ({deps.length})</div>
              {deps.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">No dependencies configured.</p>
              ) : (
                deps.map((d) => {
                  const s = tasks.find((t) => t._id === d.sourceTaskId);
                  const t = tasks.find((t) => t._id === d.targetTaskId);
                  return (
                    <div
                      key={d._id}
                      className="flex items-center justify-between text-xs p-2 rounded-lg bg-[var(--muted)]/50"
                    >
                      <span>
                        <strong>{s?.title}</strong> → <strong>{t?.title}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDep(d._id)}
                        aria-label="Remove dependency"
                        className="text-[var(--muted-foreground)] hover:text-red-500 cursor-pointer p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workflow Tasks & Status Propagation</CardTitle>
            <CardDescription>
              Completing a prerequisite automatically unblocks dependent downstream tasks.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto">
            {tasks.map((t) => (
              <div
                key={t._id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[var(--border)] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{t.title}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {t.ownerName} {t.blockedReason ? `· ${t.blockedReason}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge className={statusBadgeClass(t.status)}>{t.status}</Badge>
                  {t.status !== "Completed" && t.status !== "Blocked" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleCompleteTask(t._id)}
                    >
                      Complete
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function DependencyMapPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <DependencyMapContent />
    </Suspense>
  );
}
