"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import {
  Card,
  CardContent,
  Button,
  Badge,
  Select,
  Skeleton,
} from "@/components/ui";
import { severityBadgeClass } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";
import { useRealtimeRefresh } from "@/components/shared/RealtimeProvider";

interface NotificationItem {
  _id: string;
  type: string;
  category?: string;
  severity: string;
  title: string;
  message: string;
  entityType: string;
  actionUrl?: string;
  isRead: boolean;
  escalationLevel: number;
  recipientRole?: string;
  createdAt: string;
}

const CATEGORIES = [
  "All",
  "Approvals",
  "Rejections",
  "Task assignments",
  "Task updates",
  "Workflow updates",
  "Critical exceptions",
  "Escalations",
];

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const qs = categoryFilter !== "All" ? `?category=${encodeURIComponent(categoryFilter)}` : "";
      const res = await fetch(`/api/notifications${qs}`);
      const data = await res.json();
      setNotifications(data.notifications || []);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  useEffect(() => {
    let cancelled = false;
    const qs = categoryFilter !== "All" ? `?category=${encodeURIComponent(categoryFilter)}` : "";
    fetch(`/api/notifications${qs}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setNotifications(data.notifications || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [categoryFilter]);

  useRealtimeRefresh(() => {
    load();
  });

  const markRead = async (id: string, redirectUrl?: string) => {
    await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead: true }),
    });
    if (id === "mark-all-read") toast.success("All notifications marked as read");
    await load();
    if (redirectUrl) router.push(redirectUrl);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Bell className="h-5 w-5 text-emerald-500" />
            Notifications & Escalation History
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Real-time user-scoped operational alerts, approvals, and multi-tier escalations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            aria-label="Filter notifications by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-44"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "All" ? "All Categories" : c}
              </option>
            ))}
          </Select>
          <Button variant="outline" size="sm" onClick={() => markRead("mark-all-read")}>
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : notifications.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
            No notifications recorded for this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <Card
              key={n._id}
              className={n.isRead ? "opacity-75" : "border-emerald-500/40"}
            >
              <CardContent className="p-4 flex items-start justify-between gap-4">
                <div
                  className="space-y-1 flex-1 cursor-pointer"
                  onClick={() => markRead(n._id, n.actionUrl)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={severityBadgeClass(n.severity)}>{n.severity}</Badge>
                    <Badge className="bg-[var(--muted)] text-[var(--foreground)] border-[var(--border)]">
                      {n.category || n.type}
                    </Badge>
                    {n.escalationLevel > 0 && (
                      <span className="text-[11px] font-mono text-amber-500">
                        Escalation L{n.escalationLevel} ({n.recipientRole || "User"})
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-medium">{n.title}</div>
                  <div className="text-xs text-[var(--muted-foreground)]">{n.message}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {format(new Date(n.createdAt), "MMM dd, yyyy HH:mm")}
                  </div>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markRead(n._id)}>
                    Mark Read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
