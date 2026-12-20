// Data retention: per-workspace periods (days) and the cleanup that applies them.
// The worker runs `runCleanup()` once a day (see src/worker/index.ts).
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { csvImports, exportsLog, organization, searchRunEvents, searchRuns, sourceRecords, workspaceSettings } from "@/db/schema";

import { RETENTION_DEFAULTS, type RetentionSettings } from "./labels";
export { RETENTION_DEFAULTS, RETENTION_FIELDS, sanitizeRetention, type RetentionSettings } from "./labels";

export async function getRetention(workspaceId: string, db: Db = defaultDb): Promise<RetentionSettings> {
  const [row] = await db.select().from(workspaceSettings).where(eq(workspaceSettings.workspaceId, workspaceId)).limit(1);
  return row
    ? { rejectedRecordDays: row.rejectedRecordDays, runEventDays: row.runEventDays, exportLogDays: row.exportLogDays, csvImportDays: row.csvImportDays }
    : RETENTION_DEFAULTS;
}

export async function saveRetention(workspaceId: string, s: RetentionSettings, userId: string | null, db: Db = defaultDb) {
  await db
    .insert(workspaceSettings)
    .values({ workspaceId, ...s, updatedBy: userId })
    .onConflictDoUpdate({ target: workspaceSettings.workspaceId, set: { ...s, updatedBy: userId, updatedAt: new Date() } });
}

export type CleanupResult = { rejectedRecords: number; runEvents: number; exportLogs: number; csvImports: number };

const daysAgo = (days: number, now: Date) => new Date(now.getTime() - days * 86_400_000);

/** Deletes data older than each workspace's retention periods. Safe to run repeatedly. */
export async function runCleanup(now = new Date(), db: Db = defaultDb, onlyWorkspace?: string): Promise<CleanupResult> {
  const total: CleanupResult = { rejectedRecords: 0, runEvents: 0, exportLogs: 0, csvImports: 0 };
  const workspaces = await db
    .select({ id: organization.id })
    .from(organization)
    .where(onlyWorkspace ? eq(organization.id, onlyWorkspace) : sql`true`);
  for (const { id } of workspaces) {
    const r = await getRetention(id, db);
    const rec = await db
      .delete(sourceRecords)
      .where(and(eq(sourceRecords.workspaceId, id), eq(sourceRecords.status, "rejected"), lt(sourceRecords.collectedAt, daysAgo(r.rejectedRecordDays, now))))
      .returning({ id: sourceRecords.id });
    const runIds = db.select({ id: searchRuns.id }).from(searchRuns).where(eq(searchRuns.workspaceId, id));
    const ev = await db
      .delete(searchRunEvents)
      .where(and(inArray(searchRunEvents.runId, runIds), lt(searchRunEvents.createdAt, daysAgo(r.runEventDays, now))))
      .returning({ id: searchRunEvents.id });
    const ex = await db
      .delete(exportsLog)
      .where(and(eq(exportsLog.workspaceId, id), lt(exportsLog.createdAt, daysAgo(r.exportLogDays, now))))
      .returning({ id: exportsLog.id });
    const csv = await db
      .delete(csvImports)
      .where(and(eq(csvImports.workspaceId, id), lt(csvImports.createdAt, daysAgo(r.csvImportDays, now))))
      .returning({ id: csvImports.id });
    total.rejectedRecords += rec.length;
    total.runEvents += ev.length;
    total.exportLogs += ex.length;
    total.csvImports += csv.length;
  }
  return total;
}
