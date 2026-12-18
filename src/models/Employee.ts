import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type EmployeeStatus = "Pre-Boarding" | "Active" | "On Leave" | "Offboarding" | "Exited";

export interface IEmployee extends Document {
  _id: Types.ObjectId;
  employeeCode: string;
  name: string;
  email: string;
  departmentId: Types.ObjectId;
  managerId?: Types.ObjectId;
  managerName?: string;
  roleTitle: string;
  status: EmployeeStatus;
  joiningDate: Date;
  exitDate?: Date;
  location: string;
  isDemoData: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const EmployeeSchema = new Schema<IEmployee>(
  {
    employeeCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    managerId: { type: Schema.Types.ObjectId, ref: "Employee" },
    managerName: { type: String, default: "" },
    roleTitle: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Pre-Boarding", "Active", "On Leave", "Offboarding", "Exited"],
      default: "Pre-Boarding",
      required: true,
    },
    joiningDate: { type: Date, required: true },
    exitDate: { type: Date },
    location: { type: String, default: "Bengaluru / Hybrid" },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

EmployeeSchema.index({ departmentId: 1, status: 1 });
EmployeeSchema.index({ joiningDate: 1 });

export const Employee: Model<IEmployee> =
  mongoose.models.Employee || mongoose.model<IEmployee>("Employee", EmployeeSchema);
