import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { companies, companySources, organization, user } from "@/db/schema";
import { importRunToCompanies } from "@/modules/leads/import";
import { saveScoringRules } from "@/modules/leads/service";
import type { LeadSourceAdapter, SourceItem } from "@/modules/providers/types";
import { createRun, getRun, listRunEvents } from "@/modules/runs/repo";
import { executeRun, type RunnerDeps } from "@/modules/runs/runner";
import { emptyCriteria, normalizeCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { runMigrations } from "../../scripts/migrate";

let userId: string;

const item = (id: string, company: Partial<SourceItem["company"]>): SourceItem => ({
  providerRecordId: id,
  sourceUrl: `https://kaynak.example/${id}`,
  company: { name: "Adsız", categories: ["Nakliye"], location: { cityCode: "34", district: "Şişli" }, ...company },
  fields: { name: { sourceUrl: `https://kaynak.example/${id}`, confidence: "high", verified: false } },
});

function source(key: string, items: SourceItem[], demo = false): LeadSourceAdapter {
  return {
    key,
    displayName: `Sahte ${key}`,
    description: "",
    demo,
    availability: () => ({ state: "ready" }),
    capabilities: () => ({ countries: ["TR"], nativeFilters: [], fields: ["name"], limits: "", cost: "", terms: "" }),
    healthCheck: async () => ({ ok: true, message: "", latencyMs: 0 }),
    fetchPage: async () => ({ items, nextCursor: null, requests: 1 }),
  };
}

const deps = (adapters: LeadSourceAdapter[]): RunnerDeps => {
  const map = new Map(adapters.map((a) => [a.key, a]));
  return { db, getAdapter: (k) => map.get(k), sleep: async () => {}, maxAttempts: 1, backoffMs: 1 };
};

async function newWorkspace() {
  const ws = randomUUID();
  await db.insert(organization).values({ id: ws, name: "Firmalar", slug: `firmalar-${ws}`, createdAt: new Date() });
  return ws;
}

async function run(ws: string, adapters: LeadSourceAdapter[]) {
  const criteria = normalizeCriteria({
    ...emptyCriteria(),
    industries: ["lojistik"],
    locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
    sources: adapters.map((a) => a.key) as SearchCriteria["sources"],
  });
  const id = await createRun({ workspaceId: ws, profileId: null, profileName: "Deneme", criteria, userId, isDemo: false });
  await executeRun(id, deps(adapters));
  return id;
}

const list = (ws: string) => db.select().from(companies).where(eq(companies.workspaceId, ws)).orderBy(companies.name);

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "Ece Yıldız", email: `${userId}@example.test`, emailVerified: true });
});

afterAll(async () => {
  await getPool().end();
});

