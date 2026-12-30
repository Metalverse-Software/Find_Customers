import "server-only";
import { and, asc, count, desc, eq, exists, gte, inArray, lt, ne, sql, type SQL } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import {
  companies,
  companyNotes,
  companySources,
  companyStatusHistory,
  companyTags,
  leadListItems,
  leadLists,
  searchRuns,
  sourceRecords,
  tags,
  user,
} from "@/db/schema";
import { trSearchKey } from "@/lib/tr/normalize";
import type { FieldProvenance } from "@/modules/providers/types";
import { PAGE_SIZE, type LeadFilters } from "./filters";
import { SITELESS_NAME } from "./status";
import type { ScoringRules } from "./scoring";

export type CompanyRow = typeof companies.$inferSelect;

/** WHERE conditions for the /musteriler filters. Always scoped to one workspace. */
export function leadConditions(workspaceId: string, f: LeadFilters, rules: ScoringRules): SQL[] {
  const where: SQL[] = [eq(companies.workspaceId, workspaceId)];
  // Each word must appear somewhere in the Turkish search key ("cagri lojistik" finds "Çağrı Lojistik A.Ş.").
  for (const word of trSearchKey(f.q).split(" ").filter(Boolean)) {
    where.push(sql`${companies.searchKey} LIKE ${`%${word}%`}`);
  }
  if (f.il) where.push(eq(companies.cityCode, f.il));
  // Excluded companies stay out of the default view; choose the status to see them.
  if (f.durum) where.push(eq(companies.status, f.durum));
  else where.push(ne(companies.status, "excluded"));
  if (f.bant) {
    const b = rules.bands;
    if (f.bant === "strong") where.push(gte(companies.score, b.strong));
    if (f.bant === "good") where.push(and(gte(companies.score, b.good), lt(companies.score, b.strong))!);
    if (f.bant === "possible") where.push(and(gte(companies.score, b.possible), lt(companies.score, b.good))!);
    if (f.bant === "weak") where.push(lt(companies.score, b.possible));
  }
  if (f.sektor) where.push(sql`${companies.sectors} @> ${JSON.stringify([f.sektor])}::jsonb`);
  if (f.sinyal) where.push(sql`${companies.opportunity} @> ${JSON.stringify([{ key: f.sinyal, result: "match" }])}::jsonb`);
  if (f.veri === "demo") where.push(eq(companies.isDemo, true));
  if (f.veri === "gercek") where.push(eq(companies.isDemo, false));
  if (f.etiket) {
    where.push(exists(defaultDb.select({ x: sql`1` }).from(companyTags).where(and(eq(companyTags.companyId, companies.id), eq(companyTags.tagId, f.etiket)))));
  }
  if (f.liste) {
    where.push(exists(defaultDb.select({ x: sql`1` }).from(leadListItems).where(and(eq(leadListItems.companyId, companies.id), eq(leadListItems.listId, f.liste)))));
  }
  return where;
}

export async function listCompanies(workspaceId: string, f: LeadFilters, rules: ScoringRules, db: Db = defaultDb) {
  const where = and(...leadConditions(workspaceId, f, rules));
  const order =
    f.sirala === "ad"
      ? [asc(sql`${companies.name} COLLATE "tr-TR-x-icu"`)]
      : f.sirala === "yeni"
        ? [desc(companies.firstSeenAt), asc(companies.id)]
        : f.sirala === "kontrol"
          ? [desc(companies.lastCheckedAt), asc(companies.id)]
          : [...(f.sirala === "firsat" ? [sql`${companies.opportunityScore} DESC NULLS LAST`] : []), sql`${companies.score} DESC NULLS LAST`, asc(sql`${companies.name} COLLATE "tr-TR-x-icu"`)];
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(companies)
      .where(where)
      .orderBy(...order)
      .limit(PAGE_SIZE)
      .offset((f.sayfa - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(companies).where(where),
  ]);
  return { rows, total };
}

/** Ids of every company matching the filters (for "select all results" bulk actions). Capped. */
export async function listCompanyIds(workspaceId: string, f: LeadFilters, rules: ScoringRules, limit = 5000, db: Db = defaultDb) {
  const rows = await db.select({ id: companies.id }).from(companies).where(and(...leadConditions(workspaceId, f, rules))).limit(limit);
  return rows.map((r) => r.id);
}

export async function getCompany(workspaceId: string, id: string, db: Db = defaultDb): Promise<CompanyRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(companies).where(and(eq(companies.workspaceId, workspaceId), eq(companies.id, id))).limit(1);
  return row ?? null;
}

export type Evidence = {
  sourceRecordId: string;
  providerRecordId: string;
  providerKey: string;
  isDemo: boolean;
  sourceUrl: string | null;
  collectedAt: Date;
  matchRule: string;
  runId: string;
  profileName: string;
  fields: Partial<Record<string, FieldProvenance>>;
  values: Record<string, unknown>;
};

