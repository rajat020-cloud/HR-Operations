import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { Employee } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { isValidObjectId, invalidIdResponse, parseJsonBody } from "@/lib/api-utils";

const patchEmployeeSchema = z.object({
  name: z.string().min(2).optional(),
  roleTitle: z.string().min(2).optional(),
  status: z.enum(["Pre-Boarding", "Active", "On Leave", "Offboarding", "Exited"]).optional(),
  location: z.string().optional(),
  managerName: z.string().optional(),
  exitDate: z.string().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("employee");

  await connectDB();

  if (session.role === "Employee" && session.employeeId !== id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const employee = await Employee.findById(id).populate("departmentId", "name code").lean();
  if (!employee) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  if (
    session.role === "Department Manager" &&
    session.departmentId &&
    employee.departmentId?._id?.toString() !== session.departmentId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ employee });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return invalidIdResponse("employee");

  const { data: body, error: jsonErr } = await parseJsonBody(req);
  if (jsonErr) return jsonErr;

  const parsed = patchEmployeeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  await connectDB();
  const updateData = {
    ...parsed.data,
    ...(parsed.data.exitDate ? { exitDate: new Date(parsed.data.exitDate) } : {}),
  };

  const employee = await Employee.findByIdAndUpdate(id, updateData, { new: true }).lean();
  if (!employee) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

  return NextResponse.json({ employee });
}
