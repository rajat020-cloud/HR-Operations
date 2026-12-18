import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Exception } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";
import { isValidObjectId } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  await ensureSeeded();

  const filter: Record<string, unknown> = {};
  if (session.role === "Department Manager") {
    if (!session.departmentId) {
      return NextResponse.json({ exceptions: [], pagination: { page: 1, limit: 15, total: 0, pages: 1 } });
    }
    filter.responsibleDepartmentId = session.departmentId;
  }

  const status = req.nextUrl.searchParams.get("status");
  const severity = req.nextUrl.searchParams.get("severity");
  const category = req.nextUrl.searchParams.get("category");
  const departmentId = req.nextUrl.searchParams.get("departmentId");
  const search = req.nextUrl.searchParams.get("search");
  const sortBy = req.nextUrl.searchParams.get("sort") || "riskScore";

  if (status && status !== "All") {
    if (status === "Unresolved") {
      filter.status = { $in: ["Open", "Investigating", "Action Required", "Awaiting Approval"] };
    } else {
      filter.status = status;
    }
  }
  if (severity && severity !== "All") filter.severity = severity;
  if (category && category !== "All") filter.category = category;
  if (departmentId && departmentId !== "All" && isValidObjectId(departmentId)) {
    filter.responsibleDepartmentId = departmentId;
  }
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { exceptionCode: { $regex: search, $options: "i" } },
      { rootCause: { $regex: search, $options: "i" } },
    ];
  }

  const sortOrder: Record<string, 1 | -1> =
    sortBy === "dueDate"
      ? { dueDate: 1, riskScore: -1 }
      : sortBy === "detectedAt"
        ? { detectedAt: -1 }
        : { riskScore: -1, detectedAt: -1 };

  const page = Math.max(1, parseInt(req.nextUrl.searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(req.nextUrl.searchParams.get("limit") || "15", 10)));

  const [exceptions, total] = await Promise.all([
    Exception.find(filter)
      .sort(sortOrder)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("affectedEmployeeId", "name roleTitle joiningDate")
      .populate("affectedWorkflowId", "title category status")
      .populate("responsibleDepartmentId", "name code headName")
      .populate("relatedTaskIds", "title status dueDate ownerName")
      .populate("blockedTaskIds", "title status blockedReason")
      .lean(),
    Exception.countDocuments(filter),
  ]);

  return NextResponse.json({
    exceptions,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
}