/** The source records a company was built from, newest first, with per-field provenance. */
export async function listEvidence(companyId: string, db: Db = defaultDb): Promise<Evidence[]> {
  const rows = await db
    .select({
      sourceRecordId: sourceRecords.id,
      providerRecordId: sourceRecords.providerRecordId,
      providerKey: sourceRecords.providerKey,
      isDemo: sourceRecords.isDemo,
      sourceUrl: sourceRecords.sourceUrl,
      collectedAt: sourceRecords.collectedAt,
      data: sourceRecords.data,
      matchRule: companySources.matchRule,
      runId: companySources.runId,
      profileName: searchRuns.profileName,
    })
    .from(companySources)
    .innerJoin(sourceRecords, eq(sourceRecords.id, companySources.sourceRecordId))
    .innerJoin(searchRuns, eq(searchRuns.id, companySources.runId))
    .where(eq(companySources.companyId, companyId))
    .orderBy(desc(sourceRecords.collectedAt))
    .limit(50);
  return rows.map(({ data, ...r }) => {
    const d = data as { company?: Record<string, unknown>; fields?: Evidence["fields"] };
    return { ...r, fields: d.fields ?? {}, values: d.company ?? {} };
  });
}

/** Google place ids of companies stored without a name, for showing the name live. */
export async function placeIdsFor(rows: { id: string; name: string }[], db: Db = defaultDb): Promise<Map<string, string>> {
  const ids = rows.filter((r) => r.name.startsWith(SITELESS_NAME)).map((r) => r.id);
  if (!ids.length) return new Map();
  const links = await db
    .select({ companyId: companySources.companyId, placeId: sourceRecords.providerRecordId })
    .from(companySources)
    .innerJoin(sourceRecords, eq(sourceRecords.id, companySources.sourceRecordId))
    .where(and(inArray(companySources.companyId, ids), eq(sourceRecords.providerKey, "google_places")));
  return new Map(links.map((l) => [l.companyId, l.placeId]));
}

export async function listNotes(companyId: string, db: Db = defaultDb) {
  return db
    .select({ id: companyNotes.id, body: companyNotes.body, createdAt: companyNotes.createdAt, userId: companyNotes.userId, author: user.name })
    .from(companyNotes)
    .leftJoin(user, eq(user.id, companyNotes.userId))
    .where(eq(companyNotes.companyId, companyId))
    .orderBy(desc(companyNotes.createdAt));
}

export async function listStatusHistory(companyId: string, db: Db = defaultDb) {
  return db
    .select({ id: companyStatusHistory.id, from: companyStatusHistory.fromStatus, to: companyStatusHistory.toStatus, createdAt: companyStatusHistory.createdAt, author: user.name })
    .from(companyStatusHistory)
    .leftJoin(user, eq(user.id, companyStatusHistory.userId))
    .where(eq(companyStatusHistory.companyId, companyId))
    .orderBy(desc(companyStatusHistory.createdAt))
    .limit(50);
}

export async function listTags(workspaceId: string, db: Db = defaultDb) {
  return db
    .select({ id: tags.id, name: tags.name, companies: sql<number>`count(${companyTags.companyId})::int` })
    .from(tags)
    .leftJoin(companyTags, eq(companyTags.tagId, tags.id))
    .where(eq(tags.workspaceId, workspaceId))
    .groupBy(tags.id)
    .orderBy(asc(sql`${tags.name} COLLATE "tr-TR-x-icu"`));
}

export async function listCompanyTags(companyId: string, db: Db = defaultDb) {
  return db
    .select({ id: tags.id, name: tags.name })
    .from(companyTags)
    .innerJoin(tags, eq(tags.id, companyTags.tagId))
    .where(eq(companyTags.companyId, companyId))
    .orderBy(asc(sql`${tags.name} COLLATE "tr-TR-x-icu"`));
}

/** Tag names per company, for the table. */
export async function tagsForCompanies(ids: string[], db: Db = defaultDb): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ companyId: companyTags.companyId, name: tags.name })
    .from(companyTags)
    .innerJoin(tags, eq(tags.id, companyTags.tagId))
    .where(inArray(companyTags.companyId, ids))
    .orderBy(asc(sql`${tags.name} COLLATE "tr-TR-x-icu"`));
  for (const r of rows) map.set(r.companyId, [...(map.get(r.companyId) ?? []), r.name]);
  return map;
}

