"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Users, UserPlus, ArrowRight, ArrowLeft, CheckCircle2, Search } from "lucide-react";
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
import { statusBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { format, addDays } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";

interface EmployeeRow {
  _id: string;
  employeeCode: string;
  name: string;
  email: string;
  roleTitle: string;
  status: string;
  joiningDate: string;
  location: string;
  managerName?: string;
  departmentId?: { _id: string; name: string };
}

interface DepartmentItem {
  _id: string;
  name: string;
}

export default function TeamPage() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // 4-Step Guided Wizard State
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [location, setLocation] = useState("Bengaluru / Hybrid");
  const [joiningDate, setJoiningDate] = useState(format(addDays(new Date(), 5), "yyyy-MM-dd"));
  const [departmentId, setDepartmentId] = useState("");
  const [managerName, setManagerName] = useState("");
  const [status, setStatus] = useState("Pre-Boarding");

  const loadTeam = useCallback(async () => {
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const [empRes, deptRes] = await Promise.all([
        fetch(`/api/employees${qs}`),
        fetch("/api/departments"),
      ]);
      if (empRes.ok) {
        const ed = await empRes.json();
        setEmployees(ed.employees || []);
      }
      if (deptRes.ok) {
        const dd = await deptRes.json();
        setDepartments(dd.departments || []);
        if (dd.departments?.length && !departmentId) {
          setDepartmentId(dd.departments[0]._id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [search, departmentId]);

  useEffect(() => {
    let cancelled = false;
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
    Promise.all([
      fetch(`/api/employees${qs}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/departments").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ed, dd]) => {
        if (cancelled) return;
        if (ed) setEmployees(ed.employees || []);
        if (dd) {
          setDepartments(dd.departments || []);
          if (dd.departments?.length && !departmentId) {
            setDepartmentId(dd.departments[0]._id);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, departmentId]);

  useRealtimeRefresh(() => {
    loadTeam();
  });

  const validateStep = (s: number): boolean => {
    setFormError("");
    if (s === 1) {
      if (name.trim().length < 2) {
        setFormError("Please enter the employee's full name.");
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setFormError("Please enter a valid work email address (for example: priya@company.com).");
        return false;
      }
    }
    if (s === 2) {
      if (roleTitle.trim().length < 2) {
        setFormError("Please enter their job title (for example: Product Designer).");
        return false;
      }
      if (!joiningDate) {
        setFormError("Please choose a joining date.");
        return false;
      }
    }
    if (s === 3) {
      if (!departmentId) {
        setFormError("Please select a department.");
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async () => {
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          roleTitle: roleTitle.trim(),
          location: location.trim() || "Hybrid",
          joiningDate,
          departmentId,
          managerName: managerName.trim(),
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "We couldn't save this employee right now. Your details are still here—please try again.");
        return;
      }
      toast.success(`${data.employee.name} has been added to Team & Employees.`);
      setWizardOpen(false);
      setStep(1);
      setName("");
      setEmail("");
      setRoleTitle("");
      setManagerName("");
      await loadTeam();
    } catch {
      setFormError("We couldn't save this employee right now. Your details have not been lost.");
    } finally {
      setSaving(false);
    }
  };

  const selectedDeptName = departments.find((d) => d._id === departmentId)?.name || "Selected Department";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-500" />
            Team & Employees
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            View your team directory, check joining dates, and add new employees step by step.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setWizardOpen((v) => !v);
            setFormError("");
          }}
        >
          <UserPlus className="h-4 w-4" />
          Add New Employee
        </Button>
      </div>

      {/* 4-Step Guided Wizard */}
      {wizardOpen && (
        <Card className="border-emerald-500/40">
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-500">
                Step {step} of 4
              </span>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <CardTitle className="text-base">
              {step === 1 && "Step 1: Basic Information"}
              {step === 2 && "Step 2: Job Details"}
              {step === 3 && "Step 3: Department Assignment"}
              {step === 4 && "Step 4: Review and Confirm"}
            </CardTitle>
            <CardDescription>
              {step === 1 && "Tell us who is joining so we can set up their profile."}
              {step === 2 && "Add their role, work location, and expected start date."}
              {step === 3 && "Choose the team they belong to so the right manager is notified."}
              {step === 4 && "Please review the details below before adding this employee."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Step Progress Bar */}
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className={`h-1.5 rounded-full ${n <= step ? "bg-emerald-500" : "bg-[var(--muted)]"}`}
                />
              ))}
            </div>

            {formError && (
              <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                {formError}
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Full Name *</label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Work Email *</label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. priya.sharma@company.com"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Job Title *</label>
                  <Input
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Product Designer"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Work Location</label>
                  <Input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Bengaluru / Hybrid"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Joining Date *</label>
                  <Input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Department *</label>
                  <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                    {departments.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Reporting Manager</label>
                  <Input
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="e.g. Arjun Verma"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Current Status</label>
                  <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="Pre-Boarding">Joining Soon (Pre-Boarding)</option>
                    <option value="Active">Active</option>
                  </Select>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-[var(--muted-foreground)]">Name</div>
                  <div className="font-semibold mt-0.5">{name}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">Email</div>
                  <div className="font-semibold mt-0.5">{email}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">Job Title</div>
                  <div className="font-semibold mt-0.5">{roleTitle}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">Department</div>
                  <div className="font-semibold mt-0.5">{selectedDeptName}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">Joining Date</div>
                  <div className="font-semibold mt-0.5">{joiningDate}</div>
                </div>
                <div>
                  <div className="text-[var(--muted-foreground)]">Status</div>
                  <div className="font-semibold mt-0.5">{status}</div>
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
              {step < 4 ? (
                <Button
                  size="sm"
                  onClick={() => {
                    if (validateStep(step)) setStep((s) => s + 1);
                  }}
                >
                  Next Step
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button size="sm" disabled={saving} onClick={handleSubmit}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {saving ? "Adding Employee..." : "Confirm & Add Employee"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
        <Input
          aria-label="Search employees"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by employee name or email..."
          className="pl-9"
        />
      </div>

      {/* Directory */}
      {loading ? (
        <Skeleton className="h-64" />
      ) : employees.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
            No employees matched your search.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {employees.map((emp) => (
            <Card key={emp._id}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-semibold">{emp.name}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">{emp.roleTitle}</div>
                  </div>
                  <Badge className={statusBadgeClass(emp.status)}>{emp.status}</Badge>
                </div>
                <div className="text-xs space-y-1 text-[var(--muted-foreground)]">
                  <div>Department: <strong className="text-[var(--foreground)]">{emp.departmentId?.name || "General"}</strong></div>
                  <div>Joining Date: <strong className="text-[var(--foreground)]">{format(new Date(emp.joiningDate), "MMM dd, yyyy")}</strong></div>
                  <div>Location: {emp.location}</div>
                </div>
                <div className="pt-2 border-t border-[var(--border)] flex justify-end">
                  <Link
                    href="/workflows?category=New+Employee+Onboarding"
                    className="text-xs font-medium text-emerald-500 hover:underline inline-flex items-center gap-1"
                  >
                    Start Onboarding <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
