// "Firma web siteleri" source: the websites in the workspace's uploaded CSV lists. Each
// matching company's own public pages are read (robots.txt respected) for role e-mails,
// phones and address. Only the company's own site is stored, with page-level provenance.
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { csvImportRows, csvImports } from "@/db/schema";
import { siteCheckOf, siteToStored } from "@/modules/providers/google/places";
import type { CandidateCompany } from "@/modules/search/match";
import { ProviderError, type LeadSourceAdapter, type SourceItem, type StoredItem } from "../types";
import { crawlSite } from "./crawler";

const PAGE_SIZE = 25;
const crawlEnabled = () => process.env.WEBSITE_CRAWL_ENABLED !== "false";

export function createWebsitesAdapter(crawl: typeof crawlSite = crawlSite): LeadSourceAdapter {
  return {
    key: "websites",
    displayName: "Firma web siteleri",
    description: "Yüklediğiniz CSV listelerindeki web sitelerini okur; kurumsal e-posta, telefon ve adres bilgisini firmanın kendi sayfalarından alır.",
    demo: false,
    availability: () => (crawlEnabled() ? { state: "ready" } : { state: "not_configured", reason: "WEBSITE_CRAWL_ENABLED=false ile kapatıldı." }),
    capabilities: () => ({
      countries: ["TR"],
      nativeFilters: [],
      fields: ["name", "description", "address", "location", "website", "phones", "emails"],
      limits: "Site başına en fazla 3 sayfa, istekler arasında en az 0,5 sn; robots.txt'e uyulur.",
      cost: "Ücretsiz (sunucu kaynağı kullanır).",
      terms: "Yalnızca herkese açık kurumsal sayfalar okunur; kişisel e-postalar alınmaz.",
    }),
    async fetchPage(_criteria, cursor, ctx) {
      if (!ctx.workspaceId) throw new ProviderError("Çalışma alanı belirlenemedi.", false);
      const offset = cursor ? Number(cursor) : 0;
      const rows = await db
        .select({ importId: csvImportRows.importId, rowNumber: csvImportRows.rowNumber, company: csvImportRows.company })
        .from(csvImportRows)
        .innerJoin(csvImports, eq(csvImports.id, csvImportRows.importId))
        .where(and(eq(csvImportRows.workspaceId, ctx.workspaceId), eq(csvImports.status, "active"), sql`${csvImportRows.company} ->> 'website' IS NOT NULL`))
        .orderBy(asc(csvImports.createdAt), asc(csvImportRows.rowNumber))
        .limit(PAGE_SIZE)
        .offset(offset);
      const items: SourceItem[] = rows.map((r) => {
        const c = r.company as unknown as CandidateCompany;
        // Matching uses what the list says; storing uses only what the site itself shows.
        return {
          providerRecordId: `site:${r.importId}:${r.rowNumber}`,
          sourceUrl: c.website ?? null,
          company: { name: c.name, website: c.website, location: c.location ?? null, categories: c.categories ?? [], address: c.address ?? null },
          fields: {},
        };
      });
      return { items, nextCursor: rows.length === PAGE_SIZE ? String(offset + PAGE_SIZE) : null, requests: 0, estimatedCostUsd: 0 };
    },
    async storable(item, { accepted, criteria }): Promise<StoredItem> {
      if (!accepted || !item.company.website) return { company: {}, fields: {} };
      const r = await crawl(item.company.website);
      const site = siteCheckOf(r);
      // With opportunity criteria an unreadable site is kept and shown as "doğrulanamadı".
      if (!r.ok && Object.keys(criteria?.opportunity.signals ?? {}).length) {
        const p = { sourceUrl: null, confidence: "medium", verified: false } as const;
        return { company: { name: item.company.name, website: item.company.website, location: item.company.location }, fields: { name: p, website: p, ...(item.company.location ? { location: p } : {}) }, note: r.reason, site };
      }
      if (!r.ok) return { company: {}, fields: {}, note: r.reason ?? "Web sitesine ulaşılamadı." };
      const stored = siteToStored(item.company.website, r.facts);
      // The site rarely states the legal name; keep the list's name (marked as from the list).
      if (!stored.company.name) {
        stored.company.name = item.company.name;
        stored.fields.name = { sourceUrl: null, confidence: "medium", verified: false };
      }
      if (!stored.company.location && item.company.location) {
        stored.company.location = item.company.location;
        stored.fields.location = { sourceUrl: null, confidence: "low", verified: false };
      }
      return { ...stored, site };
    },
    async healthCheck() {
      return { ok: crawlEnabled(), message: crawlEnabled() ? "Web sitesi okuyucu açık." : "WEBSITE_CRAWL_ENABLED=false.", latencyMs: 0 };
    },
  };
}

export const websitesAdapter = createWebsitesAdapter();
