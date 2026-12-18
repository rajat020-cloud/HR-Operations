import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";
export type ApprovalActionType =
  | "Escalate"
  | "Reassign"
  | "SLA Override"
  | "Access Provisioning"
  | "Workflow Override";

export interface IApproval extends Document {
  _id: Types.ObjectId;
  exceptionId?: Types.ObjectId;
  workflowId?: Types.ObjectId;
  requestedById?: Types.ObjectId;
  requestedByName: string;
  approverRole: "Admin" | "HR Manager" | "Department Manager";
  approverId?: Types.ObjectId;
  approverName?: string;
  actionType: ApprovalActionType;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  decisionNote?: string;
  decidedAt?: Date;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ApprovalSchema = new Schema<IApproval>(
  {
    exceptionId: { type: Schema.Types.ObjectId, ref: "Exception" },
    workflowId: { type: Schema.Types.ObjectId, ref: "Workflow" },
    requestedById: { type: Schema.Types.ObjectId, ref: "User" },
    requestedByName: { type: String, required: true },
    approverRole: {
      type: String,
      enum: ["Admin", "HR Manager", "Department Manager"],
      default: "HR Manager",
      required: true,
    },
    approverId: { type: Schema.Types.ObjectId, ref: "User" },
    approverName: { type: String },
    actionType: {
      type: String,
      enum: ["Escalate", "Reassign", "SLA Override", "Access Provisioning", "Workflow Override"],
      required: true,
    },
    title: { type: String, required: true },
    description: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      required: true,
    },
    decisionNote: { type: String },
    decidedAt: { type: Date },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ApprovalSchema.index({ status: 1, createdAt: -1 });
ApprovalSchema.index({ exceptionId: 1 });

export const Approval: Model<IApproval> =
  mongoose.models.Approval || mongoose.model<IApproval>("Approval", ApprovalSchema);
