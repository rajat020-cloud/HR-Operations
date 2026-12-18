import { GoogleGenAI } from "@google/genai";
import { getEnv } from "./env";

let client: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const key = getEnv().GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 10);
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  if (!client) {
    client = new GoogleGenAI({ apiKey: getEnv().GEMINI_API_KEY });
  }
  return client;
}

export const GEMINI_MODEL = "gemini-2.5-flash";
