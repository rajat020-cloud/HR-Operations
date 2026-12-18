import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { PriorityLevel } from "./Workflow";

export type TaskStatus = "Pending" | "In Progress" | "Blocked" | "Completed" | "Overdue";

export interface ITask extends Document {
  _id: Types.ObjectId;
  workflowId: Types.ObjectId;
  employeeId?: Types.ObjectId;
  departmentId: Types.ObjectId;
  ownerId?: Types.ObjectId;
  ownerName: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: PriorityLevel;
  dueDate: Date;
  completedAt?: Date;
  slaHours: number;
  isMandatory: boolean;
  requiresApproval: boolean;
  approvalStatus?: "Not Required" | "Pending" | "Approved" | "Rejected";
  orderIndex: number;
  blockedReason?: string;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TaskSchema = new Schema<ITask>(
  {
    workflowId: { type: Schema.Types.ObjectId, ref: "Workflow", required: true },
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User" },
    ownerName: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    status: {
      type: String,
      enum: ["Pending", "In Progress", "Blocked", "Completed", "Overdue"],
      default: "Pending",
      required: true,
    },
    priority: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      default: "Medium",
    },
    dueDate: { type: Date, required: true },
    completedAt: { type: Date },
    slaHours: { type: Number, default: 48 },
    isMandatory: { type: Boolean, default: true },
    requiresApproval: { type: Boolean, default: false },
    approvalStatus: {
      type: String,
      enum: ["Not Required", "Pending", "Approved", "Rejected"],
      default: "Not Required",
    },
    orderIndex: { type: Number, default: 0 },
    blockedReason: { type: String, default: "" },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

TaskSchema.index({ workflowId: 1, orderIndex: 1 });
TaskSchema.index({ status: 1, dueDate: 1 });
TaskSchema.index({ departmentId: 1, status: 1 });
TaskSchema.index({ employeeId: 1 });

export const Task: Model<ITask> =
  mongoose.models.Task || mongoose.model<ITask>("Task", TaskSchema);
