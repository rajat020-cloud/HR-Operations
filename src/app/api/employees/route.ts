import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Employee, AuditLog } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { createEmployeeSchema } from "@/lib/validations";
import { ensureSeeded } from "@/services/seed-service";
import { publishRealtimeEvent } from "@/services/realtime-engine";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const filter: Record<string, unknown> = {};
  if (session.role === "Employee" && session.employeeId) {
    filter._id = session.employeeId;
  } else if (session.role === "Department Manager" && session.departmentId) {
    filter.departmentId = session.departmentId;
  }

  const search = req.nextUrl.searchParams.get("search");
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { employeeCode: { $regex: search, $options: "i" } },
    ];
  }

  const employees = await Employee.find(filter)
    .populate("departmentId", "name code")
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ employees });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  await connectDB();
  const body = await req.json();
  const parsed = createEmployeeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const code =
    parsed.data.employeeCode ||
    `EMP-${Math.floor(2100 + Math.random() * 7800)}`;

  const employee = await Employee.create({
    ...parsed.data,
    employeeCode: code,
    joiningDate: new Date(parsed.data.joiningDate),
    exitDate: parsed.data.exitDate ? new Date(parsed.data.exitDate) : undefined,
  });

  await AuditLog.create({
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: "CREATE_EMPLOYEE",
    entityType: "Employee",
    entityId: employee._id.toString(),
    newState: { name: employee.name, roleTitle: employee.roleTitle },
  });

  await publishRealtimeEvent({
    type: "EMPLOYEE_CREATED",
    actorUserId: session.userId,
    entityId: employee._id.toString(),
    entityType: "Employee",
    affectedRoles: ["Admin", "HR Manager", "Department Manager"],
    affectedDepartmentId: employee.departmentId.toString(),
    summaryFields: { name: employee.name, roleTitle: employee.roleTitle },
  });

  return NextResponse.json({ employee }, { status: 201 });
}
