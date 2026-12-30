// Google Places (New) Text Search adapter.
// Docs: https://developers.google.com/maps/documentation/places/web-service/text-search
// Terms: only place_id may be stored indefinitely (lat/lng up to 30 days). By default
// (GOOGLE_PLACES_STORE=ids_only) the app uses Google to *find* companies and to filter them,
// and stores only what the company publishes on its own website, plus the place_id.
import { PROVINCES, provinceByCode, type LocationRef } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { trSearchKey } from "@/lib/tr/normalize";
import type { SearchCriteria } from "@/modules/search/criteria";
import type { SignalKey } from "@/modules/search/signals";
import { isOwnWebsite } from "@/lib/own-website";
import { SITELESS_NAME } from "@/modules/leads/status";
import type { CandidateCompany } from "@/modules/search/match";
import { hostOf } from "../website/extract";
import { ProviderError, type FieldProvenance, type LeadSourceAdapter, type SiteCheck, type SourceItem, type StoredItem } from "../types";
import { normalizeTrPhone } from "../website/extract";
import { crawlSite, type CrawlOptions, type CrawlResult, type SiteFacts } from "../website/crawler";
import { samplePlacesResponse } from "./sample";
import type { PlaceResult, PlacesResponse } from "./types";

export const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";

const BASIC_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.types",
  "places.primaryTypeDisplayName",
  "places.businessStatus",
  "nextPageToken",
];
const CONTACT_MASK = [...BASIC_MASK, "places.websiteUri", "places.nationalPhoneNumber"];

/** USD per request, first price tier (Google price list, October 2026). Shown as an estimate only. */
export const PRICE_PER_REQUEST = { basic: 0.032, contact: 0.035, reviews: 0.04 } as const;

/**
 * Review fields are requested only when a chosen criterion needs them. Rating and count cost
 * the same as website/phone (Enterprise); review dates move the request to Enterprise + Atmosphere.
 * With GOOGLE_PLACES_FIELDS=basic nothing is added, so the price the owner chose is kept.
 */
export function maskFor(c: Pick<PlacesConfig, "fields">, signals: Partial<Record<SignalKey, unknown>>): { mask: string[]; price: number; reviews: boolean } {
  if (c.fields !== "contact") return { mask: BASIC_MASK, price: PRICE_PER_REQUEST.basic, reviews: false };
  const dates = Boolean(signals.activeBusiness);
  const reviews = dates || Boolean(signals.reviewRange);
  return {
    mask: [...CONTACT_MASK, ...(reviews ? ["places.rating", "places.userRatingCount"] : []), ...(dates ? ["places.reviews"] : [])],
    price: dates ? PRICE_PER_REQUEST.reviews : PRICE_PER_REQUEST.contact,
    reviews,
  };
}

export type PlacesConfig = {
  apiKey: string | null;
  sample: boolean;
  store: "ids_only" | "full";
  fields: "basic" | "contact";
  maxQueries: number;
  monthlyRequestLimit: number;
  /** Live name lookups per month (Place Details); separate free allowance from searches. */
  monthlyDetailsLimit: number;
  crawl: boolean;
};

export function placesConfig(e: NodeJS.ProcessEnv = process.env): PlacesConfig {
  const n = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : d);
  return {
    apiKey: e.GOOGLE_PLACES_API_KEY?.trim() || null,
    sample: e.GOOGLE_PLACES_SAMPLE !== "false", // on by default until a key is set
    store: e.GOOGLE_PLACES_STORE === "full" ? "full" : "ids_only",
    fields: e.GOOGLE_PLACES_FIELDS === "basic" ? "basic" : "contact",
    maxQueries: Math.min(n(e.GOOGLE_PLACES_MAX_QUERIES, 10), 50),
    monthlyRequestLimit: n(e.GOOGLE_PLACES_MONTHLY_REQUEST_LIMIT, 1000),
    monthlyDetailsLimit: n(e.GOOGLE_PLACES_MONTHLY_DETAILS_LIMIT, 5000),
    crawl: e.WEBSITE_CRAWL_ENABLED !== "false",
  };
}

