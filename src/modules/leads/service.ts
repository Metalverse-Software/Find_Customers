// Mutations on companies, tags, lists and scoring rules. Every function is scoped to one
// workspace: ids from another workspace are silently ignored, never touched.
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import {
  companies,
  companySources,
  companyNotes,
  companyStatusHistory,
  companyTags,
  leadListItems,
  leadLists,
  scoringSettings,
  searchRuns,
  sourceRecords,
  tags,
} from "@/db/schema";
import type { FieldProvenance } from "@/modules/providers/types";
import { parseCriteria } from "@/modules/search/criteria";
import { matchCompany, type CandidateCompany } from "@/modules/search/match";
import { getScoringRules } from "./import";
import { sanitizeRules, scoreCompany, type ScoringRules } from "./scoring";
import type { CompanyStatus } from "./status";

/** Keeps only the ids that belong to the workspace. */
async function ownIds(workspaceId: string, ids: string[], db: Db): Promise<string[]> {
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!clean.length) return [];
  const rows = await db.select({ id: companies.id }).from(companies).where(and(eq(companies.workspaceId, workspaceId), inArray(companies.id, clean)));
  return rows.map((r) => r.id);
}

/** Changes status and writes one history row per company that actually changed. Returns that count. */
export async function setCompaniesStatus(workspaceId: string, ids: string[], status: CompanyStatus, userId: string | null, db: Db = defaultDb): Promise<number> {
  const own = await ownIds(workspaceId, ids, db);
  if (!own.length) return 0;
  return db.transaction(async (tx) => {
    const changed = await tx
      .select({ id: companies.id, from: companies.status })
      .from(companies)
      .where(and(inArray(companies.id, own), ne(companies.status, status)))
      .for("update");
    if (!changed.length) return 0;
    await tx
      .update(companies)
      .set({ status, updatedAt: new Date() })
      .where(inArray(companies.id, changed.map((c) => c.id)));
    await tx.insert(companyStatusHistory).values(changed.map((c) => ({ companyId: c.id, fromStatus: c.from, toStatus: status, userId })));
    return changed.length;
  });
}

/** Finds a tag by its Turkish-insensitive name or creates it. */
export async function findOrCreateTag(workspaceId: string, name: string, db: Db = defaultDb): Promise<{ id: string; name: string }> {
  await db.insert(tags).values({ workspaceId, name }).onConflictDoNothing();
  const [row] = await db
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(and(eq(tags.workspaceId, workspaceId), sql`${tags.nameKey} = tr_normalize(${name})`))
    .limit(1);
  return row;
}

export async function tagCompanies(workspaceId: string, ids: string[], tagName: string, db: Db = defaultDb): Promise<{ tag: { id: string; name: string }; added: number }> {
  const tag = await findOrCreateTag(workspaceId, tagName, db);
  const own = await ownIds(workspaceId, ids, db);
  if (!own.length) return { tag, added: 0 };
  const inserted = await db
    .insert(companyTags)
    .values(own.map((companyId) => ({ companyId, tagId: tag.id })))
    .onConflictDoNothing()
    .returning({ c: companyTags.companyId });
  return { tag, added: inserted.length };
}

export async function untagCompany(workspaceId: string, companyId: string, tagId: string, db: Db = defaultDb): Promise<boolean> {
  const own = await ownIds(workspaceId, [companyId], db);
  if (!own.length) return false;
  const res = await db.delete(companyTags).where(and(eq(companyTags.companyId, own[0]), eq(companyTags.tagId, tagId))).returning({ c: companyTags.companyId });
  return res.length > 0;
}

/** Deletes a tag that is no longer used anywhere. */
export async function deleteTag(workspaceId: string, tagId: string, db: Db = defaultDb): Promise<boolean> {
  const res = await db.delete(tags).where(and(eq(tags.workspaceId, workspaceId), eq(tags.id, tagId))).returning({ id: tags.id });
  return res.length > 0;
}

export async function listNameTaken(workspaceId: string, name: string, exceptId: string | null = null, db: Db = defaultDb): Promise<boolean> {
  const rows = await db
    .select({ id: leadLists.id })
    .from(leadLists)
    .where(and(eq(leadLists.workspaceId, workspaceId), sql`${leadLists.nameKey} = tr_normalize(${name})`))
    .limit(1);
  return rows.length > 0 && rows[0].id !== exceptId;
}

export async function createLeadList(input: { workspaceId: string; name: string; description: string | null; userId: string | null }, db: Db = defaultDb): Promise<string> {
  const [row] = await db
    .insert(leadLists)
    .values({ workspaceId: input.workspaceId, name: input.name, description: input.description, createdBy: input.userId })
    .returning({ id: leadLists.id });
  return row.id;
}

export async function deleteLeadList(workspaceId: string, listId: string, db: Db = defaultDb): Promise<boolean> {
  const res = await db.delete(leadLists).where(and(eq(leadLists.workspaceId, workspaceId), eq(leadLists.id, listId))).returning({ id: leadLists.id });
  return res.length > 0;
}

