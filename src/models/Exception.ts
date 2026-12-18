import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type ExceptionCategory =
  | "Onboarding delays"
  | "Recruitment bottlenecks"
  | "Interview feedback delays"
  | "Approval delays"
  | "Employee transfer delays"
  | "Offboarding gaps"
  | "Missing documentation"
  | "Training completion delays"
  | "IT access provisioning delays"
  | "SLA violations";

export type ExceptionSeverity = "Critical" | "High" | "Medium" | "Low";

export type ExceptionStatus =
  | "Open"
  | "Investigating"
  | "Action Required"
  | "Awaiting Approval"
  | "Resolved"
  | "Dismissed";

export interface IResolutionHistoryEntry {
  action: string;
  actorId?: Types.ObjectId;
  actorName: string;
  previousStatus?: ExceptionStatus;
  newStatus?: ExceptionStatus;
  note: string;
  timestamp: Date;
}

export interface IRiskBreakdown {
  businessImpact: number;
  deadlineProximity: number;
  blockedDependenciesCount: number;
  workflowCriticality: number;
  slaBreached: boolean;
  weights: {
    businessImpact: number;
    deadlineProximity: number;
    blockedDependencies: number;
    workflowCriticality: number;
    slaBreach: number;
  };
}

export interface IException extends Document {
  _id: Types.ObjectId;
  exceptionCode: string;
  fingerprint: string;
  title: string;
  description: string;
  category: ExceptionCategory;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  riskScore: number;
  riskBreakdown: IRiskBreakdown;
  rootCause: string;
  rootBlockerTaskId?: Types.ObjectId;
  affectedWorkflowId?: Types.ObjectId;
  affectedEmployeeId?: Types.ObjectId;
  responsibleDepartmentId?: Types.ObjectId;
  responsibleOwnerId?: Types.ObjectId;
  responsibleOwnerName: string;
  detectedAt: Date;
  dueDate?: Date;
  relatedTaskIds: Types.ObjectId[];
  blockedTaskIds: Types.ObjectId[];
  recommendedResolution: string;
  resolutionNotes?: string;
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  resolutionHistory: IResolutionHistoryEntry[];
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ResolutionHistorySchema = new Schema<IResolutionHistoryEntry>(
  {
    action: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, required: true },
    previousStatus: { type: String },
    newStatus: { type: String },
    note: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ExceptionSchema = new Schema<IException>(
  {
    exceptionCode: { type: String, required: true, unique: true },
    fingerprint: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: {
      type: String,
      enum: [
        "Onboarding delays",
        "Recruitment bottlenecks",
        "Interview feedback delays",
        "Approval delays",
        "Employee transfer delays",
        "Offboarding gaps",
        "Missing documentation",
        "Training completion delays",
        "IT access provisioning delays",
        "SLA violations",
      ],
      required: true,
    },
    severity: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      required: true,
    },
    status: {
      type: String,
      enum: [
        "Open",
        "Investigating",
        "Action Required",
        "Awaiting Approval",
        "Resolved",
        "Dismissed",
      ],
      default: "Open",
      required: true,
    },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    riskBreakdown: {
      type: Schema.Types.Mixed,
      required: true,
    },
    rootCause: { type: String, required: true },
    rootBlockerTaskId: { type: Schema.Types.ObjectId, ref: "Task" },
    affectedWorkflowId: { type: Schema.Types.ObjectId, ref: "Workflow" },
    affectedEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
    responsibleDepartmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    responsibleOwnerId: { type: Schema.Types.ObjectId, ref: "User" },
    responsibleOwnerName: { type: String, default: "HR Operations" },
    detectedAt: { type: Date, default: Date.now },
    dueDate: { type: Date },
    relatedTaskIds: [{ type: Schema.Types.ObjectId, ref: "Task" }],
    blockedTaskIds: [{ type: Schema.Types.ObjectId, ref: "Task" }],
    recommendedResolution: { type: String, required: true },
    resolutionNotes: { type: String },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolutionHistory: { type: [ResolutionHistorySchema], default: [] },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ExceptionSchema.index({ fingerprint: 1, status: 1 });
ExceptionSchema.index({ status: 1, riskScore: -1 });
ExceptionSchema.index({ category: 1, severity: 1 });
ExceptionSchema.index({ responsibleDepartmentId: 1 });

export const Exception: Model<IException> =
  mongoose.models.Exception || mongoose.model<IException>("Exception", ExceptionSchema);
