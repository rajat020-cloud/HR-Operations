import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Workflow } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";
import { runExceptionScan } from "@/services/exception-engine";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(["Admin", "HR Manager"]);
  if (error) return error;

  const { id } = await context.params;
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const activate = body.active !== false;

  const workflow = await Workflow.findById(id);
  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  workflow.status = activate ? "Active" : "Deactivated";
  await workflow.save();

  if (activate) {
    await recalculateWorkflowDependencies(workflow._id);
    await runExceptionScan({ workflowId: id, actorName: session.name });
  }

  const updated = await Workflow.findById(id).lean();
  return NextResponse.json({ workflow: updated });
}
