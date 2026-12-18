import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type WorkflowCategory =
  | "New Employee Onboarding"
  | "Recruitment Process"
  | "Employee Transfer"
  | "Employee Offboarding"
  | "Training and Development"
  | "Employee Document Verification";

export interface ITemplateTask {
  key: string;
  title: string;
  description: string;
  departmentName: string;
  ownerRole: string;
  dueOffsetDays: number;
  slaHours: number;
  isMandatory: boolean;
  dependsOnKeys: string[];
}

export interface IWorkflowTemplate extends Document {
  _id: Types.ObjectId;
  name: string;
  category: WorkflowCategory;
  description: string;
  defaultSlaHours: number;
  tasks: ITemplateTask[];
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TemplateTaskSchema = new Schema<ITemplateTask>(
  {
    key: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    departmentName: { type: String, required: true },
    ownerRole: { type: String, required: true },
    dueOffsetDays: { type: Number, default: 2 },
    slaHours: { type: Number, default: 48 },
    isMandatory: { type: Boolean, default: true },
    dependsOnKeys: [{ type: String }],
  },
  { _id: false }
);

const WorkflowTemplateSchema = new Schema<IWorkflowTemplate>(
  {
    name: { type: String, required: true, unique: true, trim: true },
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
    description: { type: String, default: "" },
    defaultSlaHours: { type: Number, default: 72 },
    tasks: { type: [TemplateTaskSchema], default: [] },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const WorkflowTemplate: Model<IWorkflowTemplate> =
  mongoose.models.WorkflowTemplate ||
  mongoose.model<IWorkflowTemplate>("WorkflowTemplate", WorkflowTemplateSchema);