describe("arama sonuçlarını firmalara aktarma", () => {
  it("kabul edilen kayıtlardan puanlı firmalar oluşturur, elenenleri almaz", async () => {
    const ws = await newWorkspace();
    const id = await run(ws, [
      source("websites", [
        item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example", phones: ["+90 212 000 00 01"] }),
        item("b", { name: "Boğaz Nakliyat" }),
        item("c", { name: "Çankaya Taşıma", location: { cityCode: "06", district: "Çankaya" } }),
      ]),
    ]);
    const rows = await list(ws);
    expect(rows.map((r) => r.name)).toEqual(["Anadolu Lojistik", "Boğaz Nakliyat"]);
    expect(rows[0]).toMatchObject({ domain: "anadolu.example", cityCode: "34", district: "Şişli", status: "new", isDemo: false, lastRunId: id });
    expect(rows[0].score!).toBeGreaterThan(rows[1].score!);
    expect(rows[0].scoreDetails?.length).toBeGreaterThan(0);
    expect(await getRun(ws, id)).toMatchObject({ newCompanies: 2, updatedCompanies: 0 });
    const events = await listRunEvents(id);
    expect(events.some((e) => e.message.includes("2 yeni firma eklendi"))).toBe(true);
  });

  it("aynı alan adını ve aynı il + adı tek firmada birleştirir", async () => {
    const ws = await newWorkspace();
    await run(ws, [source("websites", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" }), item("b", { name: "Boğaz Nakliyat Ltd. Şti." })])]);
    const second = await run(ws, [
      source("csv", [
        item("x", { name: "Anadolu Lojistik Hizmetleri", website: "http://www.anadolu.example/", emails: ["info@anadolu.example"] }),
        item("y", { name: "BOĞAZ NAKLİYAT LTD ŞTİ", address: "Büyükdere Cad. 1" }),
      ]),
    ]);
    const rows = await list(ws);
    expect(rows).toHaveLength(2);
    const anadolu = rows.find((r) => r.domain === "anadolu.example")!;
    expect(anadolu.emails).toEqual(["info@anadolu.example"]);
    expect(anadolu.conflicts).toContain("name");
    expect(rows.find((r) => r.name.startsWith("Boğaz"))?.address).toBe("Büyükdere Cad. 1");
    expect(await getRun(ws, second)).toMatchObject({ newCompanies: 0, updatedCompanies: 2 });
    const links = await db.select().from(companySources).where(eq(companySources.companyId, anadolu.id));
    expect(links.map((l) => l.matchRule).sort()).toEqual(["domain", "new"]);
  });

  it("DEMO kayıtları gerçek firmalarla birleşmez", async () => {
    const ws = await newWorkspace();
    await run(ws, [source("websites", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" })])]);
    await run(ws, [source("demo", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" })], true)]);
    const rows = await list(ws);
    expect(rows.map((r) => r.isDemo).sort()).toEqual([false, true]);
  });

  it("hariç tutulan firmanın verisini değiştirmez", async () => {
    const ws = await newWorkspace();
    await run(ws, [source("websites", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" })])]);
    await db.update(companies).set({ status: "excluded" }).where(eq(companies.workspaceId, ws));
    const id = await run(ws, [source("csv", [item("x", { name: "Anadolu Lojistik", website: "https://anadolu.example", emails: ["yeni@anadolu.example"] })])]);
    const [row] = await list(ws);
    expect(row.emails).toEqual([]);
    expect(row.status).toBe("excluded");
    expect(await getRun(ws, id)).toMatchObject({ newCompanies: 0, updatedCompanies: 0, excludedCompanies: 1 });
  });

  it("tekrar çalıştırıldığında hiçbir şeyi iki kez bağlamaz", async () => {
    const ws = await newWorkspace();
    const id = await run(ws, [source("websites", [item("a", { name: "Anadolu Lojistik" })])]);
    expect(await importRunToCompanies(id, db)).toEqual({ created: 0, updated: 0, excluded: 0, suppressed: 0 });
    expect(await list(ws)).toHaveLength(1);
  });

  it("çalışma alanları birbirinin firmalarını görmez", async () => {
    const ws1 = await newWorkspace();
    const ws2 = await newWorkspace();
    await run(ws1, [source("websites", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" })])]);
    await run(ws2, [source("websites", [item("a", { name: "Anadolu Lojistik", website: "https://anadolu.example" })])]);
    expect(await list(ws1)).toHaveLength(1);
    expect(await list(ws2)).toHaveLength(1);
    const [a] = await list(ws1);
    expect((await db.select().from(companies).where(and(eq(companies.id, a.id), eq(companies.workspaceId, ws2)))).length).toBe(0);
  });

  it("puanlama kuralları değişince puanlar yeniden hesaplanır", async () => {
    const ws = await newWorkspace();
    await run(ws, [source("websites", [item("a", { name: "Anadolu Lojistik" })])]);
    const [before] = await list(ws);
    const { rescored } = await saveScoringRules(ws, { weights: { industry: 0, location: 0, size: 0, keywords: 0, website: 100, contact: 0, completeness: 0, reliability: 0 }, bands: { strong: 80, good: 60, possible: 40 } }, userId);
    expect(rescored).toBe(1);
    const [after] = await list(ws);
    expect(before.score).toBeGreaterThan(0);
    expect(after).toMatchObject({ score: 0, scoreVersion: 2 });
    expect(after.scoreDetails?.map((d) => d.dimension)).toEqual(["website"]);
  });

  it("Türkçe arama anahtarı aksansız eşleşir", async () => {
    const ws = await newWorkspace();
    await run(ws, [source("websites", [item("a", { name: "Işıklar Çağrı Lojistik" })])]);
    const [row] = await list(ws);
    expect(row.searchKey).toContain("isiklar cagri lojistik");
  });
});
