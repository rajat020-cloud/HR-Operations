import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { WorkflowCategory } from "./WorkflowTemplate";

export type WorkflowStatus = "Draft" | "Active" | "At Risk" | "Completed" | "Deactivated";
export type PriorityLevel = "Critical" | "High" | "Medium" | "Low";

export interface IWorkflow extends Document {
  _id: Types.ObjectId;
  title: string;
  category: WorkflowCategory;
  templateId?: Types.ObjectId;
  employeeId?: Types.ObjectId;
  departmentId: Types.ObjectId;
  ownerId?: Types.ObjectId;
  ownerName: string;
  status: WorkflowStatus;
  priority: PriorityLevel;
  startDate: Date;
  targetDate: Date;
  completedAt?: Date;
  slaHours: number;
  progress: number;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const WorkflowSchema = new Schema<IWorkflow>(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: [
        "New Employee Onboarding",
        "Recruitment Process",
        "Employee Transfer",
        "Employee Offboarding",
        "Training and Development",
        "Employee Document Verification",
      ],
      required: true,
    },
    templateId: { type: Schema.Types.ObjectId, ref: "WorkflowTemplate" },
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User" },
    ownerName: { type: String, default: "HR Operations" },
    status: {
      type: String,
      enum: ["Draft", "Active", "At Risk", "Completed", "Deactivated"],
      default: "Active",
      required: true,
    },
    priority: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      default: "Medium",
    },
    startDate: { type: Date, default: Date.now },
    targetDate: { type: Date, required: true },
    completedAt: { type: Date },
    slaHours: { type: Number, default: 72 },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

WorkflowSchema.index({ status: 1, category: 1 });
WorkflowSchema.index({ employeeId: 1 });
WorkflowSchema.index({ departmentId: 1 });

export const Workflow: Model<IWorkflow> =
  mongoose.models.Workflow || mongoose.model<IWorkflow>("Workflow", WorkflowSchema);
