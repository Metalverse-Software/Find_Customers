import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

/**
 * GET /api/saglik — health check for Docker and uptime monitors. Public, no data.
 * 200 when the database answers. With `?tam=1` the worker must also have been active in the
 * last 10 minutes (for an external uptime monitor); Docker uses the plain form so a stopped
 * worker never restarts the web container. 503 otherwise; the body says which part failed.
 */
export async function GET(request: Request) {
  const full = new URL(request.url).searchParams.get("tam") === "1";
  await connection();
  const started = Date.now();
  let database = false;
  let worker: boolean | null = null;
  try {
    await db.execute(sql`select 1`);
    database = true;
    // pg-boss records when it last checked schedules (cron_on); only the worker runs the scheduler.
    const r = await db.execute<{ age: number | null }>(
      sql`select extract(epoch from (now() - cron_on))::int as age from pgboss.version limit 1`,
    );
    const age = r.rows[0]?.age;
    worker = age === null || age === undefined ? null : age < 600;
  } catch {
    // pgboss schema may not exist yet on a fresh install (worker not started): report worker unknown.
  }
  const ok = database && (!full || worker !== false);
  return Response.json(
    { ok, database, worker, ms: Date.now() - started },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
