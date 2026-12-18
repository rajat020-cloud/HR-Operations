import mongoose from "mongoose";
import { getEnv } from "./env";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  memoryServer: unknown | null;
  isMemoryDb: boolean;
}

declare global {
  var __mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.__mongooseCache ?? {
  conn: null,
  promise: null,
  memoryServer: null,
  isMemoryDb: false,
};

global.__mongooseCache = cached;

export function isUsingMemoryDb(): boolean {
  return cached.isMemoryDb;
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const env = getEnv();
    const opts = {
      bufferCommands: false,
      serverSelectionTimeoutMS: 3000,
    };

    cached.promise = (async () => {
      try {
        if (env.MONGODB_URI.startsWith("memory://")) {
          throw new Error("Explicit memory:// URI requested");
        }
        const conn = await mongoose.connect(env.MONGODB_URI, opts);
        cached.isMemoryDb = false;
        return conn;
      } catch (err) {
        if (env.ALLOW_MEMORY_DB === "true" || process.env.NODE_ENV === "test") {
          console.warn(
            "[MongoDB] Primary connection unavailable, starting in-memory MongoDB for local dev/test:",
            err instanceof Error ? err.message : String(err)
          );
          const { MongoMemoryServer } = await import("mongodb-memory-server");
          if (!cached.memoryServer) {
            cached.memoryServer = await MongoMemoryServer.create();
          }
          const memServer = cached.memoryServer as { getUri: () => string };
          const memUri = memServer.getUri();
          const conn = await mongoose.connect(memUri, { bufferCommands: false });
          cached.isMemoryDb = true;
          return conn;
        }
        throw err;
      }
    })();
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}
