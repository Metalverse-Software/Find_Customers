import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { companies, exportsLog, leadLists, user } from "@/db/schema";
import { provinceByCode } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { recordAudit } from "@/modules/audit/audit";
import { isSuppressed, loadSuppressionSet } from "@/modules/compliance/suppression";
import { leadsHref, type LeadFilters } from "@/modules/leads/filters";
import { getScoringRules } from "@/modules/leads/import";
import { mapsUrl } from "@/modules/providers/google/places";
import { leadConditions, placeIdsFor, tagsForCompanies } from "@/modules/leads/queries";
import { BAND_LABELS, bandFor } from "@/modules/leads/scoring";
import { opportunityReasons, unverifiedSignals } from "@/modules/search/signals";
import { STATUS_LABELS, type CompanyStatus } from "@/modules/leads/status";
import { toCsv, toXlsx, type Table } from "./format";

export const EXPORT_FORMATS = { csv: "CSV (Excel, noktalı virgül)", xlsx: "Excel (XLSX)" } as const;
export type ExportFormat = keyof typeof EXPORT_FORMATS;
export const MAX_EXPORT_ROWS = 10_000;

export const EXPORT_HEADERS = [
  "Firma",
  "Sektör",
  "İl",
  "İlçe",
  "Adres",
  "Web sitesi",
  "Telefon 1",
  "Telefon 2",
  "E-posta 1",
  "E-posta 2",
  "E-posta 3",
  "Fırsat puanı",
  "Fırsat nedenleri",
  "Doğrulanamayan kriterler",
  "Uyum puanı",
  "Bant",
  "Durum",
  "Etiketler",
  "Son kontrol",
  "Google Maps",
  "Örnek veri",
];

/** "+90 212 555 12 34" → "0212 555 12 34": the national form Turkish users dial, and no leading "+" for spreadsheets to treat as a formula. */
export function nationalPhone(p: string | undefined): string | null {
  if (!p) return null;
  return p.startsWith("+90 ") ? `0${p.slice(4)}` : p;
}

const dateFmt = new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Istanbul" });

export type ExportRequest = {
  workspaceId: string;
  userId: string;
  format: ExportFormat;
  filters: LeadFilters;
  includeDemo: boolean;
};

export type ExportResult = { data: Uint8Array; fileName: string; contentType: string; rowCount: number; suppressed: number };

/**
 * Builds the export file for the current /musteriler filters (a list is just the "liste" filter).
 * Never includes excluded companies or anything on the suppression list; sample (DEMO) data
 * only when asked. Every export is logged (exports table + audit event).
 */
