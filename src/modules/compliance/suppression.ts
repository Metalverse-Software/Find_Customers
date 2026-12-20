// KVKK suppression list: companies (or their contact points) that must not be collected,
// shown or exported again. Only normalised keys are stored.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { companies, companySources, sourceRecords, suppressions } from "@/db/schema";
import { normalizeCompanyName, trSearchKey } from "@/lib/tr/normalize";
import { websiteDomain } from "@/modules/leads/import";

export { KIND_LABELS, SUPPRESSION_KINDS, SUPPRESSION_REASONS, type SuppressionKind, type SuppressionReason } from "./labels";
import type { SuppressionKind, SuppressionReason } from "./labels";

/** Normalised key for one value of a kind, or null when the value is not usable. */
export function suppressionKey(kind: SuppressionKind, value: string, cityCode?: string | null): string | null {
  const v = value.trim();
  if (!v) return null;
  if (kind === "domain") return v.includes("@") ? null : websiteDomain(v);
  if (kind === "email") return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v.toLowerCase() : null;
  if (kind === "phone") {
    const d = v.replace(/\D/g, "").slice(-10);
    return d.length === 10 ? d : null;
  }
  const n = normalizeCompanyName(v) || trSearchKey(v);
  return n && cityCode ? `${n}|${cityCode}` : null;
}

type Contactable = { name?: string | null; website?: string | null; emails?: string[] | null; phones?: string[] | null; cityCode?: string | null };

/** Every key a company could be suppressed by. */
export function companyKeys(c: Contactable): { kind: SuppressionKind; valueKey: string }[] {
  const out: { kind: SuppressionKind; valueKey: string }[] = [];
  const push = (kind: SuppressionKind, k: string | null) => k && !out.some((x) => x.kind === kind && x.valueKey === k) && out.push({ kind, valueKey: k });
  if (c.website) push("domain", suppressionKey("domain", c.website));
  for (const e of c.emails ?? []) push("email", suppressionKey("email", e));
  for (const p of c.phones ?? []) push("phone", suppressionKey("phone", p));
  if (c.name && c.cityCode) push("name_city", suppressionKey("name_city", c.name, c.cityCode));
  return out;
}

export type SuppressionSet = Set<string>;

export async function loadSuppressionSet(workspaceId: string, db: Db = defaultDb): Promise<SuppressionSet> {
  const rows = await db.select({ kind: suppressions.kind, valueKey: suppressions.valueKey }).from(suppressions).where(eq(suppressions.workspaceId, workspaceId));
  return new Set(rows.map((r) => `${r.kind}:${r.valueKey}`));
}

export function isSuppressed(set: SuppressionSet, c: Contactable): boolean {
  if (!set.size) return false;
  return companyKeys(c).some((k) => set.has(`${k.kind}:${k.valueKey}`));
}

export async function addSuppression(
  input: { workspaceId: string; kind: SuppressionKind; valueKey: string; reason: SuppressionReason; note: string | null; userId: string | null },
  db: Db = defaultDb,
): Promise<boolean> {
  const res = await db
    .insert(suppressions)
    .values({ workspaceId: input.workspaceId, kind: input.kind, valueKey: input.valueKey, reason: input.reason, note: input.note, createdBy: input.userId })
    .onConflictDoNothing()
    .returning({ id: suppressions.id });
  return res.length > 0;
}

export async function listSuppressions(workspaceId: string, db: Db = defaultDb) {
  return db.select().from(suppressions).where(eq(suppressions.workspaceId, workspaceId)).orderBy(sql`${suppressions.createdAt} DESC`);
}

export async function removeSuppression(workspaceId: string, id: string, db: Db = defaultDb): Promise<boolean> {
  const res = await db.delete(suppressions).where(and(eq(suppressions.workspaceId, workspaceId), eq(suppressions.id, id))).returning({ id: suppressions.id });
  return res.length > 0;
}

/**
 * Marks existing companies that match the workspace's suppression list as excluded and
 * clears their contact details. Returns how many were changed.
 */
export async function applySuppressions(workspaceId: string, db: Db = defaultDb): Promise<number> {
  const set = await loadSuppressionSet(workspaceId, db);
  if (!set.size) return 0;
  const rows = await db.select().from(companies).where(eq(companies.workspaceId, workspaceId));
  const hit = rows.filter((c) => isSuppressed(set, c)).map((c) => c.id);
  if (!hit.length) return 0;
  await db.update(companies).set({ status: "excluded", emails: [], phones: [], updatedAt: new Date() }).where(inArray(companies.id, hit));
  return hit.length;
}

/**
 * Handles a data subject's deletion / objection request for one company: suppresses all of
 * its keys, deletes the company (with notes, tags, history) and the source records it was
 * built from. Returns false if the company is not in the workspace.
 */
export async function eraseCompany(
  input: { workspaceId: string; companyId: string; reason: SuppressionReason; note: string | null; userId: string | null },
  db: Db = defaultDb,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(companies)
      .where(and(eq(companies.workspaceId, input.workspaceId), eq(companies.id, input.companyId)))
      .limit(1);
    if (!c) return false;
    for (const k of companyKeys(c)) {
      await tx
        .insert(suppressions)
        .values({ workspaceId: input.workspaceId, kind: k.kind, valueKey: k.valueKey, reason: input.reason, note: input.note, createdBy: input.userId })
        .onConflictDoNothing();
    }
    const links = await tx.select({ id: companySources.sourceRecordId }).from(companySources).where(eq(companySources.companyId, c.id));
    await tx.delete(companies).where(eq(companies.id, c.id));
    if (links.length) await tx.delete(sourceRecords).where(inArray(sourceRecords.id, links.map((l) => l.id)));
    return true;
  });
}

