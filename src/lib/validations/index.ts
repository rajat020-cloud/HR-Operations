import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["Admin", "HR Manager", "Department Manager", "Employee"]).optional(),
});

export const createEmployeeSchema = z.object({
  employeeCode: z.string().min(2).optional(),
  name: z.string().min(2),
  email: z.string().email(),
  departmentId: z.string().min(1),
  managerName: z.string().optional(),
  roleTitle: z.string().min(2),
  status: z.enum(["Pre-Boarding", "Active", "On Leave", "Offboarding", "Exited"]).optional(),
  joiningDate: z.string().min(1),
  exitDate: z.string().optional(),
  location: z.string().optional(),
});

export const createWorkflowSchema = z.object({
  title: z.string().min(3),
  category: z.enum([
    "New Employee Onboarding",
    "Recruitment Process",
    "Employee Transfer",
    "Employee Offboarding",
    "Training and Development",
    "Employee Document Verification",
  ]),
  templateId: z.string().optional(),
  employeeId: z.string().optional(),
  departmentId: z.string().min(1),
  ownerName: z.string().optional(),
  priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
  targetDate: z.string().optional(),
  customTasks: z
    .array(
      z.object({
        title: z.string().min(2),
        description: z.string().optional(),
        departmentId: z.string().optional(),
        ownerName: z.string().min(2),
        dueDate: z.string().min(1),
        slaHours: z.number().min(1).optional(),
        isMandatory: z.boolean().optional(),
        dependsOnIndex: z.array(z.number()).optional(),
      })
    )
    .optional(),
});

export const createTaskSchema = z.object({
  workflowId: z.string().min(1),
  employeeId: z.string().optional(),
  departmentId: z.string().min(1),
  ownerName: z.string().min(2),
  title: z.string().min(2),
  description: z.string().optional(),
  priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
  dueDate: z.string().min(1),
  slaHours: z.number().min(1).optional(),
  isMandatory: z.boolean().optional(),
});

export const addDependencySchema = z.object({
  workflowId: z.string().min(1),
  sourceTaskId: z.string().min(1),
  targetTaskId: z.string().min(1),
  dependencyType: z.enum(["blocking", "informational"]).optional(),
});

export const copilotQuerySchema = z.object({
  query: z.string().min(2).max(1000),
});
