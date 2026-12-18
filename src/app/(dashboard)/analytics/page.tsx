"use client";

import React, { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Skeleton,
} from "@/components/ui";

interface DeptRow {
  departmentId: string;
  name: string;
  code: string;
  headName: string;
  slaDefaultHours: number;
  openExceptions: number;
  criticalExceptions: number;
  overdueTasks: number;
  blockedTasks: number;
  completedTasks: number;
  totalTasks: number;
  activeWorkflows: number;
}

interface ResolutionItem {
  code: string;
  category: string;
  severity: string;
  resolutionHours: number;
}

const PIE_COLORS = ["#10b981", "#059669", "#f59e0b", "#ef4444", "#6366f1", "#14b8a6"];

export default function AnalyticsPage() {
  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [completionRates, setCompletionRates] = useState<Array<{ category: string; completionRate: number }>>([]);
  const [exceptionsByCategory, setExceptionsByCategory] = useState<Array<{ category: string; count: number }>>([]);
  const [resolutionTrend, setResolutionTrend] = useState<ResolutionItem[]>([]);
  const [avgHours, setAvgHours] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/analytics/departments").then((r) => r.json()),
      fetch("/api/dashboard/trends").then((r) => r.json()),
      fetch("/api/analytics/resolution-time").then((r) => r.json()),
    ])
      .then(([deptD, trendD, resD]) => {
        setDepartments(deptD.departments || []);
        setCompletionRates(trendD.workflowCompletionRates || []);
        setExceptionsByCategory(trendD.exceptionsByCategory || []);
        setResolutionTrend(resD.trend || []);
        setAvgHours(resD.avgHours || 0);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const totalTasks = departments.reduce((a, d) => a + d.totalTasks, 0);
  const completedTasks = departments.reduce((a, d) => a + d.completedTasks, 0);
  const overdueTasks = departments.reduce((a, d) => a + d.overdueTasks, 0);
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const totalCategoryExcs = exceptionsByCategory.reduce((a, c) => a + c.count, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-emerald-500" />
          Analytics & Insights
        </h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          Operational trends, category distribution, department SLAs, and exception resolution performance.
        </p>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Total Tasks</div>
            <div className="text-2xl font-bold tabular-nums mt-1">{totalTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Completed Tasks</div>
            <div className="text-2xl font-bold tabular-nums text-emerald-500 mt-1">{completedTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Overdue Tasks</div>
            <div className="text-2xl font-bold tabular-nums text-red-500 mt-1">{overdueTasks}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-[var(--muted-foreground)]">Overall Completion</div>
            <div className="text-2xl font-bold tabular-nums text-emerald-500 mt-1">{completionPct}%</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Exceptions by Category Donut */}
        <Card>
          <CardHeader>
            <CardTitle>Exceptions by Category</CardTitle>
            <CardDescription>Open operational exceptions grouped by root category.</CardDescription>
          </CardHeader>
          <CardContent className="h-64 flex items-center gap-4">
            {exceptionsByCategory.length === 0 ? (
              <div className="w-full text-center text-xs text-[var(--muted-foreground)]">
                No open exceptions to categorize.
              </div>
            ) : (
              <>
                <div className="relative w-1/2 h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={exceptionsByCategory}
                        dataKey="count"
                        nameKey="category"
                        innerRadius={52}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {exceptionsByCategory.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xl font-bold tabular-nums">{totalCategoryExcs}</span>
                    <span className="text-[10px] text-[var(--muted-foreground)]">Total</span>
                  </div>
                </div>
                <div className="w-1/2 space-y-2 text-xs">
                  {exceptionsByCategory.map((c, idx) => (
                    <div key={c.category} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="truncate">{c.category}</span>
                      </span>
                      <span className="font-mono font-semibold">{c.count}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Resolution Time Trend */}
        <Card>
          <CardHeader>
            <CardTitle>Resolution Time Trend (Avg: {avgHours}h)</CardTitle>
            <CardDescription>Hours taken from detection to resolution for closed exceptions.</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {resolutionTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--muted-foreground)]">
                No resolved exceptions recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={resolutionTrend}>
                  <defs>
                    <linearGradient id="resGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="resolutionHours" name="Hours to Resolve" stroke="#10b981" fill="url(#resGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Workflow Completion Rate */}
      <Card>
        <CardHeader>
          <CardTitle>Workflow Completion Rate by Category (%)</CardTitle>
          <CardDescription>Average task completion progress across active and completed workflows.</CardDescription>
        </CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={completionRates}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="category" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Bar dataKey="completionRate" name="Completion %" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Department SLA Table */}
      <Card>
        <CardHeader>
          <CardTitle>Department Bottleneck & SLA Matrix</CardTitle>
          <CardDescription>Real-time aggregation across all departments.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th className="py-2.5 px-3 font-medium">Department</th>
                  <th className="py-2.5 px-3 font-medium">Head</th>
                  <th className="py-2.5 px-3 font-medium">Default SLA</th>
                  <th className="py-2.5 px-3 font-medium">Open Exceptions</th>
                  <th className="py-2.5 px-3 font-medium">Critical</th>
                  <th className="py-2.5 px-3 font-medium">Overdue Tasks</th>
                  <th className="py-2.5 px-3 font-medium">Blocked Tasks</th>
                  <th className="py-2.5 px-3 font-medium">Completed / Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {departments.map((d) => (
                  <tr key={d.departmentId} className="hover:bg-[var(--muted)]/40">
                    <td className="py-3 px-3 font-medium">
                      {d.name} <span className="text-[var(--muted-foreground)] font-mono">({d.code})</span>
                    </td>
                    <td className="py-3 px-3">{d.headName}</td>
                    <td className="py-3 px-3 font-mono">{d.slaDefaultHours}h</td>
                    <td className="py-3 px-3 font-semibold tabular-nums">{d.openExceptions}</td>
                    <td className="py-3 px-3 text-red-500 font-semibold tabular-nums">
                      {d.criticalExceptions}
                    </td>
                    <td className="py-3 px-3 tabular-nums">{d.overdueTasks}</td>
                    <td className="py-3 px-3 tabular-nums">{d.blockedTasks}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      {d.completedTasks} / {d.totalTasks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
