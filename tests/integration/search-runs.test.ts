import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { organization, searchRuns, sourceRecords, user } from "@/db/schema";
import { ProviderError, type LeadSourceAdapter, type SourceItem } from "@/modules/providers/types";
import { createRun, getRun, listRunEvents, requestCancel, upsertProviderSetting } from "@/modules/runs/repo";
import { executeRun, type RunnerDeps } from "@/modules/runs/runner";
import { emptyCriteria, normalizeCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { runMigrations } from "../../scripts/migrate";

let ws: string;
let userId: string;

const item = (n: number, over: Partial<SourceItem["company"]> = {}): SourceItem => ({
  providerRecordId: `rec-${n}`,
  sourceUrl: `https://kaynak.example/${n}`,
  company: { name: `Test Lojistik ${n}`, categories: ["Nakliye"], location: { cityCode: "34", district: "Şişli" }, ...over },
  fields: { name: { sourceUrl: `https://kaynak.example/${n}`, confidence: "high", verified: false } },
});

/** A fake source: `pages` lists what each page returns or throws. */
function fake(key: string, pages: (SourceItem[] | Error | ((attempt: number) => SourceItem[] | Error))[], opts: { demo?: boolean; onPage?: (i: number) => Promise<void> } = {}): LeadSourceAdapter {
  return {
    key,
    displayName: `Sahte ${key}`,
    description: "",
    demo: opts.demo ?? false,
    availability: () => ({ state: "ready" }),
    capabilities: () => ({ countries: ["TR"], nativeFilters: [], fields: ["name"], limits: "", cost: "", terms: "" }),
    healthCheck: async () => ({ ok: true, message: "", latencyMs: 0 }),
    async fetchPage(_c, cursor, ctx) {
      const i = cursor ? Number(cursor) : 0;
      await opts.onPage?.(i);
      const spec = pages[i];
      const value = typeof spec === "function" ? spec(ctx.attempt) : spec;
      if (value instanceof Error) throw value;
      return { items: value, nextCursor: i + 1 < pages.length ? String(i + 1) : null, requests: 1 };
    },
  };
}

function deps(adapters: LeadSourceAdapter[]): RunnerDeps {
  const map = new Map(adapters.map((a) => [a.key, a]));
  return { db, getAdapter: (k) => map.get(k), sleep: async () => {}, maxAttempts: 3, backoffMs: 1 };
}

async function newRun(sources: string[], over: Partial<SearchCriteria> = {}) {
  const criteria = normalizeCriteria({
    ...emptyCriteria(),
    industries: ["lojistik"],
    locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
    ...over,
    sources: sources as SearchCriteria["sources"],
  });
  return createRun({ workspaceId: ws, profileId: null, profileName: "Deneme", criteria, userId, isDemo: false });
}

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  ws = randomUUID();
  await db.insert(user).values({ id: userId, name: "Deniz Arslan", email: `${userId}@example.test`, emailVerified: true });
  await db.insert(organization).values({ id: ws, name: "Runs", slug: `runs-${ws}`, createdAt: new Date() });
});

afterAll(async () => {
  await getPool().end();
});

