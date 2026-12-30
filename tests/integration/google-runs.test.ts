import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { companies, organization, searchRuns, sourceRecords, user } from "@/db/schema";
import { createPlacesAdapter, type PlacesConfig } from "@/modules/providers/google/places";
import { liveNames, reserveRequests } from "@/modules/providers/google/live";
import { createExport } from "@/modules/exports/service";
import { parseLeadFilters } from "@/modules/leads/filters";
import { listCompanies, placeIdsFor } from "@/modules/leads/queries";
import { DEFAULT_RULES } from "@/modules/leads/scoring";
import { crawlSite } from "@/modules/providers/website/crawler";
import { createRun, getRun, listRunEvents } from "@/modules/runs/repo";
import { executeRun, type RunnerDeps } from "@/modules/runs/runner";
import { SITELESS_NAME } from "@/modules/leads/status";
import { emptyCriteria, normalizeCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { runMigrations } from "../../scripts/migrate";

let ws: string;
let userId: string;
const base: PlacesConfig = { apiKey: null, sample: true, store: "ids_only", fields: "contact", maxQueries: 1, monthlyRequestLimit: 1000, monthlyDetailsLimit: 5000, crawl: true };
const crawl = (url: string) => crawlSite(url, { sleep: async () => {} });

function deps(cfg: PlacesConfig, fetchImpl?: typeof fetch): RunnerDeps {
  const adapter = createPlacesAdapter({ config: () => cfg, crawl, fetchImpl });
  return { db, getAdapter: (k) => (k === "google_places" ? adapter : undefined), sleep: async () => {}, maxAttempts: 1, backoffMs: 1 };
}

async function newRun(maxResults = 100, signals: SearchCriteria["opportunity"]["signals"] = {}, workspaceId = ws) {
  const criteria = normalizeCriteria({
    ...emptyCriteria(),
    industries: ["lojistik"],
    locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
    sources: ["google_places"],
    maxResults,
    opportunity: { ...emptyCriteria().opportunity, signals },
  });
  return createRun({ workspaceId, profileId: null, profileName: "Google deneme", criteria, userId, isDemo: true });
}

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  ws = randomUUID();
  await db.insert(user).values({ id: userId, name: "Selin Koç", email: `${userId}@example.test`, emailVerified: true });
  await db.insert(organization).values({ id: ws, name: "Google", slug: `google-${ws}`, createdAt: new Date() });
});

afterAll(async () => {
  await getPool().end();
});

