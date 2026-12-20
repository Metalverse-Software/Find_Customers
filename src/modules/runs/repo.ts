// Data access for search runs. No "server-only" here: the background worker uses it too.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db as defaultDb, type Db } from "@/db";
import { providerSettings, searchProfiles, searchRunEvents, searchRuns, sourceRecords, user } from "@/db/schema";
import type { SearchCriteria } from "@/modules/search/criteria";
import { ACTIVE_STATUSES } from "./status";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RunRow = typeof searchRuns.$inferSelect;

export async function createRun(
  input: { workspaceId: string; profileId: string | null; profileName: string; criteria: SearchCriteria; userId: string; isDemo: boolean },
  db: Db = defaultDb,
): Promise<string> {
  const [row] = await db
    .insert(searchRuns)
    .values({
      workspaceId: input.workspaceId,
      profileId: input.profileId,
      profileName: input.profileName,
      criteria: input.criteria,
      sources: input.criteria.sources,
      isDemo: input.isDemo,
      startedBy: input.userId,
    })
    .returning({ id: searchRuns.id });
  return row.id;
}

export async function getRunById(id: string, db: Db = defaultDb): Promise<RunRow | null> {
  if (!UUID_RE.test(id)) return null;
  const [row] = await db.select().from(searchRuns).where(eq(searchRuns.id, id)).limit(1);
  return row ?? null;
}

const starter = alias(user, "starter");

export async function getRun(workspaceId: string, id: string, db: Db = defaultDb) {
  if (!UUID_RE.test(id)) return null;
  const [row] = await db
    .select({ run: searchRuns, startedByName: starter.name })
    .from(searchRuns)
    .leftJoin(starter, eq(starter.id, searchRuns.startedBy))
    .where(and(eq(searchRuns.workspaceId, workspaceId), eq(searchRuns.id, id)))
    .limit(1);
  return row ? { ...row.run, startedByName: row.startedByName } : null;
}

export async function listRuns(workspaceId: string, limit = 100, db: Db = defaultDb) {
  const rows = await db
    .select({ run: searchRuns, startedByName: starter.name })
    .from(searchRuns)
    .leftJoin(starter, eq(starter.id, searchRuns.startedBy))
    .where(eq(searchRuns.workspaceId, workspaceId))
    .orderBy(desc(searchRuns.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r.run, startedByName: r.startedByName }));
}

export async function countActiveRuns(workspaceId: string, db: Db = defaultDb): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(searchRuns)
    .where(and(eq(searchRuns.workspaceId, workspaceId), inArray(searchRuns.status, ACTIVE_STATUSES)));
  return row?.n ?? 0;
}

export async function countRunsSince(workspaceId: string, since: Date, db: Db = defaultDb): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(searchRuns)
    .where(and(eq(searchRuns.workspaceId, workspaceId), gte(searchRuns.createdAt, since)));
  return row?.n ?? 0;
}

export async function listRunEvents(runId: string, db: Db = defaultDb) {
  return db.select().from(searchRunEvents).where(eq(searchRunEvents.runId, runId)).orderBy(searchRunEvents.createdAt).limit(500);
}

export async function listRunRecords(workspaceId: string, runId: string, status: "accepted" | "rejected" | null, limit = 200, db: Db = defaultDb) {
  const where = status
    ? and(eq(sourceRecords.workspaceId, workspaceId), eq(sourceRecords.runId, runId), eq(sourceRecords.status, status))
    : and(eq(sourceRecords.workspaceId, workspaceId), eq(sourceRecords.runId, runId));
  return db.select().from(sourceRecords).where(where).orderBy(sourceRecords.collectedAt).limit(limit);
}

/** Marks a cancel request. A queued run is cancelled at once; a running one stops after its current page. */
export async function requestCancel(workspaceId: string, id: string, db: Db = defaultDb): Promise<"cancelled" | "requested" | "not_active"> {
  const [queued] = await db
    .update(searchRuns)
    .set({ status: "cancelled", cancelRequested: true, finishedAt: new Date() })
    .where(and(eq(searchRuns.workspaceId, workspaceId), eq(searchRuns.id, id), eq(searchRuns.status, "queued")))
    .returning({ id: searchRuns.id });
  if (queued) return "cancelled";
  const [running] = await db
    .update(searchRuns)
    .set({ cancelRequested: true })
    .where(and(eq(searchRuns.workspaceId, workspaceId), eq(searchRuns.id, id), eq(searchRuns.status, "running")))
    .returning({ id: searchRuns.id });
  return running ? "requested" : "not_active";
}

export async function addEvent(runId: string, level: "info" | "warning" | "error", message: string, providerKey: string | null = null, db: Db = defaultDb) {
  await db.insert(searchRunEvents).values({ runId, level, message, providerKey });
  if (level !== "info") {
    await db
      .update(searchRuns)
      .set(level === "warning" ? { warnings: sql`${searchRuns.warnings} + 1` } : { errors: sql`${searchRuns.errors} + 1` })
      .where(eq(searchRuns.id, runId));
  }
}

export async function touchProfileLastRun(profileId: string | null, at: Date, db: Db = defaultDb) {
  if (!profileId) return;
  await db.update(searchProfiles).set({ lastRunAt: at }).where(eq(searchProfiles.id, profileId));
}

export async function disabledProviderKeys(workspaceId: string, db: Db = defaultDb): Promise<string[]> {
  const rows = await db
    .select({ key: providerSettings.providerKey })
    .from(providerSettings)
    .where(and(eq(providerSettings.workspaceId, workspaceId), eq(providerSettings.enabled, false)));
  return rows.map((r) => r.key);
}

export async function listProviderSettings(workspaceId: string, db: Db = defaultDb) {
  return db.select().from(providerSettings).where(eq(providerSettings.workspaceId, workspaceId));
}

export async function upsertProviderSetting(
  workspaceId: string,
  providerKey: string,
  values: Partial<Pick<typeof providerSettings.$inferInsert, "enabled" | "lastCheckAt" | "lastCheckOk" | "lastCheckMessage">>,
  db: Db = defaultDb,
) {
  await db
    .insert(providerSettings)
    .values({ workspaceId, providerKey, ...values })
    .onConflictDoUpdate({ target: [providerSettings.workspaceId, providerSettings.providerKey], set: values });
}

/** Paid requests one source made since `since`, across all workspaces (the API key is shared). */
export async function providerRequestsSince(providerKey: string, since: Date, db: Db = defaultDb): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum((${searchRuns.usage} -> ${providerKey} ->> 'requests')::int), 0)::int` })
    .from(searchRuns)
    .where(gte(searchRuns.createdAt, since));
  return row?.n ?? 0;
}

export function startOfMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
