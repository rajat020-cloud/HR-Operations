import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IRecommendedAction {
  action: string;
  priority: "Critical" | "High" | "Medium" | "Low";
  requiresApproval: boolean;
}

export interface IAIAnalysis extends Document {
  _id: Types.ObjectId;
  exceptionId: Types.ObjectId;
  source: "gemini" | "deterministic-fallback";
  modelName: string;
  rootCause: string;
  explanation: string;
  businessImpact: string;
  riskLevel: "Critical" | "High" | "Medium" | "Low";
  affectedTasks: string[];
  recommendedActions: IRecommendedAction[];
  preventionSuggestion: string;
  createdAt: Date;
  updatedAt: Date;
}

const RecommendedActionSchema = new Schema<IRecommendedAction>(
  {
    action: { type: String, required: true },
    priority: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      default: "Medium",
    },
    requiresApproval: { type: Boolean, default: true },
  },
  { _id: false }
);

const AIAnalysisSchema = new Schema<IAIAnalysis>(
  {
    exceptionId: { type: Schema.Types.ObjectId, ref: "Exception", required: true },
    source: {
      type: String,
      enum: ["gemini", "deterministic-fallback"],
      required: true,
    },
    modelName: { type: String, required: true },
    rootCause: { type: String, required: true },
    explanation: { type: String, required: true },
    businessImpact: { type: String, required: true },
    riskLevel: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      required: true,
    },
    affectedTasks: [{ type: String }],
    recommendedActions: { type: [RecommendedActionSchema], default: [] },
    preventionSuggestion: { type: String, required: true },
  },
  { timestamps: true }
);

AIAnalysisSchema.index({ exceptionId: 1, createdAt: -1 });

export const AIAnalysis: Model<IAIAnalysis> =
  mongoose.models.AIAnalysis || mongoose.model<IAIAnalysis>("AIAnalysis", AIAnalysisSchema);
