import crypto from "crypto";
import { EventEmitter } from "events";
import { RealtimeEvent, RealtimeEventType } from "@/models";
import type { SessionUser } from "@/lib/auth";

export interface PublishEventInput {
  eventId?: string;
  type: RealtimeEventType;
  actorUserId?: string;
  entityId: string;
  entityType: "Approval" | "Task" | "Workflow" | "Exception" | "Employee" | "Notification" | "User";
  affectedUserIds?: string[];
  affectedRoles?: string[];
  affectedDepartmentId?: string;
  summaryFields?: Record<string, string | number | boolean>;
}

// Local in-process emitter for sub-second push on single-instance dev/node,
// backed by MongoDB RealtimeEvent outbox for serverless & reconnect catch-up.
declare global {
  var __realtimeBus: EventEmitter | undefined;
}

const localBus: EventEmitter =
  global.__realtimeBus ?? new EventEmitter();
localBus.setMaxListeners(200);
global.__realtimeBus = localBus;

export function getLocalRealtimeBus(): EventEmitter {
  return localBus;
}

export async function publishRealtimeEvent(input: PublishEventInput) {
  const eventId = input.eventId || `evt_${crypto.randomUUID()}`;
  try {
    const existing = await RealtimeEvent.findOne({ eventId }).lean();
    if (existing) return existing;

    const doc = await RealtimeEvent.create({
      eventId,
      type: input.type,
      actorUserId: input.actorUserId,
      entityId: input.entityId,
      entityType: input.entityType,
      affectedUserIds: input.affectedUserIds ?? [],
      affectedRoles: input.affectedRoles ?? ["Admin", "HR Manager"],
      affectedDepartmentId: input.affectedDepartmentId,
      summaryFields: input.summaryFields ?? {},
    });

    const plain = doc.toObject();
    localBus.emit("event", plain);
    return plain;
  } catch (err) {
    console.error("[RealtimeEngine] Failed to publish event:", err);
    return null;
  }
}

export function isEventAuthorizedForSession(
  evt: {
    actorUserId?: string;
    affectedUserIds?: string[];
    affectedRoles?: string[];
    affectedDepartmentId?: string;
  },
  session: SessionUser
): boolean {
  if (session.role === "Admin" || session.role === "HR Manager") {
    return true;
  }

  if (evt.affectedUserIds?.includes(session.userId)) {
    return true;
  }

  if (session.role === "Department Manager") {
    const roleMatch = evt.affectedRoles?.includes("Department Manager");
    const deptMatch =
      !evt.affectedDepartmentId ||
      !session.departmentId ||
      evt.affectedDepartmentId === session.departmentId;
    return Boolean(roleMatch && deptMatch);
  }

  // Employee: strictly only events explicitly targeting their userId
  return false;
}

export async function queryAuthorizedEvents(session: SessionUser, since: Date) {
  const filter: Record<string, unknown> = {
    createdAt: { $gt: since },
  };

  if (session.role === "Employee") {
    filter.affectedUserIds = session.userId;
  } else if (session.role === "Department Manager") {
    filter.$or = [
      { affectedUserIds: session.userId },
      {
        affectedRoles: "Department Manager",
        ...(session.departmentId
          ? {
              $or: [
                { affectedDepartmentId: session.departmentId },
                { affectedDepartmentId: { $exists: false } },
                { affectedDepartmentId: null },
              ],
            }
          : {}),
      },
    ];
  }

  return RealtimeEvent.find(filter).sort({ createdAt: 1 }).limit(100).lean();
}
