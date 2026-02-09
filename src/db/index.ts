import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL!;

export const sql = postgres(connectionString);
export const db = drizzle(sql, { schema });

// Ensure pgvector / FTS tables exist (idempotent, runs once per cold start).
// Dynamic import avoids circular dependency (vec.ts imports sql from this file).
import("./vec")
  .then((m) => m.initVectorTables())
  .catch((err) => console.warn("[db] initVectorTables failed:", err.message));