describe("arama işi yürütücü", () => {
  it("sonuçları süzer, kaynağıyla saklar ve sayaçları tutar", async () => {
    const id = await newRun(["demo"]);
    const pages = [[item(1), item(2), item(3, { location: { cityCode: "06", district: "Çankaya" } }), item(1)], [item(4)]];
    expect(await executeRun(id, deps([fake("demo", pages, { demo: true })]))).toBe("completed");
    const run = await getRun(ws, id);
    expect(run).toMatchObject({ status: "completed", discovered: 5, accepted: 3, rejected: 1, duplicates: 1 });
    expect(run?.startedAt).toBeTruthy();
    expect(run?.finishedAt).toBeTruthy();
    expect(run?.usage.demo.requests).toBe(2);
    const records = await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id));
    expect(records).toHaveLength(4);
    expect(records.every((r) => r.isDemo && r.sourceUrl?.startsWith("https://kaynak.example/"))).toBe(true);
    expect(records.find((r) => r.providerRecordId === "rec-3")).toMatchObject({ status: "rejected", rejectReason: "location" });
  });

  it("geçici hatayı geri çekilerek yeniden dener ve uyarı yazar", async () => {
    const id = await newRun(["websites"]);
    const flaky = (attempt: number) => (attempt < 3 ? new ProviderError("Geçici kesinti.", true) : [item(1)]);
    expect(await executeRun(id, deps([fake("websites", [flaky])]))).toBe("completed_with_warnings");
    const run = await getRun(ws, id);
    expect(run).toMatchObject({ accepted: 1, warnings: 2, errors: 0 });
  });

  it("kalıcı hatada yeniden denemez; önceki sayfalar korunur", async () => {
    const id = await newRun(["websites"]);
    let calls = 0;
    const permanent = () => {
      calls++;
      return new ProviderError("Yetkisiz anahtar.", false);
    };
    expect(await executeRun(id, deps([fake("websites", [[item(1), item(2)], permanent])]))).toBe("completed_with_warnings");
    expect(calls).toBe(1);
    expect((await getRun(ws, id))?.accepted).toBe(2);
  });

  it("bir kaynak çökse de diğer kaynağın sonuçları kaybolmaz", async () => {
    const id = await newRun(["websites", "csv"]);
    const status = await executeRun(id, deps([fake("websites", [new ProviderError("Kapalı.", false)]), fake("csv", [[item(7)]])]));
    expect(status).toBe("completed_with_warnings");
    expect((await getRun(ws, id))?.accepted).toBe(1);
  });

  it("hiç sonuç yokken tüm kaynaklar çökerse başarısız olur", async () => {
    const id = await newRun(["websites"]);
    expect(await executeRun(id, deps([fake("websites", [new ProviderError("Kapalı.", false)])]))).toBe("failed");
  });

  it("kullanılabilir kaynak yoksa başarısız olur ve nedenini yazar", async () => {
    const id = await newRun(["google_places"]);
    const planned: LeadSourceAdapter = { ...fake("google_places", []), availability: () => ({ state: "not_implemented", phase: 5 }) };
    expect(await executeRun(id, deps([planned]))).toBe("failed");
    const events = await listRunEvents(id);
    expect(events.map((e) => e.message).join(" ")).toMatch(/Faz 5/);
  });

  it("çalışma alanında kapatılan kaynak atlanır", async () => {
    const id = await newRun(["google_places", "csv"]);
    await upsertProviderSetting(ws, "google_places", { enabled: false });
    await executeRun(id, deps([fake("google_places", [[item(1)]]), fake("csv", [[item(2)]])]));
    const records = await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id));
    expect(records.map((r) => r.providerKey)).toEqual(["csv"]);
  });

  it("çalışırken durdurulunca o ana kadarki sonuçları saklayıp iptal edilir", async () => {
    const id = await newRun(["websites"]);
    const adapter = fake("websites", [[item(1)], [item(2)], [item(3)]], {
      onPage: async (i) => {
        if (i === 1) await requestCancel(ws, id);
      },
    });
    expect(await executeRun(id, deps([adapter]))).toBe("cancelled");
    const run = await getRun(ws, id);
    expect(run?.accepted).toBeGreaterThanOrEqual(1);
    expect(run?.accepted).toBeLessThan(3);
  });

  it("sıradaki iş iptal edilirse hiç çalışmaz", async () => {
    const id = await newRun(["websites"]);
    expect(await requestCancel(ws, id)).toBe("cancelled");
    let called = false;
    await executeRun(id, deps([fake("websites", [[item(1)]], { onPage: async () => void (called = true) })]));
    expect(called).toBe(false);
    expect((await getRun(ws, id))?.status).toBe("cancelled");
  });

  it("bitmiş iş tekrar çalıştırılmaz; yarıda kalan iş kayıtları çoğaltmadan sürer", async () => {
    const id = await newRun(["websites"]);
    const adapter = fake("websites", [[item(1), item(2)]]);
    await executeRun(id, deps([adapter]));
    expect(await executeRun(id, deps([adapter]))).toBe("completed");
    expect((await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id))).length).toBe(2);

    // Simulate a worker crash mid-run: status still "running".
    const id2 = await newRun(["websites"]);
    await executeRun(id2, deps([adapter]));
    await db.update(searchRuns).set({ status: "running", finishedAt: null }).where(eq(searchRuns.id, id2));
    await executeRun(id2, deps([adapter]));
    expect((await db.select().from(sourceRecords).where(eq(sourceRecords.runId, id2))).length).toBe(2);
    expect((await listRunEvents(id2)).some((e) => e.message.includes("yeniden başlatıldı"))).toBe(true);
  });

  it("en fazla sonuç sınırına uyar", async () => {
    const id = await newRun(["websites"], { maxResults: 10 });
    const many = Array.from({ length: 8 }, (_, i) => item(100 + i));
    const more = Array.from({ length: 8 }, (_, i) => item(200 + i));
    await executeRun(id, deps([fake("websites", [many, more, more])]));
    expect((await getRun(ws, id))?.discovered).toBe(10);
  });

  it("başka çalışma alanından iş durdurulamaz veya okunamaz", async () => {
    const id = await newRun(["websites"]);
    expect(await requestCancel(randomUUID(), id)).toBe("not_active");
    expect(await getRun(randomUUID(), id)).toBeNull();
  });
});
