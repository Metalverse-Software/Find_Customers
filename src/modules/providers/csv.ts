// "CSV içe aktarma" source: rows of the workspace's active uploaded lists, filtered by the
// search criteria like any other source. No network requests, no cost.
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { csvImportRows, csvImports } from "@/db/schema";
import type { CandidateCompany } from "@/modules/search/match";
import { ProviderError, type CompanyField, type FieldProvenance, type LeadSourceAdapter, type SourceItem } from "./types";

const PAGE_SIZE = 200;

/** Provenance for a value the user uploaded: medium confidence, not verified, no public URL. */
function fieldsOf(c: CandidateCompany): Partial<Record<CompanyField, FieldProvenance>> {
  const p: FieldProvenance = { sourceUrl: null, confidence: "medium", verified: false };
  const out: Partial<Record<CompanyField, FieldProvenance>> = { name: p };
  if (c.website) out.website = p;
  if (c.phones?.length) out.phones = p;
  if (c.emails?.length) out.emails = p;
  if (c.address) out.address = p;
  if (c.location) out.location = p;
  if (c.categories?.length) out.categories = p;
  if (c.description) out.description = p;
  if (c.employees) out.employees = p;
  return out;
}

export const csvAdapter: LeadSourceAdapter = {
  key: "csv",
  displayName: "CSV içe aktarma",
  description: "Yüklediğiniz firma listeleri (Dışa Aktarımlar > CSV listeleri) arama kriterlerine göre süzülür.",
  demo: false,
  availability: () => ({ state: "ready" }),
  capabilities: () => ({
    countries: ["TR"],
    nativeFilters: [],
    fields: ["name", "categories", "description", "address", "location", "website", "phones", "emails", "employees"],
    limits: "Dosya başına en fazla 5 MB ve 20.000 satır.",
    cost: "Ücretsiz.",
    terms: "Yüklediğiniz verinin işleme hakkı size aittir; kişisel görünen e-postalar alınmaz.",
  }),
  async fetchPage(_criteria, cursor, ctx) {
    if (!ctx.workspaceId) throw new ProviderError("Çalışma alanı belirlenemedi.", false);
    const offset = cursor ? Number(cursor) : 0;
    const rows = await db
      .select({ id: csvImportRows.id, importId: csvImportRows.importId, rowNumber: csvImportRows.rowNumber, company: csvImportRows.company, fileName: csvImports.fileName })
      .from(csvImportRows)
      .innerJoin(csvImports, eq(csvImports.id, csvImportRows.importId))
      .where(and(eq(csvImportRows.workspaceId, ctx.workspaceId), eq(csvImports.status, "active")))
      .orderBy(asc(csvImports.createdAt), asc(csvImportRows.rowNumber))
      .limit(PAGE_SIZE)
      .offset(offset);
    const items: SourceItem[] = rows.map((r) => {
      const company = r.company as unknown as CandidateCompany;
      return { providerRecordId: `${r.importId}:${r.rowNumber}`, sourceUrl: null, company, fields: fieldsOf(company) };
    });
    return { items, nextCursor: rows.length === PAGE_SIZE ? String(offset + PAGE_SIZE) : null, requests: 0, estimatedCostUsd: 0 };
  },
  async healthCheck() {
    return { ok: true, message: "CSV listeleri veritabanından okunur; dış bağlantı gerekmez.", latencyMs: 0 };
  },
};
