import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { companies, organization, searchRuns, sourceRecords, user } from "@/db/schema";
import { createPlacesAdapter, type PlacesConfig } from "@/modules/providers/google/places";
import { crawlSite } from "@/modules/providers/website/crawler";
import { createRun, getRun, listRunEvents } from "@/modules/runs/repo";
import { executeRun, type RunnerDeps } from "@/modules/runs/runner";
import { emptyCriteria, normalizeCriteria } from "@/modules/search/criteria";
import { runMigrations } from "../../scripts/migrate";

let ws: string;
let userId: string;
const base: PlacesConfig = { apiKey: null, sample: true, store: "ids_only", fields: "contact", maxQueries: 1, monthlyRequestLimit: 1000, crawl: true };
const crawl = (url: string) => crawlSite(url, { sleep: async () => {} });

function deps(cfg: PlacesConfig, fetchImpl?: typeof fetch): RunnerDeps {
  const adapter = createPlacesAdapter({ config: () => cfg, crawl, fetchImpl });
  return { db, getAdapter: (k) => (k === "google_places" ? adapter : undefined), sleep: async () => {}, maxAttempts: 1, backoffMs: 1 };
}

async function newRun(maxResults = 100) {
  const criteria = normalizeCriteria({
    ...emptyCriteria(),
    industries: ["lojistik"],
    locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
    sources: ["google_places"],
    maxResults,
  });
  return createRun({ workspaceId: ws, profileId: null, profileName: "Google deneme", criteria, userId, isDemo: true });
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
});
