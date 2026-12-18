import { z } from "zod";

const envSchema = z.object({
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/peopleops-sentinel"),
  ALLOW_MEMORY_DB: z.string().optional().default("false"),
  GEMINI_API_KEY: z.string().optional().default(""),
  AUTH_SECRET: z
    .string()
    .min(16)
    .default("peopleops-sentinel-dev-secret-key-change-in-prod-2026"),
  NEXTAUTH_URL: z.string().optional().default("http://localhost:3000"),
});

export type EnvConfig = z.infer<typeof envSchema>;

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse({
    MONGODB_URI: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/peopleops-sentinel",
    ALLOW_MEMORY_DB: process.env.ALLOW_MEMORY_DB || "false",
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
    AUTH_SECRET:
      process.env.AUTH_SECRET || "peopleops-sentinel-dev-secret-key-change-in-prod-2026",
    NEXTAUTH_URL: process.env.NEXTAUTH_URL || "http://localhost:3000",
  });

  if (!parsed.success) {
    console.error("Environment validation error:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
