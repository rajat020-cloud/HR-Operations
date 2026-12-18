import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { WorkflowTemplate } from "@/models";
import { requireAuth } from "@/lib/permissions";
import { ensureSeeded } from "@/services/seed-service";

export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;
  await connectDB();
  await ensureSeeded();
  const templates = await WorkflowTemplate.find().sort({ name: 1 }).lean();
  return NextResponse.json({ templates });
}
