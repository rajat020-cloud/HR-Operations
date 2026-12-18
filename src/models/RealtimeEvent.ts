import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type RealtimeEventType =
  | "APPROVAL_CREATED"
  | "APPROVAL_APPROVED"
  | "APPROVAL_REJECTED"
  | "TASK_CREATED"
  | "TASK_ASSIGNED"
  | "TASK_COMPLETED"
  | "TASK_BLOCKED"
  | "TASK_UNBLOCKED"
  | "WORKFLOW_UPDATED"
  | "EXCEPTION_CREATED"
  | "EXCEPTION_ASSIGNED"
  | "EXCEPTION_RESOLVED"
  | "EMPLOYEE_CREATED"
  | "EMPLOYEE_UPDATED"
  | "DOCUMENT_VERIFIED"
  | "NOTIFICATION_CREATED"
  | "USER_PERMISSIONS_UPDATED";

export interface IRealtimeEvent extends Document {
  _id: Types.ObjectId;
  eventId: string;
  type: RealtimeEventType;
  actorUserId?: string;
  entityId: string;
  entityType: "Approval" | "Task" | "Workflow" | "Exception" | "Employee" | "Notification" | "User";
  affectedUserIds: string[];
  affectedRoles: string[];
  affectedDepartmentId?: string;
  summaryFields: Record<string, string | number | boolean>;
  createdAt: Date;
}

const RealtimeEventSchema = new Schema<IRealtimeEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    type: {
      type: String,
      enum: [
        "APPROVAL_CREATED",
        "APPROVAL_APPROVED",
        "APPROVAL_REJECTED",
        "TASK_CREATED",
        "TASK_ASSIGNED",
        "TASK_COMPLETED",
        "TASK_BLOCKED",
        "TASK_UNBLOCKED",
        "WORKFLOW_UPDATED",
        "EXCEPTION_CREATED",
        "EXCEPTION_ASSIGNED",
        "EXCEPTION_RESOLVED",
        "EMPLOYEE_CREATED",
        "EMPLOYEE_UPDATED",
        "DOCUMENT_VERIFIED",
        "NOTIFICATION_CREATED",
        "USER_PERMISSIONS_UPDATED",
      ],
      required: true,
    },
    actorUserId: { type: String },
    entityId: { type: String, required: true },
    entityType: {
      type: String,
      enum: ["Approval", "Task", "Workflow", "Exception", "Employee", "Notification", "User"],
      required: true,
    },
    affectedUserIds: [{ type: String }],
    affectedRoles: [{ type: String }],
    affectedDepartmentId: { type: String },
    summaryFields: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

RealtimeEventSchema.index({ createdAt: -1 });
RealtimeEventSchema.index({ affectedUserIds: 1, createdAt: -1 });
RealtimeEventSchema.index({ affectedRoles: 1, createdAt: -1 });

export const RealtimeEvent: Model<IRealtimeEvent> =
  mongoose.models.RealtimeEvent ||
  mongoose.model<IRealtimeEvent>("RealtimeEvent", RealtimeEventSchema);
