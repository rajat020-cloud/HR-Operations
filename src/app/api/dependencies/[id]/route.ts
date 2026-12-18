import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/permissions";
import { removeTaskDependency } from "@/services/dependency-engine";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth(["Admin", "HR Manager", "Department Manager"]);
  if (error) return error;

  const { id } = await context.params;
  await connectDB();

  try {
    await removeTaskDependency(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Dependency not found" },
      { status: 404 }
    );
  }
}
