// Builds deduplicated companies from a run's accepted source records. Used by the worker.
import { and, eq, isNull, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { companies, companySources, scoringSettings, searchRuns, sourceRecords } from "@/db/schema";
import { isSuppressed, loadSuppressionSet } from "@/modules/compliance/suppression";
import { isOwnWebsite } from "@/lib/own-website";
import { normalizeCompanyName, trSearchKey } from "@/lib/tr/normalize";
import type { FieldProvenance } from "@/modules/providers/types";
import { parseCriteria } from "@/modules/search/criteria";
import type { CandidateCompany, MatchResult } from "@/modules/search/match";
import { SITELESS_NAME } from "./status";
import { mergeSignals, opportunityScore, type SignalResult } from "@/modules/search/signals";
import { DEFAULT_RULES, sanitizeRules, scoreCompany, type ScoringRules } from "./scoring";

type CompanyRow = typeof companies.$inferSelect;
type Fields = Partial<Record<string, FieldProvenance>>;

/** "https://www.Ornek.com.tr/iletisim" → "ornek.com.tr". Null for missing URLs and for social or marketplace pages, which many companies share. */
export function websiteDomain(url: string | null | undefined): string | null {
  if (!url || !isOwnWebsite(url)) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
    return host.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

function union(a: string[], b: string[] | null | undefined, key: (s: string) => string = trSearchKey): string[] {
  const out = [...a];
  for (const v of b ?? []) if (v && !out.some((x) => key(x) === key(v))) out.push(v);
  return out;
}

const phoneKey = (p: string) => p.replace(/\D/g, "").slice(-10);
const emailKey = (e: string) => e.trim().toLowerCase();

type Canonical = Pick<
  CompanyRow,
  "name" | "website" | "description" | "sectors" | "categories" | "cityCode" | "district" | "address" | "phones" | "emails" | "employees" | "legalType" | "audience"
>;

export function canonicalFrom(c: CandidateCompany): Canonical {
  return {
    name: c.name,
    website: c.website ?? null,
    description: c.description ?? null,
    sectors: c.sectors ?? [],
    categories: c.categories ?? [],
    cityCode: c.location?.cityCode ?? null,
    district: c.location?.district ?? null,
    address: c.address ?? null,
    phones: union([], c.phones, phoneKey),
    emails: union([], c.emails, emailKey),
    employees: c.employees ?? null,
    legalType: c.legalType ?? null,
    audience: c.audience ?? null,
  };
}

/**
 * Merges a new source's values into an existing company.
 * Empty fields are filled; lists are united; when a single-valued field differs, the existing
 * value is kept and the field is marked as a conflict for review (never silently overwritten).
 */
export function mergeCompany(existing: Canonical & { conflicts: string[] }, incoming: Canonical): { values: Partial<Canonical>; conflicts: string[] } {
  const values: Partial<Canonical> = {};
  const conflicts = new Set(existing.conflicts);
  const single = ["website", "description", "address", "employees", "legalType", "audience"] as const;
  for (const f of single) {
    const cur = existing[f];
    const inc = incoming[f];
    if (inc === null || inc === undefined || inc === "") continue;
    if (cur === null || cur === undefined || cur === "") (values as Record<string, unknown>)[f] = inc;
    else if (f === "website" ? websiteDomain(String(cur)) !== websiteDomain(String(inc)) : trSearchKey(String(cur)) !== trSearchKey(String(inc))) conflicts.add(f);
  }
  if (incoming.cityCode) {
    if (!existing.cityCode) {
      values.cityCode = incoming.cityCode;
      values.district = incoming.district;
    } else if (existing.cityCode !== incoming.cityCode || (existing.district && incoming.district && existing.district !== incoming.district)) {
      conflicts.add("location");
    } else if (!existing.district && incoming.district) {
      values.district = incoming.district;
    }
  }
  if (normalizeCompanyName(existing.name) !== normalizeCompanyName(incoming.name)) conflicts.add("name");
  values.phones = union(existing.phones, incoming.phones, phoneKey);
  values.emails = union(existing.emails, incoming.emails, emailKey);
  values.categories = union(existing.categories, incoming.categories);
  values.sectors = union(existing.sectors, incoming.sectors, (s) => s);
  return { values, conflicts: [...conflicts] };
}

export async function getScoringRules(workspaceId: string, db: Db = defaultDb): Promise<ScoringRules> {
  const [row] = await db.select().from(scoringSettings).where(eq(scoringSettings.workspaceId, workspaceId)).limit(1);
  return row ? sanitizeRules({ weights: row.weights, bands: row.bands, version: row.version }) : DEFAULT_RULES;
}

function toCandidate(row: Canonical): CandidateCompany {
  return {
    name: row.name,
    website: row.website,
    description: row.description,
    sectors: row.sectors,
    categories: row.categories,
    location: row.cityCode ? { cityCode: row.cityCode, district: row.district ?? undefined } : null,
    address: row.address,
    phones: row.phones,
    emails: row.emails,
    employees: row.employees,
    legalType: row.legalType as CandidateCompany["legalType"],
    audience: row.audience as CandidateCompany["audience"],
  };
}

const isPlaceholderName = (name: string, domain: string | null) => name.startsWith(SITELESS_NAME) || name === domain;

export type ImportResult = { created: number; updated: number; excluded: number; suppressed: number };

/**
 * Links each accepted, not yet linked source record of a run to a company:
 *  1. same website domain, 2. same normalised name in the same province, 3. otherwise a new company.
 * DEMO records only ever merge with DEMO companies. Companies marked "excluded" keep their
 * data unchanged (the record is linked for traceability). Idempotent: re-running links nothing twice.
 */
export async function importRunToCompanies(runId: string, db: Db = defaultDb): Promise<ImportResult> {
  const [run] = await db.select().from(searchRuns).where(eq(searchRuns.id, runId)).limit(1);
  if (!run) return { created: 0, updated: 0, excluded: 0, suppressed: 0 };
  const parsed = parseCriteria(run.criteria);
  if (!parsed.ok) return { created: 0, updated: 0, excluded: 0, suppressed: 0 };
  const criteria = parsed.criteria;
  const rules = await getScoringRules(run.workspaceId, db);
  const result: ImportResult = { created: 0, updated: 0, excluded: 0, suppressed: 0 };
  const blocked = await loadSuppressionSet(run.workspaceId, db);
  // Each company counts once per import, under the first thing that happened to it.
  const seen = new Set<string>();

  await db.transaction(async (tx) => {
    // One import per workspace at a time, so two runs cannot create the same company twice.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${run.workspaceId}))`);
    const records = await tx
      .select({ rec: sourceRecords })
      .from(sourceRecords)
      .leftJoin(companySources, eq(companySources.sourceRecordId, sourceRecords.id))
      .where(and(eq(sourceRecords.runId, runId), eq(sourceRecords.status, "accepted"), isNull(companySources.sourceRecordId)))
      .orderBy(sourceRecords.collectedAt);

    for (const { rec } of records) {
      const data = rec.data as { company: CandidateCompany; fields: Fields };
      const incoming = canonicalFrom(data.company);
      // KVKK suppression list: the record is emptied and never becomes a company.
      if (isSuppressed(blocked, incoming)) {
        await tx
          .update(sourceRecords)
          .set({ status: "rejected", rejectReason: "suppressed", data: { company: {}, fields: {} }, sourceUrl: null })
          .where(eq(sourceRecords.id, rec.id));
        result.suppressed++;
        continue;
      }
      const domain = websiteDomain(incoming.website);
      // Placeholders are not names: they must never join two companies.
      const nameNorm = isPlaceholderName(incoming.name, domain) ? "" : normalizeCompanyName(incoming.name);

      let existing: CompanyRow | undefined;
      let rule: "domain" | "name_city" | "source_record" | "new" = "new";
      if (domain) {
        [existing] = await tx
          .select()
          .from(companies)
          .where(and(eq(companies.workspaceId, run.workspaceId), eq(companies.isDemo, rec.isDemo), eq(companies.domain, domain)))
          .limit(1);
        if (existing) rule = "domain";
      }
      if (!existing && nameNorm && incoming.cityCode) {
        [existing] = await tx
          .select()
          .from(companies)
          .where(
            and(eq(companies.workspaceId, run.workspaceId), eq(companies.isDemo, rec.isDemo), eq(companies.nameNorm, nameNorm), eq(companies.cityCode, incoming.cityCode)),
          )
          .limit(1);
        if (existing) rule = "name_city";
      }

      if (!existing) {
        // The same record of the same source found again by a later search.
        const [linked] = await tx
          .select({ company: companies })
          .from(companySources)
          .innerJoin(sourceRecords, eq(sourceRecords.id, companySources.sourceRecordId))
          .innerJoin(companies, eq(companies.id, companySources.companyId))
          .where(
            and(
              eq(companies.workspaceId, run.workspaceId),
              eq(companies.isDemo, rec.isDemo),
              eq(sourceRecords.providerKey, rec.providerKey),
              eq(sourceRecords.providerRecordId, rec.providerRecordId),
            ),
          )
          .limit(1);
        if (linked) {
          existing = linked.company;
          rule = "source_record";
        }
      }

      const signals = (rec.match as { opportunity?: SignalResult[] }).opportunity ?? [];
      const now = new Date();
      let companyId: string;
      if (existing && existing.status === "excluded") {
        companyId = existing.id;
        if (!seen.has(companyId)) result.excluded++;
      } else if (existing) {
        const named = isPlaceholderName(existing.name, existing.domain) && !isPlaceholderName(incoming.name, domain);
        const { values, conflicts } = mergeCompany(named || !nameNorm ? { ...existing, name: incoming.name } : existing, incoming);
        if (named) values.name = incoming.name;
        const sameRun = existing.lastRunId === runId ? (existing.opportunity ?? []) : [];
        const opportunity = signals.length ? mergeSignals(sameRun, signals) : null;
        const merged = { ...existing, ...values };
        const { score, details } = scoreCompany({ company: toCandidate(merged), criteria, match: rec.match as unknown as MatchResult, fields: data.fields }, rules);
        await tx
          .update(companies)
          .set({
            ...values,
            ...(named ? { nameNorm } : {}),
            // A search without opportunity criteria keeps the previous evaluation.
            ...(opportunity ? { opportunity, opportunityScore: opportunityScore(opportunity) } : {}),
            domain: existing.domain ?? websiteDomain(merged.website),
            conflicts,
            score,
            scoreDetails: details,
            scoreVersion: rules.version,
            lastRunId: runId,
            lastCheckedAt: now,
            updatedAt: now,
          })
          .where(eq(companies.id, existing.id));
        companyId = existing.id;
        if (!seen.has(companyId)) result.updated++;
      } else {
        const { score, details } = scoreCompany({ company: data.company, criteria, match: rec.match as unknown as MatchResult, fields: data.fields }, rules);
        const [row] = await tx
          .insert(companies)
          .values({
            workspaceId: run.workspaceId,
            ...incoming,
            nameNorm,
            domain,
            isDemo: rec.isDemo,
            opportunity: signals.length ? signals : null,
            opportunityScore: opportunityScore(signals),
            score,
            scoreDetails: details,
            scoreVersion: rules.version,
            lastRunId: runId,
          })
          .returning({ id: companies.id });
        companyId = row.id;
        result.created++;
      }
      seen.add(companyId);
      await tx.insert(companySources).values({ companyId, sourceRecordId: rec.id, runId, matchRule: rule }).onConflictDoNothing();
    }

    await tx
      .update(searchRuns)
      .set({
        newCompanies: sql`${searchRuns.newCompanies} + ${result.created}`,
        updatedCompanies: sql`${searchRuns.updatedCompanies} + ${result.updated}`,
        excludedCompanies: sql`${searchRuns.excludedCompanies} + ${result.excluded}`,
      })
      .where(eq(searchRuns.id, runId));
  });
  return result;
}
