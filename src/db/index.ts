import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };

const globalForDb = globalThis as unknown as { pool?: Pool; db?: Db };

/**
 * The pool is created on first use, not on import. `next build` imports server modules to
 * collect page data, and the Docker build has no DATABASE_URL (secrets only exist at run time).
 */
export function getPool(): Pool {
  if (!globalForDb.pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL tanımlı değil");
    globalForDb.pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return globalForDb.pool;
}

function getDb(): Db {
  globalForDb.db ??= drizzle(getPool(), { schema });
  return globalForDb.db;
}

/** Drizzle client. Safe to import anywhere; connects on the first query. */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
  has(_target, prop) {
    return Reflect.has(getDb(), prop);
  },
});
