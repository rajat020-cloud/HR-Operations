import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";

export function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id) && new mongoose.Types.ObjectId(id).toString() === id;
}

export async function parseJsonBody<T = Record<string, unknown>>(
  req: NextRequest
): Promise<{ data: T; error: null } | { data: null; error: NextResponse }> {
  try {
    const data = (await req.json()) as T;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return {
        data: null,
        error: NextResponse.json(
          { success: false, error: "Request body must be a JSON object", code: "INVALID_PAYLOAD" },
          { status: 400 }
        ),
      };
    }
    return { data, error: null };
  } catch {
    return {
      data: null,
      error: NextResponse.json(
        { success: false, error: "Malformed JSON payload", code: "INVALID_JSON" },
        { status: 400 }
      ),
    };
  }
}

export function invalidIdResponse(entity = "resource") {
  return NextResponse.json(
    { success: false, error: `Invalid ${entity} ID format`, code: "INVALID_ID" },
    { status: 400 }
  );
}