describe("Google Places ile arama (örnek mod, ids_only)", () => {
  it("Google içeriğini saklamadan firmaları sitelerinden oluşturur", async () => {
    const id = await newRun();
    const status = await executeRun(id, deps(base));
    expect(status).toMatch(/completed/);
    const records = await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id));
    expect(records.length).toBe(42); // 45 sample places minus 3 permanently closed
    expect(records.every((r) => r.isDemo)).toBe(true);
    // Rejected records keep nothing but the place id
    const rejected = records.filter((r) => r.status === "rejected" && r.rejectReason !== "not_storable");
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected.every((r) => JSON.stringify((r.data as { company: object }).company) === "{}")).toBe(true);
    // Nothing from Google's formatted address ("Deneme Sk.") is stored for any record with no site data
    const notStorable = records.filter((r) => r.rejectReason === "not_storable");
    expect(notStorable.length).toBeGreaterThan(0);
    expect(notStorable.every((r) => !(r.data as { company: { name?: string } }).company.name)).toBe(true);
    // Accepted records carry website provenance
    const accepted = records.filter((r) => r.status === "accepted");
    expect(accepted.length).toBeGreaterThan(10);
    for (const r of accepted) {
      const d = r.data as { company: { name: string; website: string }; fields: Record<string, { sourceUrl: string }> };
      expect(d.company.website).toMatch(/\.example\/$/);
      expect(d.fields.name.sourceUrl).toMatch(/\.example\//);
    }
    const rows = await db.select().from(companies).where(eq(companies.workspaceId, ws));
    expect(rows.length).toBe(accepted.length);
    expect(rows.every((c) => c.isDemo && c.name.startsWith("Örnek"))).toBe(true);
    expect(rows.some((c) => c.emails.length > 0)).toBe(true);
    expect(rows.flatMap((c) => c.emails).some((e) => e.startsWith("ayse."))).toBe(false);
    const events = await listRunEvents(id);
    expect(events.some((e) => e.message.includes("uygun kayıt eklenmedi"))).toBe(true);
    expect((await getRun(ws, id))?.usage.google_places.requests).toBe(0);
  });

  it("aylık istek sınırı dolunca kaynağı durdurur", async () => {
    const id = await newRun();
    await db.update(searchRuns).set({ usage: { google_places: { requests: 5, estimatedCostUsd: 0 } } }).where(eq(searchRuns.id, id));
    const run2 = await newRun();
    const fetchImpl = (async () => new Response(JSON.stringify({ places: [] }), { status: 200 })) as unknown as typeof fetch;
    await executeRun(run2, deps({ ...base, apiKey: "k", monthlyRequestLimit: 5 }, fetchImpl));
    const events = await listRunEvents(run2);
    expect(events.some((e) => e.message.includes("istek sınırına ulaşıldı"))).toBe(true);
  });

  it("fırsat kriterleri: sitesiz ve okunamayan firmaları saklar, puanlar, tekrar aramada çoğaltmaz", async () => {
    const ws2 = randomUUID();
    await db.insert(organization).values({ id: ws2, name: "Fırsat", slug: `firsat-${ws2}`, createdAt: new Date() });
    const signals = { activeBusiness: "score", noWebsite: "score", notMobile: "score", noForm: "score", independent: "score" } as const;
    const id = await newRun(100, signals, ws2);
    await executeRun(id, deps(base));
    const rows = await db.select().from(companies).where(eq(companies.workspaceId, ws2));
    const siteless = rows.filter((c) => c.name.startsWith(SITELESS_NAME));
    expect(siteless.length).toBeGreaterThan(0);
    // Nothing from Google is kept: no name, address, phone, place or review numbers
    for (const c of siteless) expect(c).toMatchObject({ website: null, address: null, cityCode: null, phones: [], categories: [] });
    expect(siteless.every((c) => c.opportunity!.find((s) => s.key === "noWebsite")!.result === "match")).toBe(true);
    const unread = rows.filter((c) => c.name === c.domain);
    expect(unread.length).toBeGreaterThan(0);
    expect(unread[0].opportunity!.find((s) => s.key === "notMobile")).toMatchObject({ result: "unknown", note: "Doğrulanamadı: web sitesine ulaşılamadı" });
    expect(new Set(rows.map((c) => c.opportunityScore)).size).toBeGreaterThan(2);
    const raw = JSON.stringify(await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id)));
    expect(raw).not.toMatch(/userRatingCount|publishTime|"reviews"|Örnek Mah\. Deneme Sk\. No:\d+, [^"]*\/İstanbul/);

    await executeRun(await newRun(100, signals, ws2), deps(base));
    expect((await db.select().from(companies).where(eq(companies.workspaceId, ws2))).length).toBe(rows.length);
  });

  it("zorunlu kriter eler ve elenen kaydın bilgisini saklamaz", async () => {
    const ws3 = randomUUID();
    await db.insert(organization).values({ id: ws3, name: "Zorunlu", slug: `zorunlu-${ws3}`, createdAt: new Date() });
    const id = await newRun(100, { notMobile: "required" }, ws3);
    await executeRun(id, deps(base));
    const records = await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id));
    const dropped = records.filter((r) => r.rejectReason === "opportunity");
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.every((r) => JSON.stringify((r.data as { company: object }).company) === "{}")).toBe(true);
    const rows = await db.select().from(companies).where(eq(companies.workspaceId, ws3));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((c) => c.opportunity![0].result !== "fail")).toBe(true);
    const run = await getRun(ws3, id);
    expect(run!.accepted).toBe(records.filter((r) => r.status === "accepted").length);
  });

  it("aynı sitenin çok adresli kayıtlarını arama sonunda zincir olarak eler", async () => {
    const ws4 = randomUUID();
    await db.insert(organization).values({ id: ws4, name: "Zincir", slug: `zincir-${ws4}`, createdAt: new Date() });
    const place = (i: number, host: string) => ({
      id: `p${i}`,
      displayName: { text: `Lojistik ${i}` },
      formattedAddress: `Cadde ${i}, Şişli/İstanbul`,
      addressComponents: [{ longText: "İstanbul", types: ["administrative_area_level_1"] }],
      websiteUri: `https://${host}/`,
    });
    const places = [1, 2, 3].map((i) => place(i, "ornek-012-s0-il34-d3.example")).concat(place(4, "ornek-013-s0-il34-d3.example"));
    const fetchImpl = (async () => new Response(JSON.stringify({ places }), { status: 200 })) as unknown as typeof fetch;
    const id = await newRun(100, { independent: "required" }, ws4);
    await executeRun(id, deps({ ...base, apiKey: "k", monthlyRequestLimit: 100_000 }, fetchImpl));
    const run = await getRun(ws4, id);
    expect(run).toMatchObject({ accepted: 1, rejected: 3 });
    expect(await db.select().from(companies).where(eq(companies.workspaceId, ws4))).toHaveLength(1);
  });

  it("sitesiz firmanın adı canlı alınır; veritabanına ve dışa aktarmaya yazılmaz", async () => {
    const ws5 = randomUUID();
    await db.insert(organization).values({ id: ws5, name: "Canlı", slug: `canli-${ws5}`, createdAt: new Date() });
    await executeRun(await newRun(100, { noWebsite: "required" }, ws5), deps(base));
    const { rows } = await listCompanies(ws5, parseLeadFilters({}), DEFAULT_RULES);
    const siteless = rows.filter((c) => c.name.startsWith(SITELESS_NAME));
    const placeIds = await placeIdsFor(rows);
    expect(placeIds.size).toBe(siteless.length);
    const ids = [...placeIds.values()];
    const names = await liveNames(ws5, ids, { config: base });
    expect(ids.every((id) => names[id].ok)).toBe(true);
    const first = names[ids[0]];
    if (!first.ok) throw new Error("ad yok");
    expect(first.name).toMatch(/^Örnek /);
    const stored = JSON.stringify([await db.select().from(companies).where(eq(companies.workspaceId, ws5)), await db.select().from(sourceRecords).where(eq(sourceRecords.workspaceId, ws5))]);
    expect(stored).not.toContain(first.name);
    const file = await createExport({ workspaceId: ws5, userId, format: "csv", filters: parseLeadFilters({}), includeDemo: true });
    const csv = new TextDecoder().decode(file.data);
    expect(csv).not.toContain(first.name);
    expect(csv).toContain("google.com/maps/place/?q=place_id:");
    // Another workspace cannot look these ids up.
    expect(await liveNames(ws, ids.map((i) => `${i}x`), { config: base })).toEqual({});
    expect(await liveNames(randomUUID(), ids, { config: base })).toEqual({});
  });

  it("gerçek anahtarla yalnızca ad ve adres ister; bulunamayanı ve sınırı bildirir", async () => {
    const ws6 = randomUUID();
    await db.insert(organization).values({ id: ws6, name: "Sınır", slug: `sinir-${ws6}`, createdAt: new Date() });
    const runId = await newRun(10, {}, ws6);
    const add = (id: string) => db.insert(sourceRecords).values({ workspaceId: ws6, runId, providerKey: "google_places", providerRecordId: id, data: {}, status: "accepted", match: {} });
    await add("ChIJvar");
    await add("ChIJyok");
    const seen: { url: string; mask: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, mask: (init.headers as Record<string, string>)["X-Goog-FieldMask"] });
      return url.includes("ChIJvar") ? new Response(JSON.stringify({ displayName: { text: "Çağrı Kuaför" }, formattedAddress: "Şişli/İstanbul" })) : new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;
    const config = { ...base, apiKey: "k", monthlyDetailsLimit: 1_000_000_000 };
    expect(await liveNames(ws6, ["ChIJvar", "ChIJyok", "ChIJbaska"], { config, fetchImpl })).toEqual({
      ChIJvar: { ok: true, name: "Çağrı Kuaför", address: "Şişli/İstanbul" },
      ChIJyok: { ok: false, reason: "not_found" },
    });
    expect(seen).toHaveLength(2);
    expect(seen[0].mask).toBe("displayName,formattedAddress");
    expect(await liveNames(ws6, ["ChIJvar"], { config: { ...config, monthlyDetailsLimit: 1 }, fetchImpl })).toEqual({ ChIJvar: { ok: false, reason: "limit" } });
    expect(seen).toHaveLength(2);
    const month = new Date(Date.UTC(3000 + Math.floor(Math.random() * 5000), 0));
    expect(await reserveRequests(3, 5, db, month)).toBe(true);
    expect(await reserveRequests(3, 5, db, month)).toBe(false);
    expect(await reserveRequests(2, 5, db, month)).toBe(true);
  });
});
