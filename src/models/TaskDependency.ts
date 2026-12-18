import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface ITaskDependency extends Document {
  _id: Types.ObjectId;
  workflowId: Types.ObjectId;
  sourceTaskId: Types.ObjectId; // Prerequisite task
  targetTaskId: Types.ObjectId; // Dependent task waiting on sourceTaskId
  dependencyType: "blocking" | "informational";
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TaskDependencySchema = new Schema<ITaskDependency>(
  {
    workflowId: { type: Schema.Types.ObjectId, ref: "Workflow", required: true },
    sourceTaskId: { type: Schema.Types.ObjectId, ref: "Task", required: true },
    targetTaskId: { type: Schema.Types.ObjectId, ref: "Task", required: true },
    dependencyType: {
      type: String,
      enum: ["blocking", "informational"],
      default: "blocking",
    },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

TaskDependencySchema.index({ workflowId: 1, sourceTaskId: 1, targetTaskId: 1 }, { unique: true });
TaskDependencySchema.index({ sourceTaskId: 1 });
TaskDependencySchema.index({ targetTaskId: 1 });

export const TaskDependency: Model<ITaskDependency> =
  mongoose.models.TaskDependency ||
  mongoose.model<ITaskDependency>("TaskDependency", TaskDependencySchema);
