"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { toast } from "sonner";

export type ConnectionStatus = "live" | "reconnecting" | "polling";

export interface IncomingRealtimeEvent {
  eventId: string;
  type: string;
  entityId: string;
  entityType: string;
  actorUserId?: string;
  summaryFields?: Record<string, string | number | boolean>;
  createdAt: string;
}

interface RealtimeContextValue {
  status: ConnectionStatus;
  lastEvent: IncomingRealtimeEvent | null;
  subscribe: (fn: (evt: IncomingRealtimeEvent) => void) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  status: "reconnecting",
  lastEvent: null,
  subscribe: () => () => {},
});

export function useRealtime() {
  return useContext(RealtimeContext);
}

/**
 * Subscribes a dashboard or page to real-time updates without manual refresh.
 */
export function useRealtimeRefresh(
  onRefresh: (evt: IncomingRealtimeEvent) => void,
  filterTypes?: string[]
) {
  const { subscribe } = useRealtime();
  const callbackRef = useRef(onRefresh);
  const filterRef = useRef(filterTypes);

  useEffect(() => {
    callbackRef.current = onRefresh;
    filterRef.current = filterTypes;
  });

  useEffect(() => {
    return subscribe((evt) => {
      const types = filterRef.current;
      if (!types || types.includes(evt.type)) {
        callbackRef.current(evt);
      }
    });
  }, [subscribe]);
}

function formatToastForEvent(evt: IncomingRealtimeEvent): string | null {
  const title = evt.summaryFields?.title ? String(evt.summaryFields.title) : "";
  switch (evt.type) {
    case "APPROVAL_CREATED":
      return `New approval request: ${title || "Action required"}`;
    case "APPROVAL_APPROVED":
      return `Approved: ${title || "Request approved"}`;
    case "APPROVAL_REJECTED":
      return `Rejected: ${title || "Request rejected"}`;
    case "TASK_ASSIGNED":
      return `Task assigned: ${title || "Updated assignment"}`;
    case "TASK_COMPLETED":
      return `Task completed: ${title || "Workflow progressed"}`;
    case "EXCEPTION_CREATED":
      return "New operational exception detected";
    case "EXCEPTION_RESOLVED":
      return `Exception resolved: ${String(evt.summaryFields?.exceptionCode || "")}`;
    default:
      return null;
  }
}

export function RealtimeProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState<ConnectionStatus>("reconnecting");
  const [lastEvent, setLastEvent] = useState<IncomingRealtimeEvent | null>(null);
  const listenersRef = useRef(new Set<(evt: IncomingRealtimeEvent) => void>());
  const seenIdsRef = useRef(new Set<string>());
  const lastCursorRef = useRef<string>(new Date().toISOString());

  const subscribe = useCallback((fn: (evt: IncomingRealtimeEvent) => void) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  const handleIncoming = useCallback(
    (evt: IncomingRealtimeEvent) => {
      if (seenIdsRef.current.has(evt.eventId)) return;
      seenIdsRef.current.add(evt.eventId);
      if (seenIdsRef.current.size > 500) {
        const first = seenIdsRef.current.values().next().value;
        if (first) seenIdsRef.current.delete(first);
      }

      if (evt.createdAt && evt.createdAt > lastCursorRef.current) {
        lastCursorRef.current = evt.createdAt;
      }

      setLastEvent(evt);
      for (const fn of listenersRef.current) {
        fn(evt);
      }

      if (evt.actorUserId && evt.actorUserId !== userId) {
        const msg = formatToastForEvent(evt);
        if (msg) {
          toast.info(msg);
        }
      }
    },
    [userId]
  );

  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 2000;
    let closed = false;
    let wasDisconnected = false;

    const triggerReconcile = () => {
      for (const fn of listenersRef.current) {
        fn({
          eventId: `reconcile_${Date.now()}`,
          type: "STATE_RECONCILE",
          entityId: "reconcile",
          entityType: "Workflow",
          createdAt: new Date().toISOString(),
        });
      }
    };

    const runPoll = async () => {
      try {
        const res = await fetch(
          `/api/events/poll?since=${encodeURIComponent(lastCursorRef.current)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        for (const evt of data.events || []) {
          handleIncoming(evt);
        }
      } catch {
        // ignore offline poll
      }
    };

    const startPollingFallback = () => {
      if (pollTimer) return;
      setStatus("polling");
      pollTimer = setInterval(runPoll, 4000);
    };

    const stopPollingFallback = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connect = () => {
      if (closed) return;
      const url = `/api/events/stream?since=${encodeURIComponent(lastCursorRef.current)}`;
      es = new EventSource(url);

      es.addEventListener("connected", () => {
        backoffMs = 2000;
        setStatus("live");
        stopPollingFallback();
        runPoll();
        if (wasDisconnected) {
          wasDisconnected = false;
          triggerReconcile();
        }
      });

      es.addEventListener("message", (e) => {
        try {
          const evt = JSON.parse(e.data) as IncomingRealtimeEvent;
          handleIncoming(evt);
        } catch {
          // ignore malformed frame
        }
      });

      es.onerror = () => {
        es?.close();
        es = null;
        if (closed) return;
        wasDisconnected = true;
        setStatus("reconnecting");
        startPollingFallback();
        reconnectTimer = setTimeout(() => {
          backoffMs = Math.min(15000, backoffMs * 2);
          connect();
        }, backoffMs);
      };
    };

    connect();

    const onOnline = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      backoffMs = 2000;
      es?.close();
      es = null;
      runPoll();
      triggerReconcile();
      connect();
    };
    window.addEventListener("online", onOnline);

    return () => {
      closed = true;
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      stopPollingFallback();
      window.removeEventListener("online", onOnline);
    };
  }, [handleIncoming]);

  return (
    <RealtimeContext.Provider value={{ status, lastEvent, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}
