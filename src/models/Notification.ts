import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type NotificationType =
  | "Critical Exception"
  | "Task Overdue"
  | "Dependency Blocked"
  | "Approval Pending"
  | "Task Assigned"
  | "Exception Resolved"
  | "SLA Breached"
  | "Escalation";

export type NotificationCategory =
  | "Approvals"
  | "Rejections"
  | "Task assignments"
  | "Task updates"
  | "Workflow updates"
  | "Critical exceptions"
  | "Escalations"
  | "Employee onboarding"
  | "Employee transfers"
  | "Employee offboarding"
  | "AI operational alerts";

export interface INotification extends Document {
  _id: Types.ObjectId;
  recipientUserId?: Types.ObjectId;
  recipientRole?: string;
  eventKey: string;
  type: NotificationType;
  category: NotificationCategory;
  severity: "Critical" | "High" | "Medium" | "Low";
  title: string;
  message: string;
  entityType: "Exception" | "Task" | "Workflow" | "Approval" | "Employee";
  entityId?: Types.ObjectId;
  actionUrl?: string;
  isRead: boolean;
  escalationLevel: number;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientUserId: { type: Schema.Types.ObjectId, ref: "User" },
    recipientRole: { type: String },
    eventKey: { type: String, required: true, unique: true },
    type: {
      type: String,
      enum: [
        "Critical Exception",
        "Task Overdue",
        "Dependency Blocked",
        "Approval Pending",
        "Task Assigned",
        "Exception Resolved",
        "SLA Breached",
        "Escalation",
      ],
      required: true,
    },
    category: {
      type: String,
      enum: [
        "Approvals",
        "Rejections",
        "Task assignments",
        "Task updates",
        "Workflow updates",
        "Critical exceptions",
        "Escalations",
        "Employee onboarding",
        "Employee transfers",
        "Employee offboarding",
        "AI operational alerts",
      ],
      default: "Critical exceptions",
    },
    severity: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      default: "Medium",
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    entityType: {
      type: String,
      enum: ["Exception", "Task", "Workflow", "Approval", "Employee"],
      required: true,
    },
    entityId: { type: Schema.Types.ObjectId },
    actionUrl: { type: String, default: "/notifications" },
    isRead: { type: Boolean, default: false },
    escalationLevel: { type: Number, default: 0, min: 0, max: 3 },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

NotificationSchema.index({ isRead: 1, createdAt: -1 });
NotificationSchema.index({ recipientUserId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ recipientRole: 1, createdAt: -1 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", NotificationSchema);
