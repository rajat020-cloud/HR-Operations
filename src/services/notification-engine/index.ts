import { Types } from "mongoose";
import { Notification, NotificationType, NotificationCategory } from "@/models";
import { publishRealtimeEvent } from "@/services/realtime-engine";

export interface TriggerNotificationInput {
  eventKey: string;
  type: NotificationType;
  category?: NotificationCategory;
  severity: "Critical" | "High" | "Medium" | "Low";
  title: string;
  message: string;
  entityType: "Exception" | "Task" | "Workflow" | "Approval" | "Employee";
  entityId?: Types.ObjectId | string;
  actionUrl?: string;
  recipientUserId?: Types.ObjectId | string;
  recipientRole?: string;
  escalationLevel?: number;
  isDemoData?: boolean;
}

function inferCategory(type: NotificationType): NotificationCategory {
  switch (type) {
    case "Approval Pending":
      return "Approvals";
    case "Task Assigned":
      return "Task assignments";
    case "Task Overdue":
    case "Dependency Blocked":
      return "Task updates";
    case "Escalation":
      return "Escalations";
    case "Exception Resolved":
      return "Workflow updates";
    default:
      return "Critical exceptions";
  }
}

function inferActionUrl(entityType: string, entityId?: Types.ObjectId | string): string {
  if (entityType === "Exception" && entityId) return `/exceptions?selected=${entityId.toString()}`;
  if (entityType === "Approval") return "/action-center";
  if (entityType === "Workflow" && entityId) return `/dependency-map?workflowId=${entityId.toString()}`;
  return "/notifications";
}

/**
 * Creates a notification if an identical eventKey has not already been recorded,
 * preventing duplicate alerts for the same operational event, and publishes a realtime event.
 */
export async function triggerNotification(input: TriggerNotificationInput) {
  const existing = await Notification.findOne({ eventKey: input.eventKey });
  if (existing) {
    return { created: false, notification: existing };
  }

  const notification = await Notification.create({
    eventKey: input.eventKey,
    type: input.type,
    category: input.category ?? inferCategory(input.type),
    severity: input.severity,
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
    actionUrl: input.actionUrl ?? inferActionUrl(input.entityType, input.entityId),
    recipientUserId: input.recipientUserId,
    recipientRole: input.recipientRole || (input.recipientUserId ? undefined : "HR Manager"),
    escalationLevel: input.escalationLevel ?? (input.severity === "Critical" ? 2 : 1),
    isDemoData: input.isDemoData ?? false,
  });

  await publishRealtimeEvent({
    eventId: `notif_${notification._id.toString()}`,
    type: "NOTIFICATION_CREATED",
    entityId: notification._id.toString(),
    entityType: "Notification",
    affectedUserIds: input.recipientUserId ? [input.recipientUserId.toString()] : [],
    affectedRoles: input.recipientRole ? [input.recipientRole] : ["Admin", "HR Manager"],
    summaryFields: {
      title: notification.title,
      severity: notification.severity,
      category: notification.category,
      actionUrl: notification.actionUrl || "/notifications",
    },
  });

  return { created: true, notification };
}

export function buildNotificationScopeFilter(session: {
  userId: string;
  role: string;
}) {
  if (session.role === "Employee") {
    return { recipientUserId: session.userId };
  }
  if (session.role === "Department Manager") {
    return {
      $or: [
        { recipientUserId: session.userId },
        { recipientRole: "Department Manager" },
      ],
    };
  }
  return {
    $or: [
      { recipientUserId: session.userId },
      { recipientRole: { $in: ["Admin", "HR Manager"] } },
      { recipientUserId: { $exists: false } },
      { recipientUserId: null },
    ],
  };
}
