// Job queue (pg-boss on the same PostgreSQL). Kept behind two functions so it can be replaced.
import { PgBoss } from "pg-boss";

export const SEARCH_QUEUE = "search-run";
export const CLEANUP_QUEUE = "retention-cleanup";

const globalForBoss = globalThis as unknown as { boss?: Promise<PgBoss> };

/**
 * Lazily started pg-boss client. The web app only sends jobs (no maintenance or scheduling);
 * the worker process (src/worker/index.ts) runs them.
 */
export function getBoss(role: "sender" | "worker" = "sender"): Promise<PgBoss> {
  globalForBoss.boss ??= (async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL tanımlı değil");
    const boss = new PgBoss({
      connectionString: process.env.DATABASE_URL,
      ...(role === "sender" ? { supervise: false, schedule: false } : {}),
    });
    boss.on("error", (err) => console.error("[kuyruk]", err instanceof Error ? err.message : err));
    await boss.start();
    if (!(await boss.getQueue(SEARCH_QUEUE))) {
      await boss.createQueue(SEARCH_QUEUE, { retryLimit: 2, retryDelay: 15, retryBackoff: true, expireInSeconds: 60 * 60 });
    }
    return boss;
  })().catch((err) => {
    globalForBoss.boss = undefined;
    throw err;
  });
  return globalForBoss.boss;
}

export async function enqueueRun(runId: string): Promise<void> {
  const boss = await getBoss();
  await boss.send(SEARCH_QUEUE, { runId }, { singletonKey: runId });
}
