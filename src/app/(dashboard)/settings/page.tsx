"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Settings, Shield, Sliders, Users, UserPlus } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Button,
  Input,
  Select,
  Badge,
} from "@/components/ui";
import { toast } from "sonner";
import { PermissionGuard, usePermissions } from "@/components/shared/PermissionGuard";

interface UserRow {
  _id: string;
  name: string;
  email: string;
  role: "Admin" | "HR Manager" | "Department Manager" | "Employee";
  departmentId?: { _id: string; name: string };
}

interface DepartmentItem {
  _id: string;
  name: string;
}

export default function SettingsPage() {
  const { can } = usePermissions();
  const canManageUsers = can("manage_users");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRow["role"]>("HR Manager");
  const [departmentId, setDepartmentId] = useState("");
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    const [uRes, dRes] = await Promise.all([
      fetch("/api/users"),
      fetch("/api/departments"),
    ]);
    if (uRes.ok) {
      const ud = await uRes.json();
      setUsers(ud.users || []);
    }
    if (dRes.ok) {
      const dd = await dRes.json();
      setDepartments(dd.departments || []);
      if (dd.departments?.length && !departmentId) {
        setDepartmentId(dd.departments[0]._id);
      }
    }
  }, [departmentId]);

  useEffect(() => {
    if (!canManageUsers) return;
    let cancelled = false;
    Promise.all([fetch("/api/users"), fetch("/api/departments")])
      .then(async ([uRes, dRes]) => {
        if (cancelled) return;
        if (uRes.ok) {
          const ud = await uRes.json();
          setUsers(ud.users || []);
        }
        if (dRes.ok) {
          const dd = await dRes.json();
          setDepartments(dd.departments || []);
          if (dd.departments?.length) {
            setDepartmentId((prev) => prev || dd.departments[0]._id);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canManageUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          departmentId: departmentId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to create user.");
        return;
      }
      toast.success(`Created ${data.user.role} account for ${data.user.email}.`);
      setShowAdd(false);
      setName("");
      setEmail("");
      setPassword("");
      await loadUsers();
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: UserRow["role"]) => {
    const res = await fetch(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Only Admins can update user roles.");
      return;
    }
    toast.success("User role updated.");
    await loadUsers();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          <Settings className="h-5 w-5 text-emerald-500" />
          Workspace Settings & Governance
        </h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          Manage team accounts &amp; roles, priority scoring weights, and AI operational safeguards.
        </p>
      </div>

      {/* User & Role Management (Admin Only) */}
      <PermissionGuard action="manage_users">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-500" />
              Team Accounts &amp; Role Management
            </CardTitle>
            <CardDescription>
              Create accounts for HR Managers, Department Managers, and Employees, or update existing roles.
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
            <UserPlus className="h-4 w-4" />
            Add User Account
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAdd && (
            <form
              onSubmit={handleCreateUser}
              className="p-4 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.04] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              <div>
                <label className="text-xs font-medium">Full Name *</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Meera Kapoor"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Work Email *</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. meera@company.com"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Password *</label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Role *</label>
                <Select value={role} onChange={(e) => setRole(e.target.value as UserRow["role"])}>
                  <option value="Admin">Admin</option>
                  <option value="HR Manager">HR Manager</option>
                  <option value="Department Manager">Department Manager</option>
                  <option value="Employee">Employee</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium">Department</label>
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" size="sm" disabled={saving} className="w-full">
                  {saving ? "Creating..." : "Create User"}
                </Button>
              </div>
            </form>
          )}

          {users.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] py-4">
              No team accounts found yet.
            </p>
          ) : (
            <div className="space-y-2">
              {users.map((u) => (
                <div
                  key={u._id}
                  className="p-3 rounded-xl border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold">{u.name}</div>
                    <div className="text-[var(--muted-foreground)]">
                      {u.email}
                      {u.departmentId?.name ? ` · ${u.departmentId.name}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className="bg-emerald-500/12 text-emerald-500 border-emerald-500/25">
                      {u.role}
                    </Badge>
                    <Select
                      aria-label={`Change role for ${u.name}`}
                      value={u.role}
                      onChange={(e) => handleRoleChange(u._id, e.target.value as UserRow["role"])}
                      className="w-44 h-8 text-xs"
                    >
                      <option value="Admin">Admin</option>
                      <option value="HR Manager">HR Manager</option>
                      <option value="Department Manager">Department Manager</option>
                      <option value="Employee">Employee</option>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      </PermissionGuard>

      <PermissionGuard section="issues">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-500" />
            Issue Priority Score Weights (0–100)
          </CardTitle>
          <CardDescription>
            Transparent deterministic weights used to prioritise HR issues requiring attention.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {[
            { label: "Business Impact", weight: "25 pts" },
            { label: "Deadline Proximity", weight: "25 pts" },
            { label: "Blocked Tasks", weight: "25 pts" },
            { label: "Workflow Priority", weight: "15 pts" },
            { label: "SLA Breach", weight: "10 pts" },
          ].map((w) => (
            <div key={w.label} className="p-3 rounded-lg bg-[var(--muted)]/50 border border-[var(--border)]">
              <div className="text-[var(--muted-foreground)]">{w.label}</div>
              <div className="text-base font-semibold font-mono mt-1">{w.weight}</div>
            </div>
          ))}
        </CardContent>
      </Card>
      </PermissionGuard>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-500" />
            AI &amp; Security Guardrails
          </CardTitle>
          <CardDescription>
            Server-side AI integration with structured validation and deterministic fallback.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-[var(--muted-foreground)]">
          <p>• Deterministic business rules decide when an operational issue exists; AI explains context and recommends next steps.</p>
          <p>• AI cannot auto-approve requests, change employee compensation, reject candidates, or modify sensitive employee records.</p>
          <p>• Sensitive actions require explicit human approval in Tasks &amp; Approvals and are recorded in Activity History.</p>
        </CardContent>
      </Card>
    </div>
  );
}
