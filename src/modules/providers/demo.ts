import { PROVINCES, provinceByCode, type LocationRef } from "@/data/locations";
import { SECTORS, sectorByKey } from "@/data/sectors";
import type { SearchCriteria } from "@/modules/search/criteria";
import { ProviderError, type FieldProvenance, type LeadSourceAdapter, type SourceItem } from "./types";

/**
 * DEMO source: deterministic sample companies for development, testing and demos.
 * Nothing here describes a real company. Names contain "Örnek", web and e-mail addresses use
 * the reserved `.example` domain, phone numbers use the unassigned 000 prefix, and every
 * record is stored with is_demo = true and shown with a DEMO badge.
 */

const PAGE_SIZE = 20;
const SUFFIXES = ["Ltd. Şti.", "A.Ş.", "San. ve Tic. Ltd. Şti.", "", "Kooperatifi"];
const LEGAL = ["ltd", "as", "ltd", "sahis", "kooperatif"] as const;
const DESCRIPTIONS = [
  "Kurumsal müşterilere hizmet veren örnek firma.",
  "Bölgesel bayi ağına sahip örnek işletme.",
  "Perakende ve toptan satış yapan örnek şirket.",
  "Komisyoncu olarak çalışan örnek aracı firma.",
];

/** Small fast deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pickLocation(c: SearchCriteria, r: () => number): LocationRef {
  const pool: LocationRef[] = c.locations.scope === "selected" && c.locations.include.length ? c.locations.include : PROVINCES.map((p) => ({ cityCode: p.code }));
  const base = pool[Math.floor(r() * pool.length)];
  if (base.district) return base;
  const districts = provinceByCode(base.cityCode)?.districts ?? [];
  return { cityCode: base.cityCode, district: districts[Math.floor(r() * districts.length)] };
}

function totalFor(c: SearchCriteria): number {
  return Math.min(Math.ceil(c.maxResults * 1.3), 120);
}

export function generateDemoItem(c: SearchCriteria, index: number): SourceItem {
  const seed = hash(JSON.stringify([c.industries, c.customIndustries, c.locations, c.keywords.any]));
  const r = rng(seed + index * 7919);
  const sectorKeys = c.industries.length ? c.industries : SECTORS.map((s) => s.key);
  // Every 9th record is from an unrelated sector so filtering can be seen working.
  const sector = index % 9 === 8 ? sectorByKey("restoran-kafe")! : sectorByKey(sectorKeys[Math.floor(r() * sectorKeys.length)])!;
  const word = sector.keywords[Math.floor(r() * sector.keywords.length)];
  const n = String(index + 1).padStart(3, "0");
  const suffixIndex = Math.floor(r() * SUFFIXES.length);
  const name = `Örnek ${word.charAt(0).toLocaleUpperCase("tr-TR")}${word.slice(1)} ${n} ${SUFFIXES[suffixIndex]}`.trim();
  const location = index % 11 === 10 ? { cityCode: "65", district: "Tuşba" } : pickLocation(c, r); // some outside the area
  const province = provinceByCode(location.cityCode)?.name ?? "";
  const slug = `ornek-${n}`;
  const hasWebsite = r() > 0.25;
  const hasEmail = hasWebsite && r() > 0.3;
  const employeesKnown = r() > 0.4;
  const url = `https://${slug}.example/`;
  const fields: SourceItem["fields"] = {};
  const prov = (confidence: FieldProvenance["confidence"], sourceUrl: string | null = url): FieldProvenance => ({ sourceUrl, confidence, verified: false });

  const company: SourceItem["company"] = {
    name,
    categories: [`${sector.label} (örnek)`],
    description: DESCRIPTIONS[index % DESCRIPTIONS.length],
    location,
    address: `Örnek Mah. Deneme Cad. No:${(index % 90) + 1}, ${location.district ?? ""} / ${province}`,
    website: hasWebsite ? url : null,
    phones: r() > 0.15 ? [`+90 000 000 ${n.slice(0, 2)} ${n.slice(1)}`] : [],
    emails: hasEmail ? [`info@${slug}.example`] : [],
    employees: employeesKnown ? Math.floor(5 + r() * 400) : null,
    legalType: LEGAL[suffixIndex],
    audience: null,
  };
  fields.name = prov("high");
  fields.categories = prov("medium");
  fields.description = prov("low");
  fields.location = prov("high");
  fields.address = prov("medium");
  if (company.website) fields.website = prov("high");
  if (company.phones?.length) fields.phones = prov("medium");
  if (company.emails?.length) fields.emails = prov("medium");
  if (company.employees !== null) fields.employees = prov("low");
  fields.legalType = prov("medium");

  // Separate generator, so adding these never changes the companies above.
  const s = rng(seed + index * 104_729 + 1);
  const count = Math.floor(s() ** 3 * 600);
  const site: SourceItem["site"] = !hasWebsite
    ? null
    : s() < 0.08
      ? { status: "unread", reason: "web sitesine ulaşılamadı" }
      : {
          status: "ok",
          audit: {
            mobile: s() > 0.4,
            form: s() > 0.45,
            price: s() > 0.7,
            quickContact: s() > 0.5,
            social: s() > 0.4,
            https: s() > 0.2,
            responseMs: Math.round(400 + s() ** 3 * 5000),
            copyrightYear: s() > 0.3 ? new Date().getFullYear() - Math.floor(s() * 6) : null,
          },
        };
  const reviews = { count, rating: count ? Math.round((3 + s() * 2) * 10) / 10 : null, dates: count ? [new Date(Date.now() - Math.floor(s() * 330) * 86_400_000).toISOString()] : [] };

  return { providerRecordId: `demo-${seed.toString(36)}-${n}`, sourceUrl: url, company, fields, site, reviews };
}

const delayMs = () => Number(process.env.DEMO_PROVIDER_DELAY_MS ?? 400);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const demoAdapter: LeadSourceAdapter = {
  key: "demo",
  displayName: "DEMO kaynak (örnek veri)",
  description: "Geliştirme ve deneme için örnek firma üretir. Kayıtların hiçbiri gerçek bir firmaya ait değildir.",
  demo: true,
  availability() {
    return process.env.ENABLE_DEMO_PROVIDER === "false" ? { state: "not_configured", reason: "ENABLE_DEMO_PROVIDER=false ile kapatıldı." } : { state: "ready" };
  },
  capabilities() {
    return {
      countries: ["TR"],
      nativeFilters: ["Sektör", "İl / ilçe"],
      fields: ["name", "categories", "description", "address", "location", "website", "phones", "emails", "employees", "legalType"],
      limits: `Sayfa başına ${PAGE_SIZE} kayıt, arama başına en fazla 120 kayıt.`,
      cost: "Ücretsiz.",
      terms: "Örnek veridir; satış veya iletişim için kullanılamaz.",
    };
  },
  async fetchPage(criteria, cursor, ctx) {
    const page = cursor ? Number(cursor) : 0;
    await sleep(delayMs());
    // Simulates a temporary provider outage on the second page, first try only.
    if (page === 1 && ctx.attempt === 1) throw new ProviderError("DEMO kaynak geçici olarak yanıt vermedi (benzetim).", true);
    const total = Math.min(totalFor(criteria), ctx.maxResults);
    const start = page * PAGE_SIZE;
    const end = Math.min(start + PAGE_SIZE, total);
    const items: SourceItem[] = [];
    for (let i = start; i < end; i++) items.push(generateDemoItem(criteria, i));
    // The source returns one record twice, like real directories sometimes do.
    if (page === 0 && items.length > 3) items.push({ ...items[2] });
    return { items, nextCursor: end < total ? String(page + 1) : null, requests: 1, estimatedCostUsd: 0 };
  },
  async healthCheck() {
    const start = Date.now();
    await sleep(50);
    return { ok: true, message: "DEMO kaynak çalışıyor.", latencyMs: Date.now() - start };
  },
};
