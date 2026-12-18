import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { addDependencySchema } from "@/lib/validations";
import { addTaskDependency } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  await connectDB();
  const body = await req.json();
  const parsed = addDependencySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  try {
    const dependency = await addTaskDependency(parsed.data);
    await runExceptionScan({ workflowId: parsed.data.workflowId, actorName: session.name });
    return NextResponse.json({ dependency }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add dependency" },
      { status: 400 }
    );
  }
}