/** Builds Turkish text queries: one per (business term × location), capped. */
export function buildQueries(c: SearchCriteria, max: number): string[] {
  const terms = [
    ...c.industries.map((k) => sectorByKey(k)?.keywords[0] ?? k),
    ...c.customIndustries,
    ...(c.industries.length || c.customIndustries.length ? [] : c.keywords.any),
  ].filter(Boolean);
  const places =
    c.locations.scope === "selected" && c.locations.include.length
      ? c.locations.include.map((l) => {
          const p = provinceByCode(l.cityCode)?.name ?? "";
          return l.district ? `${l.district}, ${p}` : p;
        })
      : ["Türkiye"];
  const out: string[] = [];
  for (const t of terms.length ? terms : ["firma"]) for (const p of places) if (out.length < max) out.push(`${t} ${p}`.trim());
  return [...new Set(out)];
}

type Cursor = { q: number; t: string | null };
const readCursor = (s: string | null): Cursor => {
  if (!s) return { q: 0, t: null };
  try {
    const c = JSON.parse(s) as Cursor;
    return { q: Math.max(0, Number(c.q) || 0), t: c.t ?? null };
  } catch {
    return { q: 0, t: null };
  }
};

/** Province and district from Google address components (Turkish-insensitive). */
export function locationFromComponents(place: PlaceResult): LocationRef | null {
  const comps = place.addressComponents ?? [];
  const admin1 = comps.find((x) => x.types.includes("administrative_area_level_1"))?.longText;
  const admin2 = comps.find((x) => x.types.includes("administrative_area_level_2"))?.longText;
  if (!admin1) return null;
  const key = trSearchKey(admin1.replace(/\s+(ili|province)$/i, ""));
  const p = PROVINCES.find((x) => trSearchKey(x.name) === key);
  if (!p) return null;
  const d = admin2 ? p.districts.find((x) => trSearchKey(x) === trSearchKey(admin2)) : undefined;
  return d ? { cityCode: p.code, district: d } : { cityCode: p.code };
}

