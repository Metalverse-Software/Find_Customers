// Background worker: runs search jobs from the queue. Start with `pnpm worker`.
import { config } from "dotenv";

config({ path: process.env.DOTENV_PATH ?? ".env" });

async function main() {
  const { getBoss, SEARCH_QUEUE, CLEANUP_QUEUE } = await import("@/modules/runs/queue");
  const { executeRun } = await import("@/modules/runs/runner");
  const concurrency = Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 2));
  const boss = await getBoss("worker");

  await boss.work<{ runId: string }>(SEARCH_QUEUE, { batchSize: 1, localConcurrency: concurrency }, async ([job]) => {
    const started = Date.now();
    const status = await executeRun(job.data.runId);
    console.log(`[işçi] arama ${job.data.runId}: ${status ?? "bulunamadı"} (${Math.round((Date.now() - started) / 1000)} sn)`);
  });
  // Daily data retention cleanup (03:30 Istanbul time).
  const { runCleanup } = await import("@/modules/compliance/retention");
  if (!(await boss.getQueue(CLEANUP_QUEUE))) await boss.createQueue(CLEANUP_QUEUE, { retryLimit: 1 });
  await boss.schedule(CLEANUP_QUEUE, "30 3 * * *", {}, { tz: "Europe/Istanbul" });
  await boss.work(CLEANUP_QUEUE, async () => {
    const r = await runCleanup();
    console.log(
      `[işçi] saklama temizliği: ${r.rejectedRecords} elenen kayıt, ${r.runEvents} olay, ${r.exportLogs} dışa aktarım kaydı, ${r.csvImports} CSV listesi silindi`,
    );
  });

  console.log(`[işçi] hazır; aynı anda en fazla ${concurrency} arama çalıştırılır.`);

  const shutdown = async (signal: string) => {
    console.log(`[işçi] ${signal} alındı, çalışan işler bitince kapanıyor…`);
    await boss.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("[işçi] başlatılamadı:", err instanceof Error ? err.message : err);
  process.exit(1);
});
