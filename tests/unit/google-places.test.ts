import { describe, expect, it } from "vitest";
import { buildQueries, createPlacesAdapter, ENDPOINT, locationFromComponents, placeToItem, placesConfig, type PlacesConfig } from "@/modules/providers/google/places";
import { samplePlacesResponse } from "@/modules/providers/google/sample";
import type { SourceItem } from "@/modules/providers/types";
import { emptyCriteria, normalizeCriteria } from "@/modules/search/criteria";

const criteria = normalizeCriteria({
  ...emptyCriteria(),
  industries: ["lojistik"],
  customIndustries: ["gümrük müşavirliği"],
  locations: { scope: "selected", include: [{ cityCode: "34", district: "Şişli" }, { cityCode: "06" }], exclude: [] },
});
const base: PlacesConfig = { apiKey: null, sample: true, store: "ids_only", fields: "contact", maxQueries: 10, monthlyRequestLimit: 1000, monthlyDetailsLimit: 5000, crawl: true };

describe("Google Places sorguları ve eşleme", () => {
  it("sektör × konum Türkçe sorguları üretir ve sınırlar", () => {
    expect(buildQueries(criteria, 10)).toEqual(["lojistik Şişli, İstanbul", "lojistik Ankara", "gümrük müşavirliği Şişli, İstanbul", "gümrük müşavirliği Ankara"]);
    expect(buildQueries(criteria, 3)).toHaveLength(3);
    expect(buildQueries(normalizeCriteria({ ...emptyCriteria(), keywords: { any: ["kargo"], all: [], none: [] } }), 5)).toEqual(["kargo Türkiye"]);
  });
  it("adres bileşenlerinden il ve ilçeyi bulur", () => {
    const loc = (a1: string, a2?: string) =>
      locationFromComponents({ id: "x", addressComponents: [{ longText: a1, types: ["administrative_area_level_1"] }, ...(a2 ? [{ longText: a2, types: ["administrative_area_level_2"] }] : [])] });
    expect(loc("İstanbul", "Şişli")).toEqual({ cityCode: "34", district: "Şişli" });
    expect(loc("Istanbul", "Sisli")).toEqual({ cityCode: "34", district: "Şişli" });
    expect(loc("Ankara", "Bilinmeyen")).toEqual({ cityCode: "06" });
    expect(loc("Bavyera")).toBeNull();
  });
  it("yeri kaynak izli kayda çevirir; e-posta bilinmiyor olarak kalır", () => {
    const item = placeToItem(
      { id: "ChIJ1", displayName: { text: "Anadolu Lojistik" }, formattedAddress: "Şişli/İstanbul", websiteUri: "https://anadolu.com.tr/", nationalPhoneNumber: "0212 555 12 34", addressComponents: [{ longText: "İstanbul", types: ["administrative_area_level_1"] }] },
      false,
    )!;
    expect(item.providerRecordId).toBe("ChIJ1");
    expect(item.sourceUrl).toBe("https://www.google.com/maps/place/?q=place_id:ChIJ1");
    expect(item.company).toMatchObject({ name: "Anadolu Lojistik", phones: ["+90 212 555 12 34"], emails: null, location: { cityCode: "34" } });
    expect(item.fields.name?.confidence).toBe("high");
  });
  it("ortam değişkenlerini güvenli okur", () => {
    expect(placesConfig({ GOOGLE_PLACES_MAX_QUERIES: "999", GOOGLE_PLACES_STORE: "x" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ maxQueries: 50, store: "ids_only", sample: true, apiKey: null });
  });
});

describe("Google Places bağdaştırıcısı", () => {
  it("anahtar yoksa ve örnek mod kapalıysa yapılandırılmamış görünür", () => {
    const a = createPlacesAdapter({ config: () => ({ ...base, sample: false }) });
    expect(a.availability().state).toBe("not_configured");
    expect(a.demo).toBe(false);
  });

  it("örnek modda DEMO işaretli, ücretsiz sayfalar döndürür; sorgular arasında ilerler", async () => {
    const a = createPlacesAdapter({ config: () => base });
    expect(a.demo).toBe(true);
    const p1 = await a.fetchPage(criteria, null, { maxResults: 100, attempt: 1 });
    expect(p1.items.length).toBeGreaterThan(15);
    expect(p1.requests).toBe(0);
    expect(p1.items.every((i) => i.company.name.startsWith("Örnek"))).toBe(true);
    let cursor = p1.nextCursor;
    let pages = 1;
    while (cursor) {
      const p = await a.fetchPage(criteria, cursor, { maxResults: 100, attempt: 1 });
      cursor = p.nextCursor;
      pages++;
    }
    expect(pages).toBe(4 * 3); // 4 queries × 3 pages
  });

  it("gerçek modda doğru başlıklar, alan maskesi ve gövdeyle istek atar; maliyeti bildirir", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify(samplePlacesResponse("lojistik Şişli, İstanbul", null)), { status: 200 });
    }) as unknown as typeof fetch;
    const a = createPlacesAdapter({ config: () => ({ ...base, apiKey: "test-anahtar", sample: false }), fetchImpl });
    expect(a.demo).toBe(false);
    const page = await a.fetchPage(criteria, null, { maxResults: 100, attempt: 1 });
    expect(seen[0].url).toBe(ENDPOINT);
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["X-Goog-Api-Key"]).toBe("test-anahtar");
    expect(headers["X-Goog-FieldMask"]).toContain("places.websiteUri");
    expect(headers["X-Goog-FieldMask"]).toContain("nextPageToken");
    expect(JSON.parse(String(seen[0].init.body))).toEqual({ textQuery: "lojistik Şişli, İstanbul", languageCode: "tr", regionCode: "TR", pageSize: 20 });
    expect(page).toMatchObject({ requests: 1, estimatedCostUsd: 0.035 });
    expect(a.monthlyRequestLimit?.()).toBe(1000);
  });

  it("HTTP hatalarını geçici/kalıcı olarak ayırır", async () => {
    const make = (status: number) =>
      createPlacesAdapter({ config: () => ({ ...base, apiKey: "k" }), fetchImpl: (async () => new Response("{}", { status })) as unknown as typeof fetch });
    await expect(make(429).fetchPage(criteria, null, { maxResults: 10, attempt: 1 })).rejects.toMatchObject({ transient: true });
    await expect(make(503).fetchPage(criteria, null, { maxResults: 10, attempt: 1 })).rejects.toMatchObject({ transient: true });
    await expect(make(403).fetchPage(criteria, null, { maxResults: 10, attempt: 1 })).rejects.toMatchObject({ transient: false, message: expect.stringContaining("anahtar") });
    expect((await make(403).healthCheck()).ok).toBe(false);
  });

  const item: SourceItem = {
    providerRecordId: "ChIJ1",
    sourceUrl: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
    company: { name: "Google'daki Ad", address: "Google adresi", website: "https://anadolu.com.tr/", phones: ["+90 212 555 12 34"], location: { cityCode: "34" } },
    fields: { name: { sourceUrl: null, confidence: "high", verified: false } },
  };
  const crawl = async () => ({
    ok: true as const,
    requests: 2,
    facts: {
      name: { value: "Anadolu Lojistik A.Ş.", url: "https://anadolu.com.tr/" },
      description: null,
      address: null,
      location: null,
      emails: [{ value: "info@anadolu.com.tr", url: "https://anadolu.com.tr/iletisim" }],
      phones: [{ value: "+90 216 444 55 66", url: "https://anadolu.com.tr/iletisim" }],
      pagesRead: [],
    },
  });

  it("ids_only: Google içeriğini saklamaz; saklanan bilgi firmanın sitesinden gelir", async () => {
    const a = createPlacesAdapter({ config: () => base, crawl });
    const rejected = await a.storable!(item, { accepted: false });
    expect(rejected.company).toEqual({});
    const s = await a.storable!(item, { accepted: true });
    expect(s.company).toEqual({ website: "https://anadolu.com.tr/", name: "Anadolu Lojistik A.Ş.", emails: ["info@anadolu.com.tr"], phones: ["+90 216 444 55 66"] });
    expect(JSON.stringify(s)).not.toContain("Google adresi");
    expect(s.fields.emails?.sourceUrl).toBe("https://anadolu.com.tr/iletisim");
  });

  it("ids_only: sitesi okunamayan firma ad olmadan döner (eklenmez)", async () => {
    const a = createPlacesAdapter({ config: () => base, crawl: async () => ({ ok: false as const, reason: "Web sitesine ulaşılamadı.", requests: 1 }) });
    const s = await a.storable!(item, { accepted: true });
    expect(s.company.name).toBeUndefined();
    expect(s.note).toBe("Web sitesine ulaşılamadı.");
  });

  it("full: Google değerlerini korur, siteden e-posta ve telefon ekler", async () => {
    const a = createPlacesAdapter({ config: () => ({ ...base, store: "full" }), crawl });
    const s = await a.storable!(item, { accepted: true });
    expect(s.company).toMatchObject({ name: "Google'daki Ad", address: "Google adresi", emails: ["info@anadolu.com.tr"], phones: ["+90 212 555 12 34", "+90 216 444 55 66"] });
    expect(a.capabilities().terms).toContain("DİKKAT");
  });
});