export async function addCompaniesToList(workspaceId: string, listId: string, ids: string[], userId: string | null, db: Db = defaultDb): Promise<number | null> {
  const [list] = await db.select({ id: leadLists.id }).from(leadLists).where(and(eq(leadLists.workspaceId, workspaceId), eq(leadLists.id, listId))).limit(1);
  if (!list) return null;
  const own = await ownIds(workspaceId, ids, db);
  if (!own.length) return 0;
  const inserted = await db
    .insert(leadListItems)
    .values(own.map((companyId) => ({ listId, companyId, addedBy: userId })))
    .onConflictDoNothing()
    .returning({ c: leadListItems.companyId });
  return inserted.length;
}

export async function removeCompanyFromList(workspaceId: string, listId: string, companyId: string, db: Db = defaultDb): Promise<boolean> {
  const [list] = await db.select({ id: leadLists.id }).from(leadLists).where(and(eq(leadLists.workspaceId, workspaceId), eq(leadLists.id, listId))).limit(1);
  if (!list) return false;
  const res = await db
    .delete(leadListItems)
    .where(and(eq(leadListItems.listId, listId), eq(leadListItems.companyId, companyId)))
    .returning({ c: leadListItems.companyId });
  return res.length > 0;
}

export async function addNote(workspaceId: string, companyId: string, userId: string | null, body: string, db: Db = defaultDb): Promise<boolean> {
  const own = await ownIds(workspaceId, [companyId], db);
  if (!own.length) return false;
  await db.insert(companyNotes).values({ companyId: own[0], userId, body });
  return true;
}

/** Deletes a note. `onlyAuthor` limits it to notes written by that user. */
export async function deleteNote(workspaceId: string, noteId: string, onlyAuthor: string | null, db: Db = defaultDb): Promise<boolean> {
  const owned = db.select({ id: companies.id }).from(companies).where(eq(companies.workspaceId, workspaceId));
  const conds = [eq(companyNotes.id, noteId), inArray(companyNotes.companyId, owned)];
  if (onlyAuthor) conds.push(eq(companyNotes.userId, onlyAuthor));
  const res = await db.delete(companyNotes).where(and(...conds)).returning({ id: companyNotes.id });
  return res.length > 0;
}

/** Saves new scoring rules (version + 1) and recomputes every score of the workspace. */
export async function saveScoringRules(
  workspaceId: string,
  input: { weights: Record<string, unknown>; bands: Record<string, unknown> },
  userId: string | null,
  db: Db = defaultDb,
): Promise<{ rules: ScoringRules; rescored: number }> {
  const current = await getScoringRules(workspaceId, db);
  const rules = sanitizeRules({ ...input, version: current.version + 1 });
  await db
    .insert(scoringSettings)
    .values({ workspaceId, weights: rules.weights, bands: rules.bands, version: rules.version, updatedBy: userId })
    .onConflictDoUpdate({
      target: scoringSettings.workspaceId,
      set: { weights: rules.weights, bands: rules.bands, version: rules.version, updatedBy: userId, updatedAt: new Date() },
    });
  const rescored = await rescoreWorkspace(workspaceId, rules, db);
  return { rules, rescored };
}

function candidateOf(c: typeof companies.$inferSelect): CandidateCompany {
  return {
    name: c.name,
    website: c.website,
    description: c.description,
    sectors: c.sectors,
    categories: c.categories,
    location: c.cityCode ? { cityCode: c.cityCode, district: c.district ?? undefined } : null,
    address: c.address,
    phones: c.phones,
    emails: c.emails,
    employees: c.employees,
    legalType: c.legalType as CandidateCompany["legalType"],
    audience: c.audience as CandidateCompany["audience"],
  };
}

/**
 * Recomputes scores with the given rules. Each company is scored against the criteria of the
 * run that last updated it, with the provenance of its newest linked source record.
 */
export async function rescoreWorkspace(workspaceId: string, rules: ScoringRules, db: Db = defaultDb): Promise<number> {
  const rows = await db
    .select({ company: companies, criteria: searchRuns.criteria })
    .from(companies)
    .innerJoin(searchRuns, eq(searchRuns.id, companies.lastRunId))
    .where(eq(companies.workspaceId, workspaceId));
  let n = 0;
  for (const { company, criteria: raw } of rows) {
    const parsed = parseCriteria(raw);
    if (!parsed.ok) continue;
    const [latest] = await db
      .select({ data: sourceRecords.data })
      .from(companySources)
      .innerJoin(sourceRecords, eq(sourceRecords.id, companySources.sourceRecordId))
      .where(eq(companySources.companyId, company.id))
      .orderBy(desc(sourceRecords.collectedAt))
      .limit(1);
    const fields = ((latest?.data as { fields?: Record<string, FieldProvenance> } | undefined)?.fields ?? {}) as Record<string, FieldProvenance>;
    const candidate = candidateOf(company);
    const { score, details } = scoreCompany({ company: candidate, criteria: parsed.criteria, match: matchCompany(parsed.criteria, candidate), fields }, rules);
    await db.update(companies).set({ score, scoreDetails: details, scoreVersion: rules.version }).where(eq(companies.id, company.id));
    n++;
  }
  return n;
}
