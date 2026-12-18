"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  GitBranch,
  Plus,
  Network,
  Power,
  UserPlus,
  CheckCircle2,
  ArrowRight,
  Layers,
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
import { format, addDays } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";
import { PermissionGuard, usePermissions } from "@/components/shared/PermissionGuard";

interface WorkflowItem {
  _id: string;
  title: string;
  category: string;
  status: string;
  priority: string;
  progress: number;
  targetDate: string;
  ownerName: string;
  employeeId?: { _id: string; name: string; roleTitle: string };
  departmentId?: { _id: string; name: string };
  taskStats: { total: number; completed: number; blocked: number; overdue: number };
}

interface DepartmentItem {
  _id: string;
  name: string;
}

interface EmployeeItem {
  _id: string;
  name: string;
  roleTitle: string;
}

interface TemplateItem {
  _id: string;
  name: string;
  category: string;
  description: string;
  tasks: Array<{ key: string; title: string; departmentName: string }>;
}

function WorkflowsContent() {
  const { can, canView } = usePermissions();
  const canManageWf = can("manage_workflows");
  const canManageEmp = can("manage_employees");
  const searchParams = useSearchParams();
  const categoryFilter = searchParams.get("category") || "All";
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"active" | "templates">("active");
  const [showCreateWf, setShowCreateWf] = useState(false);
  const [showCreateEmp, setShowCreateEmp] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");

  // New Workflow Form
  const [wfTitle, setWfTitle] = useState("");
  const [wfTemplateId, setWfTemplateId] = useState("");
  const [wfCategory, setWfCategory] = useState("New Employee Onboarding");
  const [wfDeptId, setWfDeptId] = useState("");
  const [wfEmpId, setWfEmpId] = useState("");
  const [wfPriority, setWfPriority] = useState("High");
  const [creating, setCreating] = useState(false);

  // New Employee Form
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empRole, setEmpRole] = useState("");
  const [empDeptId, setEmpDeptId] = useState("");
  const [empJoinDate, setEmpJoinDate] = useState(format(addDays(new Date(), 3), "yyyy-MM-dd"));

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wfRes, deptRes, empRes, tplRes] = await Promise.all([
        fetch(`/api/workflows?status=${statusFilter}&category=${encodeURIComponent(categoryFilter)}`),
        fetch("/api/departments"),
        canManageEmp ? fetch("/api/employees") : Promise.resolve(null),
        canManageWf ? fetch("/api/templates") : Promise.resolve(null),
      ]);
      const [wfD, deptD, empD, tplD] = await Promise.all([
        wfRes.json(),
        deptRes.json(),
        empRes ? empRes.json() : Promise.resolve({ employees: [] }),
        tplRes ? tplRes.json() : Promise.resolve({ templates: [] }),
      ]);
      setWorkflows(wfD.workflows || []);
      setDepartments(deptD.departments || []);
      setEmployees(empD.employees || []);
      setTemplates(tplD.templates || []);

      if (deptD.departments?.length && !wfDeptId) {
        setWfDeptId(deptD.departments[0]._id);
        setEmpDeptId(deptD.departments[0]._id);
      }
      if (tplD.templates?.length && !wfTemplateId) {
        setWfTemplateId(tplD.templates[0]._id);
        setWfCategory(tplD.templates[0].category);
      }
    } catch {
      toast.error("Failed to load workflows");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, wfDeptId, wfTemplateId, canManageEmp, canManageWf]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/workflows?status=${statusFilter}&category=${encodeURIComponent(categoryFilter)}`).then((r) => r.json()),
      fetch("/api/departments").then((r) => r.json()),
      canManageEmp ? fetch("/api/employees").then((r) => r.json()) : Promise.resolve({ employees: [] }),
      canManageWf ? fetch("/api/templates").then((r) => r.json()) : Promise.resolve({ templates: [] }),
    ])
      .then(([wfD, deptD, empD, tplD]) => {
        if (cancelled) return;
        setWorkflows(wfD.workflows || []);
        setDepartments(deptD.departments || []);
        setEmployees(empD.employees || []);
        setTemplates(tplD.templates || []);

        if (deptD.departments?.length && !wfDeptId) {
          setWfDeptId(deptD.departments[0]._id);
          setEmpDeptId(deptD.departments[0]._id);
        }
        if (tplD.templates?.length && !wfTemplateId) {
          const matchedTpl =
            tplD.templates.find((t: TemplateItem) => t.category === categoryFilter) ||
            tplD.templates[0];
          setWfTemplateId(matchedTpl._id);
          setWfCategory(matchedTpl.category);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load workflows");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, categoryFilter, wfDeptId, wfTemplateId, canManageEmp, canManageWf]);

  useRealtimeRefresh(() => {
    loadAll();
  });

  const handleUseTemplate = (tpl: TemplateItem) => {
    setWfTemplateId(tpl._id);
    setWfCategory(tpl.category);
    setShowCreateWf(true);
    setActiveTab("active");
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: empName,
          email: empEmail,
          roleTitle: empRole,
          departmentId: empDeptId,
          joiningDate: empJoinDate,
          status: "Pre-Boarding",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create employee");
        return;
      }
      toast.success(`Employee ${data.employee.name} created`);
      setShowCreateEmp(false);
      setEmpName("");
      setEmpEmail("");
      setEmpRole("");
      await loadAll();
      setWfEmpId(data.employee._id);
    } finally {
      setCreating(false);
    }
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: wfTitle,
          category: wfCategory,
          templateId: wfTemplateId || undefined,
          departmentId: wfDeptId,
          employeeId: wfEmpId || undefined,
          priority: wfPriority,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create workflow");
        return;
      }
      toast.success("Workflow created, tasks generated & dependencies scanned");
      setShowCreateWf(false);
      setWfTitle("");
      await loadAll();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (wf: WorkflowItem) => {
    const activate = wf.status === "Deactivated";
    const res = await fetch(`/api/workflows/${wf._id}/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: activate }),
    });
    if (res.ok) {
      toast.success(activate ? "Workflow activated" : "Workflow deactivated");
      await loadAll();
    } else {
      toast.error("Permission denied or update failed");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-emerald-500" />
            {categoryFilter === "New Employee Onboarding"
              ? "Employee Onboarding"
              : categoryFilter === "Recruitment Process"
                ? "Recruitment"
                : "Create a Process"}
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Track progress, start new checklists from templates, and see what is blocking work.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PermissionGuard action="manage_employees">
            <Button variant="outline" size="sm" onClick={() => setShowCreateEmp((v) => !v)}>
              <UserPlus className="h-3.5 w-3.5" />
              New Employee
            </Button>
          </PermissionGuard>
          <PermissionGuard action="manage_workflows">
            <Button size="sm" onClick={() => setShowCreateWf((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              New Workflow
            </Button>
          </PermissionGuard>
        </div>
      </div>

      {/* Top Mode Tabs */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={activeTab === "active" ? "primary" : "outline"}
          onClick={() => setActiveTab("active")}
        >
          Active Workflows ({workflows.length})
        </Button>
        {canManageWf && (
          <Button
            size="sm"
            variant={activeTab === "templates" ? "primary" : "outline"}
            onClick={() => setActiveTab("templates")}
          >
            Templates ({templates.length})
          </Button>
        )}
      </div>

      {/* Create Employee Drawer/Card */}
      {showCreateEmp && (
        <Card className="border-emerald-500/40">
          <CardHeader>
            <CardTitle>Add Employee Record</CardTitle>
            <CardDescription>Create an employee before launching an onboarding or transfer workflow.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateEmployee} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-[11px] font-medium">Full Name</label>
                <Input value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="e.g. Kabir Sen" required />
              </div>
              <div>
                <label className="text-[11px] font-medium">Email</label>
                <Input type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="kabir@sentinel.io" required />
              </div>
              <div>
                <label className="text-[11px] font-medium">Role Title</label>
                <Input value={empRole} onChange={(e) => setEmpRole(e.target.value)} placeholder="Platform Engineer" required />
              </div>
              <div>
                <label className="text-[11px] font-medium">Department</label>
                <Select value={empDeptId} onChange={(e) => setEmpDeptId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>{d.name}</option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[11px] font-medium">Joining Date</label>
                  <Input type="date" value={empJoinDate} onChange={(e) => setEmpJoinDate(e.target.value)} required />
                </div>
                <Button type="submit" disabled={creating} className="self-end">Save</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Create Workflow Card */}
      {showCreateWf && (
        <Card className="border-emerald-500/40">
          <CardHeader>
            <CardTitle>Launch Workflow from Template</CardTitle>
            <CardDescription>
              Automatically generates tasks, dependency edges, and runs exception detection.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateWorkflow} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-medium">Workflow Title</label>
                <Input
                  value={wfTitle}
                  onChange={(e) => setWfTitle(e.target.value)}
                  placeholder="e.g. Kabir Sen — Engineering Onboarding"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium">Template</label>
                <Select
                  value={wfTemplateId}
                  onChange={(e) => {
                    setWfTemplateId(e.target.value);
                    const tpl = templates.find((t) => t._id === e.target.value);
                    if (tpl) setWfCategory(tpl.category);
                  }}
                >
                  {templates.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name} ({t.tasks.length} tasks)
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-medium">Department</label>
                <Select value={wfDeptId} onChange={(e) => setWfDeptId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>{d.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-medium">Employee (Optional)</label>
                <Select value={wfEmpId} onChange={(e) => setWfEmpId(e.target.value)}>
                  <option value="">— Select Employee —</option>
                  {employees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.name} ({emp.roleTitle})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-medium">Priority</label>
                <Select value={wfPriority} onChange={(e) => setWfPriority(e.target.value)}>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </Select>
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" disabled={creating} className="w-full">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {creating ? "Launching..." : "Launch Workflow"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {activeTab === "templates" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <Card key={tpl._id} className="flex flex-col justify-between hover:border-emerald-500/40 transition-colors">
              <CardHeader>
                <div className="h-9 w-9 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-500 mb-2">
                  <Layers className="h-4 w-4" />
                </div>
                <CardTitle className="text-base">{tpl.name}</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {tpl.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] text-[var(--muted-foreground)] font-mono">
                  {tpl.tasks.length} tasks
                </span>
                <button
                  type="button"
                  onClick={() => handleUseTemplate(tpl)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500 hover:underline cursor-pointer"
                >
                  Use Template <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {["All", "At Risk", "Active", "Completed", "Deactivated"].map((s) => (
              <Button
                key={s}
                size="sm"
                variant={statusFilter === s ? "secondary" : "ghost"}
                onClick={() => setStatusFilter(s)}
              >
                {s}
              </Button>
            ))}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-44" />)}
            </div>
          ) : workflows.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <p className="text-sm text-[var(--muted-foreground)]">
                  {categoryFilter === "New Employee Onboarding"
                    ? "No employee onboarding workflows have been started yet."
                    : categoryFilter === "Recruitment Process"
                      ? "No recruitment workflows have been started yet."
                      : "No workflows found for this filter."}
                </p>
                {canManageWf && (
                  <Button
                    size="sm"
                    onClick={() => {
                      const matched = templates.find((t) => t.category === categoryFilter);
                      if (matched) {
                        setWfTemplateId(matched._id);
                        setWfCategory(matched.category);
                      }
                      setShowCreateWf(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {categoryFilter === "New Employee Onboarding"
                      ? "Start Employee Onboarding"
                      : "Create Workflow"}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {workflows.map((wf) => (
                <Card key={wf._id} className="flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {wf.category} · {wf.departmentId?.name ?? "HR"}
                        </div>
                        <CardTitle className="text-base mt-0.5">{wf.title}</CardTitle>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge className={severityBadgeClass(wf.priority)}>{wf.priority}</Badge>
                        <Badge className={statusBadgeClass(wf.status)}>{wf.status}</Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--muted-foreground)]">
                          Tasks: {wf.taskStats.completed}/{wf.taskStats.total} completed
                          {wf.taskStats.blocked > 0 && ` · ${wf.taskStats.blocked} blocked`}
                          {wf.taskStats.overdue > 0 && ` · ${wf.taskStats.overdue} overdue`}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">{wf.progress}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[var(--muted)] overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${wf.progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border)]">
                      <span className="text-[var(--muted-foreground)]">
                        Target: {format(new Date(wf.targetDate), "MMM dd, yyyy")}
                      </span>
                      <div className="flex items-center gap-2">
                        <PermissionGuard action="manage_workflows">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleToggleActive(wf)}
                            title={wf.status === "Deactivated" ? "Activate" : "Deactivate"}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </Button>
                        </PermissionGuard>
                        {canView("dependencies") && (
                          <Link href={`/dependency-map?workflowId=${wf._id}`}>
                            <Button size="sm" variant="outline">
                              <Network className="h-3.5 w-3.5" />
                              Dependency Map
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function WorkflowsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <WorkflowsContent />
    </Suspense>
  );
}