export async function createExport(req: ExportRequest, db: Db = defaultDb): Promise<ExportResult> {
  const rules = await getScoringRules(req.workspaceId, db);
  const where = leadConditions(req.workspaceId, { ...req.filters, durum: req.filters.durum === "excluded" ? null : req.filters.durum }, rules);
  where.push(ne(companies.status, "excluded"));
  if (!req.includeDemo) where.push(eq(companies.isDemo, false));
  const rows = await db
    .select()
    .from(companies)
    .where(and(...where))
    .orderBy(sql`${companies.opportunityScore} DESC NULLS LAST`, sql`${companies.score} DESC NULLS LAST`, asc(sql`${companies.name} COLLATE "tr-TR-x-icu"`))
    .limit(MAX_EXPORT_ROWS + 1);
  const set = await loadSuppressionSet(req.workspaceId, db);
  const kept = rows.slice(0, MAX_EXPORT_ROWS).filter((c) => !isSuppressed(set, c));
  const suppressed = Math.min(rows.length, MAX_EXPORT_ROWS) - kept.length;
  if (kept.length === 0) return { data: new Uint8Array(), fileName: "", contentType: "", rowCount: 0, suppressed };
  const [tagMap, placeIds] = await Promise.all([tagsForCompanies(kept.map((c) => c.id), db), placeIdsFor(kept, db)]);

  const table: Table = {
    headers: EXPORT_HEADERS,
    rows: kept.map((c) => {
      const band = bandFor(c.score, rules.bands);
      return [
        c.name,
        (c.sectors.length ? c.sectors.map((k) => sectorByKey(k)?.label ?? k) : c.categories).join(", ") || null,
        c.cityCode ? (provinceByCode(c.cityCode)?.name ?? null) : null,
        c.district,
        c.address,
        c.website,
        nationalPhone(c.phones[0]),
        nationalPhone(c.phones[1]),
        c.emails[0] ?? null,
        c.emails[1] ?? null,
        c.emails[2] ?? null,
        c.opportunityScore,
        opportunityReasons(c.opportunity).join(", ") || null,
        unverifiedSignals(c.opportunity).join(", ") || null,
        c.score,
        band ? BAND_LABELS[band] : null,
        STATUS_LABELS[c.status as CompanyStatus] ?? c.status,
        (tagMap.get(c.id) ?? []).join(", ") || null,
        dateFmt.format(c.lastCheckedAt),
        // Nameless companies: the link is all that may leave the app.
        placeIds.has(c.id) ? mapsUrl(placeIds.get(c.id)!) : null,
        c.isDemo ? "Evet (örnek)" : "Hayır",
      ];
    }),
  };

  let listName: string | null = null;
  if (req.filters.liste) {
    const [l] = await db
      .select({ name: leadLists.name })
      .from(leadLists)
      .where(and(eq(leadLists.workspaceId, req.workspaceId), eq(leadLists.id, req.filters.liste)))
      .limit(1);
    listName = l?.name ?? null;
  }
  const query = leadsHref({ ...req.filters, sayfa: 1 }, "");
  await db.insert(exportsLog).values({
    workspaceId: req.workspaceId,
    userId: req.userId,
    format: req.format,
    filters: { query: query.replace(/^\?/, ""), includeDemo: req.includeDemo, suppressed },
    listId: listName ? req.filters.liste : null,
    listName,
    rowCount: kept.length,
    includesDemo: req.includeDemo && kept.some((c) => c.isDemo),
  });
  await recordAudit(
    { workspaceId: req.workspaceId, actorUserId: req.userId, action: "export.created", targetType: "export", metadata: { format: req.format, rows: kept.length, list: listName } },
    db,
  );

  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Istanbul" }).slice(0, 16).replace(/[-: ]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
  const base = `musteriler-${stamp}`;
  return req.format === "xlsx"
    ? { data: toXlsx(table), fileName: `${base}.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", rowCount: kept.length, suppressed }
    : { data: toCsv(table), fileName: `${base}.csv`, contentType: "text/csv; charset=utf-8", rowCount: kept.length, suppressed };
}

export async function listExports(workspaceId: string, limit = 50, db: Db = defaultDb) {
  return db
    .select({
      id: exportsLog.id,
      format: exportsLog.format,
      filters: exportsLog.filters,
      listName: exportsLog.listName,
      rowCount: exportsLog.rowCount,
      includesDemo: exportsLog.includesDemo,
      createdAt: exportsLog.createdAt,
      userName: user.name,
    })
    .from(exportsLog)
    .leftJoin(user, eq(user.id, exportsLog.userId))
    .where(eq(exportsLog.workspaceId, workspaceId))
    .orderBy(desc(exportsLog.createdAt))
    .limit(limit);
}

/** How many companies the current filters would export, with and without sample data. */
export async function exportPreview(workspaceId: string, filters: LeadFilters, db: Db = defaultDb) {
  const rules = await getScoringRules(workspaceId, db);
  const where = leadConditions(workspaceId, { ...filters, durum: filters.durum === "excluded" ? null : filters.durum }, rules);
  where.push(ne(companies.status, "excluded"));
  const [r] = await db
    .select({ total: sql<number>`count(*)::int`, demo: sql<number>`count(*) FILTER (WHERE ${companies.isDemo})::int` })
    .from(companies)
    .where(and(...where));
  return { total: r?.total ?? 0, demo: r?.demo ?? 0 };
}