export const mapsUrl = (placeId: string) => `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;

export function placeToItem(place: PlaceResult, sample: boolean, asked: { contact: boolean; reviews: boolean } = { contact: true, reviews: false }): SourceItem | null {
  if (!place.id || !place.displayName?.text) return null;
  const url = mapsUrl(place.id);
  const prov = (confidence: FieldProvenance["confidence"]): FieldProvenance => ({ sourceUrl: url, confidence, verified: false });
  const phone = place.nationalPhoneNumber ? normalizeTrPhone(place.nationalPhoneNumber, sample) : null;
  const location = locationFromComponents(place);
  const company: CandidateCompany = {
    name: place.displayName.text,
    categories: place.primaryTypeDisplayName?.text ? [place.primaryTypeDisplayName.text] : [],
    location,
    address: place.formattedAddress ?? null,
    // Not requested = unknown; a social media page is not a website of its own.
    website: !asked.contact ? undefined : isOwnWebsite(place.websiteUri) ? place.websiteUri : null,
    phones: phone ? [phone] : [],
    emails: null, // Places has no e-mail; unknown, not "none"
  };
  const fields: SourceItem["fields"] = { name: prov("high") };
  if (company.categories?.length) fields.categories = prov("medium");
  if (location) fields.location = prov("high");
  if (company.address) fields.address = prov("high");
  if (company.website) fields.website = prov("medium");
  if (phone) fields.phones = prov("medium");
  const reviews = asked.reviews
    ? { count: place.userRatingCount ?? 0, rating: place.rating ?? null, dates: (place.reviews ?? []).flatMap((r) => (r.publishTime ? [r.publishTime] : [])) }
    : null;
  return { providerRecordId: place.id, sourceUrl: url, company, fields, reviews };
}

/** Builds what may be stored from the company's own website (first-party, public data). */
export function siteToStored(website: string, f: SiteFacts): StoredItem {
  const company: Partial<CandidateCompany> = { website };
  const fields: StoredItem["fields"] = { website: { sourceUrl: website, confidence: "high", verified: false } };
  const at = (url: string, confidence: FieldProvenance["confidence"]): FieldProvenance => ({ sourceUrl: url, confidence, verified: false });
  if (f.name) {
    company.name = f.name.value;
    fields.name = at(f.name.url, "medium");
  }
  if (f.description) {
    company.description = f.description.value;
    fields.description = at(f.description.url, "low");
  }
  if (f.address) {
    company.address = f.address.value;
    fields.address = at(f.address.url, "medium");
  }
  if (f.location) {
    company.location = f.location.value;
    fields.location = at(f.location.url, "medium");
  }
  if (f.emails.length) {
    company.emails = f.emails.map((e) => e.value);
    fields.emails = at(f.emails[0].url, "high");
  }
  if (f.phones.length) {
    company.phones = f.phones.map((p) => p.value);
    fields.phones = at(f.phones[0].url, "medium");
  }
  return { company, fields };
}

export function siteCheckOf(r: CrawlResult): SiteCheck | null {
  if (!r.ok) return { status: "unread", reason: r.reason.charAt(0).toLocaleLowerCase("tr-TR") + r.reason.slice(1).replace(/\.$/, "") };
  return r.audit ? { status: "ok", audit: r.audit } : null;
}

export type PlacesDeps = {
  config?: () => PlacesConfig;
  fetchImpl?: typeof fetch;
  crawl?: (url: string, o?: CrawlOptions) => ReturnType<typeof crawlSite>;
};

export function createPlacesAdapter(deps: PlacesDeps = {}): LeadSourceAdapter {
  const cfg = deps.config ?? (() => placesConfig());
  const doFetch = deps.fetchImpl ?? ((u, i) => fetch(u, i));
  const crawl = deps.crawl ?? crawlSite;
  const sampleMode = () => {
    const c = cfg();
    return !c.apiKey && c.sample;
  };

  async function search(query: string, pageToken: string | null, c: PlacesConfig, pageSize = 20, mask?: string[]): Promise<PlacesResponse> {
    if (!c.apiKey) return samplePlacesResponse(query, pageToken, pageSize);
    let res: Response;
    try {
      res = await doFetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": c.apiKey,
          "X-Goog-FieldMask": (mask ?? (c.fields === "contact" ? CONTACT_MASK : BASIC_MASK)).join(","),
        },
        body: JSON.stringify({ textQuery: query, languageCode: "tr", regionCode: "TR", pageSize, ...(pageToken ? { pageToken } : {}) }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new ProviderError("Google Places'a bağlanılamadı.", true);
    }
    if (res.status === 429) throw new ProviderError("Google Places istek sınırına ulaşıldı.", true);
    if (res.status >= 500) throw new ProviderError("Google Places geçici olarak yanıt vermiyor.", true);
    if (res.status === 401 || res.status === 403)
      throw new ProviderError("Google Places anahtarı reddedildi. Anahtarı ve Google Cloud'da “Places API (New)” hizmetinin açık olduğunu kontrol edin.", false);
    if (!res.ok) throw new ProviderError(`Google Places isteği geçersiz (HTTP ${res.status}).`, false);
    return (await res.json()) as PlacesResponse;
  }

  return {
    key: "google_places",
    displayName: "Google Places",
    description: "Google Haritalar'daki işletmeleri il/ilçe ve sektöre göre bulur (resmî API).",
    get demo() {
      return sampleMode();
    },
    availability() {
      const c = cfg();
      if (c.apiKey || c.sample) return { state: "ready" };
      return { state: "not_configured", reason: "GOOGLE_PLACES_API_KEY tanımlı değil (örnek mod GOOGLE_PLACES_SAMPLE=false ile kapatılmış)." };
    },
    capabilities() {
      const c = cfg();
      return {
        countries: ["TR"],
        nativeFilters: ["Sektör / anahtar kelime (metin araması)", "İl / ilçe (metin araması)"],
        fields: c.store === "full" ? ["name", "categories", "address", "location", "website", "phones"] : ["website", "emails", "phones", "address", "description"],
        limits: `Sorgu başına en fazla 60 sonuç (3 sayfa). Arama başına en fazla ${c.maxQueries} sorgu. Aylık ${c.monthlyRequestLimit.toLocaleString("tr-TR")} istek sınırı.`,
        cost: `İstek başına yaklaşık $${PRICE_PER_REQUEST[c.fields].toFixed(3)} (${c.fields === "contact" ? "Text Search Enterprise: web sitesi ve telefon dahil" : "Text Search Pro"}). Google'ın aylık ücretsiz kullanımı fiyat listesine göre değişir.`,
        terms:
          c.store === "full"
            ? "DİKKAT: Google verisini saklama modu açık (GOOGLE_PLACES_STORE=full). Google şartları yalnızca place_id'nin saklanmasına izin verir."
            : "Google verisi yalnızca firmaları bulmak ve süzmek için kullanılır; saklanan bilgiler firmanın kendi web sitesinden gelir. Yalnızca place_id saklanır.",
      };
    },
    monthlyRequestLimit() {
      const c = cfg();
      return c.apiKey ? c.monthlyRequestLimit : null; // sample mode costs nothing
    },
    async fetchPage(criteria, cursor) {
      const c = cfg();
      const queries = buildQueries(criteria, c.maxQueries);
      const cur = readCursor(cursor);
      if (cur.q >= queries.length) return { items: [], nextCursor: null, requests: 0 };
      const plan = maskFor(c, criteria.opportunity.signals);
      const res = await search(queries[cur.q], cur.t, c, 20, plan.mask);
      const items = (res.places ?? [])
        .filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY")
        .map((p) => placeToItem(p, !c.apiKey, { contact: c.fields === "contact", reviews: plan.reviews }))
        .filter((x): x is SourceItem => x !== null);
      const next: Cursor | null = res.nextPageToken ? { q: cur.q, t: res.nextPageToken } : cur.q + 1 < queries.length ? { q: cur.q + 1, t: null } : null;
      const real = Boolean(c.apiKey);
      return { items, nextCursor: next ? JSON.stringify(next) : null, requests: real ? 1 : 0, estimatedCostUsd: real ? plan.price : 0 };
    },
    async storable(item, { accepted, criteria }) {
      const c = cfg();
      if (c.store === "full" && !accepted) return { company: item.company, fields: item.fields };
      if (!accepted) return { company: {}, fields: {} }; // only the place_id (record id) is kept
      const website = item.company.website;
      let site: StoredItem | null = null;
      let note: string | null = null;
      let check: SiteCheck | null = null;
      const signals = criteria?.opportunity.signals ?? {};
      if (website && c.crawl) {
        const r = await crawl(website);
        if (r.ok) site = siteToStored(website, r.facts);
        else note = r.reason;
        check = siteCheckOf(r);
      } else if (!website) note = "Google kaydında web sitesi yok.";
      else note = "Web sitesi okuma kapalı (WEBSITE_CRAWL_ENABLED=false).";

      if (c.store === "full") {
        // Google values first; the website fills e-mails and adds phones.
        const company = { ...item.company };
        const fields = { ...item.fields };
        if (site?.company.emails?.length) {
          company.emails = site.company.emails;
          fields.emails = site.fields.emails;
        }
        if (site?.company.phones?.length) company.phones = [...new Set([...(company.phones ?? []), ...site.company.phones])];
        if (!company.description && site?.company.description) {
          company.description = site.company.description;
          fields.description = site.fields.description;
        }
        return { company, fields, note, site: check };
      }
      if (!site?.company.name && website && Object.keys(signals).length) {
        // Keep it, with its address as the name, so it shows as "doğrulanamadı" instead of vanishing.
        return { company: { ...(site?.company ?? { website }), name: hostOf(website) ?? website }, fields: site?.fields ?? {}, note, site: check };
      }
      if (!website && c.fields === "contact" && (signals.noWebsite || criteria?.website === "none")) {
        // Google's name may not be stored; screens fetch it live by place id (see live.ts).
        return { company: { name: `${SITELESS_NAME} (${item.providerRecordId.slice(-6)})`, website: null }, fields: {}, note };
      }
      if (!site?.company.name) return { company: website ? { website } : {}, fields: {}, note: note ?? "Firmanın sitesinde firma adı bulunamadı." };
      return { ...site, note, site: check };
    },
    async healthCheck() {
      const c = cfg();
      const started = Date.now();
      if (!c.apiKey) {
        return c.sample
          ? { ok: true, message: "Örnek veri modunda çalışıyor (API anahtarı yok). Kayıtlar DEMO olarak işaretlenir.", latencyMs: 0 }
          : { ok: false, message: "GOOGLE_PLACES_API_KEY tanımlı değil.", latencyMs: 0 };
      }
      try {
        // IDs-only field mask: this check is billed under the free "Essentials (IDs Only)" SKU.
        await search("lojistik İstanbul", null, c, 1, ["places.id"]);
        return { ok: true, message: "Google Places bağlantısı çalışıyor.", latencyMs: Date.now() - started };
      } catch (err) {
        return { ok: false, message: err instanceof ProviderError ? err.message : "Bağlantı başarısız.", latencyMs: Date.now() - started };
      }
    },
  };
}

export const googlePlacesAdapter = createPlacesAdapter();
