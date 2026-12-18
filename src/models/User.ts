import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type UserRole = "Admin" | "HR Manager" | "Department Manager" | "Employee";

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  departmentId?: Types.ObjectId;
  employeeId?: Types.ObjectId;
  isActive: boolean;
  isDemoData: boolean;
  resetTokenHash?: string;
  resetTokenExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ["Admin", "HR Manager", "Department Manager", "Employee"],
      default: "Employee",
      required: true,
    },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
    isActive: { type: Boolean, default: true },
    isDemoData: { type: Boolean, default: false },
    resetTokenHash: { type: String },
    resetTokenExpiresAt: { type: Date },
  },
  { timestamps: true }
);

UserSchema.index({ role: 1 });
UserSchema.index({ departmentId: 1 });

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
