import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IDepartment extends Document {
  _id: Types.ObjectId;
  name: string;
  code: string;
  headName: string;
  headEmail: string;
  headUserId?: Types.ObjectId;
  description?: string;
  slaDefaultHours: number;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DepartmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    headName: { type: String, required: true, trim: true },
    headEmail: { type: String, required: true, lowercase: true, trim: true },
    headUserId: { type: Schema.Types.ObjectId, ref: "User" },
    description: { type: String, default: "" },
    slaDefaultHours: { type: Number, default: 48, min: 1 },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Department: Model<IDepartment> =
  mongoose.models.Department || mongoose.model<IDepartment>("Department", DepartmentSchema);
