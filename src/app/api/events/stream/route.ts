import { NextRequest } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import {
  getLocalRealtimeBus,
  isEventAuthorizedForSession,
  queryAuthorizedEvents,
} from "@/services/realtime-engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();

  const sinceParam =
    req.nextUrl.searchParams.get("since") || req.headers.get("last-event-id");
  let lastCursor = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 5000);
  if (Number.isNaN(lastCursor.getTime())) {
    lastCursor = new Date(Date.now() - 5000);
  }

  const encoder = new TextEncoder();
  const seenIds = new Set<string>();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (evt: {
        eventId: string;
        type: string;
        entityId: string;
        entityType: string;
        actorUserId?: string;
        summaryFields?: Record<string, unknown>;
        createdAt: Date | string;
      }) => {
        if (seenIds.has(evt.eventId)) return;
        seenIds.add(evt.eventId);
        if (seenIds.size > 500) {
          const first = seenIds.values().next().value;
          if (first) seenIds.delete(first);
        }
        const ts = new Date(evt.createdAt);
        if (ts > lastCursor) lastCursor = ts;

        const payload = JSON.stringify({
          eventId: evt.eventId,
          type: evt.type,
          entityId: evt.entityId,
          entityType: evt.entityType,
          actorUserId: evt.actorUserId,
          summaryFields: evt.summaryFields ?? {},
          createdAt: ts.toISOString(),
        });

        try {
          controller.enqueue(
            encoder.encode(`id: ${ts.toISOString()}\nevent: message\ndata: ${payload}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      // Send initial connected frame
      try {
        controller.enqueue(
          encoder.encode(`event: connected\ndata: ${JSON.stringify({ userId: session.userId, role: session.role })}\n\n`)
        );
      } catch {
        return;
      }

      // 1. Catch up any missed events since cursor
      try {
        const missed = await queryAuthorizedEvents(session, lastCursor);
        for (const evt of missed) {
          sendEvent(evt);
        }
      } catch {
        // ignore initial catch-up errors
      }

      // 2. Listen to local bus for sub-second push
      const bus = getLocalRealtimeBus();
      const onBusEvent = (evt: {
        eventId: string;
        type: string;
        entityId: string;
        entityType: string;
        actorUserId?: string;
        affectedUserIds?: string[];
        affectedRoles?: string[];
        affectedDepartmentId?: string;
        summaryFields?: Record<string, unknown>;
        createdAt: Date | string;
      }) => {
        if (isEventAuthorizedForSession(evt, session)) {
          sendEvent(evt);
        }
      };
      bus.on("event", onBusEvent);

      // 3. Cross-instance MongoDB outbox check every 2.5s
      const dbInterval = setInterval(async () => {
        try {
          const fresh = await queryAuthorizedEvents(session, lastCursor);
          for (const evt of fresh) {
            sendEvent(evt);
          }
        } catch {
          // ignore transient poll error
        }
      }, 2500);

      // 4. Heartbeat every 15s
      const hbInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat\n\n`));
        } catch {
          // ignore
        }
      }, 15000);

      req.signal.addEventListener("abort", () => {
        bus.off("event", onBusEvent);
        clearInterval(dbInterval);
        clearInterval(hbInterval);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
