import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db as defaultDb, type Db } from "@/db";
import { searchProfiles, user } from "@/db/schema";
import { trSearchKey } from "@/lib/tr/normalize";
import { CRITERIA_VERSION, emptyCriteria, parseCriteria, type SearchCriteria } from "./criteria";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID_RE.test(v);

const creator = alias(user, "creator");
const updater = alias(user, "updater");

export type SearchProfileRow = {
  id: string;
  name: string;
  criteria: SearchCriteria;
  createdBy: string | null;
  createdByName: string | null;
  updatedByName: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastRunAt: Date | null;
};

const columns = {
  id: searchProfiles.id,
  name: searchProfiles.name,
  criteria: searchProfiles.criteria,
  createdBy: searchProfiles.createdBy,
  createdByName: creator.name,
  updatedByName: updater.name,
  createdAt: searchProfiles.createdAt,
  updatedAt: searchProfiles.updatedAt,
  lastRunAt: searchProfiles.lastRunAt,
};

/** Stored criteria are re-parsed so older versions get today's defaults. */
function hydrate<T extends { criteria: unknown }>(row: T): T & { criteria: SearchCriteria } {
  const parsed = parseCriteria(row.criteria);
  return { ...row, criteria: parsed.ok ? parsed.criteria : emptyCriteria() };
}

/** All profiles of one workspace, newest first. `query` filters by name, Turkish-insensitive. */
export async function listSearchProfiles(workspaceId: string, query = "", db: Db = defaultDb): Promise<SearchProfileRow[]> {
  const key = trSearchKey(query);
  const where = key
    ? and(eq(searchProfiles.workspaceId, workspaceId), sql`${searchProfiles.nameKey} LIKE ${"%" + key.replace(/[\\%_]/g, "\\$&") + "%"}`)
    : eq(searchProfiles.workspaceId, workspaceId);
  const rows = await db
    .select(columns)
    .from(searchProfiles)
    .leftJoin(creator, eq(creator.id, searchProfiles.createdBy))
    .leftJoin(updater, eq(updater.id, searchProfiles.updatedBy))
    .where(where)
    .orderBy(desc(searchProfiles.updatedAt))
    .limit(500);
  return rows.map(hydrate);
}

export async function getSearchProfile(workspaceId: string, id: string, db: Db = defaultDb): Promise<SearchProfileRow | null> {
  if (!isUuid(id)) return null;
  const rows = await db
    .select(columns)
    .from(searchProfiles)
    .leftJoin(creator, eq(creator.id, searchProfiles.createdBy))
    .leftJoin(updater, eq(updater.id, searchProfiles.updatedBy))
    .where(and(eq(searchProfiles.workspaceId, workspaceId), eq(searchProfiles.id, id)))
    .limit(1);
  return rows[0] ? hydrate(rows[0]) : null;
}

export async function countSearchProfiles(workspaceId: string, db: Db = defaultDb): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(searchProfiles).where(eq(searchProfiles.workspaceId, workspaceId));
  return row?.n ?? 0;
}

export async function nameTaken(workspaceId: string, name: string, exceptId: string | null, db: Db = defaultDb): Promise<boolean> {
  const rows = await db
    .select({ id: searchProfiles.id })
    .from(searchProfiles)
    .where(and(eq(searchProfiles.workspaceId, workspaceId), sql`${searchProfiles.nameKey} = tr_normalize(${name})`))
    .limit(2);
  return rows.some((r) => r.id !== exceptId);
}

export async function insertSearchProfile(
  input: { workspaceId: string; name: string; criteria: SearchCriteria; userId: string },
  db: Db = defaultDb,
) {
  const [row] = await db
    .insert(searchProfiles)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      criteria: input.criteria,
      criteriaVersion: CRITERIA_VERSION,
      createdBy: input.userId,
      updatedBy: input.userId,
    })
    .returning({ id: searchProfiles.id });
  return row.id;
}

export async function updateSearchProfile(
  input: { workspaceId: string; id: string; name: string; criteria: SearchCriteria; userId: string },
  db: Db = defaultDb,
): Promise<boolean> {
  const rows = await db
    .update(searchProfiles)
    .set({ name: input.name, criteria: input.criteria, criteriaVersion: CRITERIA_VERSION, updatedBy: input.userId, updatedAt: new Date() })
    .where(and(eq(searchProfiles.workspaceId, input.workspaceId), eq(searchProfiles.id, input.id)))
    .returning({ id: searchProfiles.id });
  return rows.length > 0;
}

export async function deleteSearchProfile(workspaceId: string, id: string, db: Db = defaultDb): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .delete(searchProfiles)
    .where(and(eq(searchProfiles.workspaceId, workspaceId), eq(searchProfiles.id, id)))
    .returning({ id: searchProfiles.id });
  return rows.length > 0;
}

/** "Lojistik (kopya)", then "Lojistik (kopya 2)"... first free name in the workspace. */
export async function copyName(workspaceId: string, name: string, db: Db = defaultDb): Promise<string> {
  const base = name.replace(/\s*\(kopya(?: \d+)?\)$/u, "").slice(0, 70);
  for (let i = 1; i < 100; i++) {
    const candidate = i === 1 ? `${base} (kopya)` : `${base} (kopya ${i})`;
    if (!(await nameTaken(workspaceId, candidate, null, db))) return candidate;
  }
  return `${base} (kopya ${Date.now()})`;
}