export async function listLeadLists(workspaceId: string, db: Db = defaultDb) {
  return db
    .select({
      id: leadLists.id,
      name: leadLists.name,
      description: leadLists.description,
      createdAt: leadLists.createdAt,
      createdBy: leadLists.createdBy,
      creator: user.name,
      companies: sql<number>`(SELECT count(*)::int FROM ${leadListItems} WHERE ${leadListItems.listId} = ${leadLists.id})`,
    })
    .from(leadLists)
    .leftJoin(user, eq(user.id, leadLists.createdBy))
    .where(eq(leadLists.workspaceId, workspaceId))
    .orderBy(asc(sql`${leadLists.name} COLLATE "tr-TR-x-icu"`));
}

export async function getLeadList(workspaceId: string, id: string, db: Db = defaultDb) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(leadLists).where(and(eq(leadLists.workspaceId, workspaceId), eq(leadLists.id, id))).limit(1);
  return row ?? null;
}

export async function getTag(workspaceId: string, id: string, db: Db = defaultDb) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(tags).where(and(eq(tags.workspaceId, workspaceId), eq(tags.id, id))).limit(1);
  return row ?? null;
}

export async function listCompanyLists(companyId: string, db: Db = defaultDb) {
  return db
    .select({ id: leadLists.id, name: leadLists.name })
    .from(leadListItems)
    .innerJoin(leadLists, eq(leadLists.id, leadListItems.listId))
    .where(eq(leadListItems.companyId, companyId))
    .orderBy(asc(sql`${leadLists.name} COLLATE "tr-TR-x-icu"`));
}

/**
 * Companies in the same workspace whose names look alike (pg_trgm similarity), so a person
 * can spot duplicates the automatic rules (domain, name + province) did not join.
 */
export async function possibleDuplicates(c: CompanyRow, db: Db = defaultDb) {
  const sim = sql<number>`similarity(${companies.nameNorm}, ${c.nameNorm})`;
  return db
    .select({ id: companies.id, name: companies.name, cityCode: companies.cityCode, district: companies.district, domain: companies.domain, similarity: sim })
    .from(companies)
    .where(
      and(
        eq(companies.workspaceId, c.workspaceId),
        eq(companies.isDemo, c.isDemo),
        ne(companies.id, c.id),
        sql`${sim} >= 0.6`,
        // Two different websites mean two different companies, however alike the names are.
        c.domain ? sql`(${companies.domain} IS NULL OR ${companies.domain} = ${c.domain})` : undefined,
      ),
    )
    .orderBy(desc(sim))
    .limit(5);
}

export type LeadStats = {
  total: number;
  demo: number;
  newThisWeek: number;
  byStatus: Record<string, number>;
  bands: { strong: number; good: number; possible: number; weak: number; unscored: number };
  lists: number;
};

export async function leadStats(workspaceId: string, rules: ScoringRules, db: Db = defaultDb): Promise<LeadStats> {
  const b = rules.bands;
  const [row] = await db
    .select({
      total: sql<number>`count(*) FILTER (WHERE ${companies.status} <> 'excluded')::int`,
      demo: sql<number>`count(*) FILTER (WHERE ${companies.isDemo} AND ${companies.status} <> 'excluded')::int`,
      newThisWeek: sql<number>`count(*) FILTER (WHERE ${companies.firstSeenAt} > now() - interval '7 days')::int`,
      strong: sql<number>`count(*) FILTER (WHERE ${companies.score} >= ${b.strong} AND ${companies.status} <> 'excluded')::int`,
      good: sql<number>`count(*) FILTER (WHERE ${companies.score} >= ${b.good} AND ${companies.score} < ${b.strong} AND ${companies.status} <> 'excluded')::int`,
      possible: sql<number>`count(*) FILTER (WHERE ${companies.score} >= ${b.possible} AND ${companies.score} < ${b.good} AND ${companies.status} <> 'excluded')::int`,
      weak: sql<number>`count(*) FILTER (WHERE ${companies.score} < ${b.possible} AND ${companies.status} <> 'excluded')::int`,
      unscored: sql<number>`count(*) FILTER (WHERE ${companies.score} IS NULL AND ${companies.status} <> 'excluded')::int`,
    })
    .from(companies)
    .where(eq(companies.workspaceId, workspaceId));
  const statusRows = await db
    .select({ status: companies.status, n: count() })
    .from(companies)
    .where(eq(companies.workspaceId, workspaceId))
    .groupBy(companies.status);
  const [{ lists }] = await db.select({ lists: count() }).from(leadLists).where(eq(leadLists.workspaceId, workspaceId));
  return {
    total: row.total,
    demo: row.demo,
    newThisWeek: row.newThisWeek,
    byStatus: Object.fromEntries(statusRows.map((r) => [r.status, r.n])),
    bands: { strong: row.strong, good: row.good, possible: row.possible, weak: row.weak, unscored: row.unscored },
    lists,
  };
}
