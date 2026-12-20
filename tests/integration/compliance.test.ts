import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { strFromU8 } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { companies, exportsLog, organization, sourceRecords, suppressions, user } from "@/db/schema";
import { runCleanup, saveRetention } from "@/modules/compliance/retention";
import { addSuppression, applySuppressions, eraseCompany, suppressionKey } from "@/modules/compliance/suppression";
import { autoMapping } from "@/modules/csv/parse";
import { createCsvImport } from "@/modules/csv/service";
import { createExport } from "@/modules/exports/service";
import { parseLeadFilters } from "@/modules/leads/filters";
import { csvAdapter } from "@/modules/providers/csv";
import type { LeadSourceAdapter } from "@/modules/providers/types";
import { crawlSite } from "@/modules/providers/website/crawler";
import { createWebsitesAdapter } from "@/modules/providers/website/adapter";
import { createRun, getRun, listRunEvents } from "@/modules/runs/repo";
import { executeRun } from "@/modules/runs/runner";
import { emptyCriteria, normalizeCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { runMigrations } from "../../scripts/migrate";

let userId: string;

const CSV = [
  "Firma Adı;Web Sitesi;Telefon;E-posta;İl;İlçe;Sektör",
  "Kuzey Lojistik A.Ş.;kuzeylojistik.com.tr;0212 555 12 34;info@kuzeylojistik.com.tr;İstanbul;Kadıköy;Lojistik",
  "Güney Nakliyat;guneynakliyat.com.tr;0216 555 00 01;ali.veli@guneynakliyat.com.tr;istanbul;Ataşehir;Nakliye",
  "Ankara Taşıma;ankaratasima.com.tr;0312 555 00 02;satis@ankaratasima.com.tr;Ankara;Çankaya;Lojistik",
  ";bos-satir.com;;;;;",
  "Doğu Depoculuk;;0216 555 00 03;;34;Ümraniye;Depolama",
].join("\r\n");

async function newWorkspace() {
  const ws = randomUUID();
  await db.insert(organization).values({ id: ws, name: "Uyum", slug: `uyum-${ws}`, createdAt: new Date() });
  return ws;
}

async function upload(ws: string, text = CSV) {
  const bytes = new TextEncoder().encode(`\uFEFF${text}`);
  const headers = text.split("\r\n")[0].split(";");
  return createCsvImport({ workspaceId: ws, userId, fileName: "liste.csv", bytes, mapping: autoMapping(headers) });
}

async function run(ws: string, adapters: LeadSourceAdapter[]) {
  const criteria = normalizeCriteria({
    ...emptyCriteria(),
    locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
    sources: adapters.map((a) => a.key) as SearchCriteria["sources"],
  });
  const id = await createRun({ workspaceId: ws, profileId: null, profileName: "CSV", criteria, userId, isDemo: false });
  const map = new Map(adapters.map((a) => [a.key, a]));
  await executeRun(id, { db, getAdapter: (k) => map.get(k), sleep: async () => {}, maxAttempts: 1, backoffMs: 1 });
  return id;
}

const list = (ws: string) => db.select().from(companies).where(eq(companies.workspaceId, ws)).orderBy(companies.name);

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "Deniz Aksoy", email: `${userId}@example.test`, emailVerified: true });
});

afterAll(async () => {
  await getPool().end();
});

describe("CSV içe aktarma", () => {
  it("listeyi saklar, adsız satırı atlar, kişisel e-postayı almaz ve aramada kriterlere göre süzer", async () => {
    const ws = await newWorkspace();
    const r = await upload(ws);
    expect(r).toMatchObject({ rows: 4, skipped: 1, droppedEmails: 1, encoding: "utf-8" });
    const id = await run(ws, [csvAdapter]);
    const runRow = await getRun(ws, id);
    expect(runRow?.status).toBe("completed");
    expect(runRow).toMatchObject({ discovered: 4, accepted: 3, rejected: 1 });
    const rows = await list(ws);
    expect(rows.map((c) => c.name)).toEqual(["Doğu Depoculuk", "Güney Nakliyat", "Kuzey Lojistik A.Ş."]);
    expect(rows.find((c) => c.name === "Güney Nakliyat")?.emails).toEqual([]);
    expect(rows.find((c) => c.name === "Kuzey Lojistik A.Ş.")).toMatchObject({ cityCode: "34", district: "Kadıköy", emails: ["info@kuzeylojistik.com.tr"] });
  });

  it("“Firma web siteleri” kaynağı listedeki siteleri okur ve yalnızca sitedeki bilgiyi saklar", async () => {
    const ws = await newWorkspace();
    await upload(ws, ["Firma;Web;İl", "Örnek Site Firması;https://ornek-001-s0-il34-d0.example;İstanbul", "Sitesiz;;İstanbul"].join("\r\n"));
    const adapter = createWebsitesAdapter((url) => crawlSite(url, { sleep: async () => {} }));
    await run(ws, [adapter]);
    const [c] = await list(ws);
    expect(c.website).toBe("https://ornek-001-s0-il34-d0.example");
    expect(c.emails.length).toBeGreaterThan(0);
    expect(c.emails.every((e) => e.endsWith("@ornek-001-s0-il34-d0.example"))).toBe(true);
    expect((await list(ws)).length).toBe(1);
  });
});

describe("engelleme listesi (KVKK)", () => {
  it("engellenen firmayı aramada saklamaz, kaydını boşaltır ve olay yazar", async () => {
    const ws = await newWorkspace();
    await upload(ws);
    await addSuppression({ workspaceId: ws, kind: "domain", valueKey: suppressionKey("domain", "kuzeylojistik.com.tr")!, reason: "objection", note: null, userId });
    const id = await run(ws, [csvAdapter]);
    expect((await list(ws)).map((c) => c.name)).toEqual(["Doğu Depoculuk", "Güney Nakliyat"]);
    const [rec] = await db.select().from(sourceRecords).where(and(eq(sourceRecords.runId, id), eq(sourceRecords.rejectReason, "suppressed")));
    expect(rec.data).toEqual({ company: {}, fields: {} });
    expect((await getRun(ws, id))?.accepted).toBe(2);
    expect((await listRunEvents(id)).some((e) => e.message.includes("engelleme listesinde"))).toBe(true);
  });

  it("listeye eklenince mevcut firmayı hariç tutar ve iletişim bilgilerini siler", async () => {
    const ws = await newWorkspace();
    await upload(ws);
    await run(ws, [csvAdapter]);
    await addSuppression({ workspaceId: ws, kind: "phone", valueKey: suppressionKey("phone", "0216 555 00 03")!, reason: "do_not_contact", note: null, userId });
    expect(await applySuppressions(ws)).toBe(1);
    const c = (await list(ws)).find((x) => x.name === "Doğu Depoculuk")!;
    expect(c).toMatchObject({ status: "excluded", phones: [], emails: [] });
  });

  it("silme talebi firmayı ve kaynak kayıtlarını siler, tüm anahtarlarını engeller", async () => {
    const ws = await newWorkspace();
    await upload(ws);
    await run(ws, [csvAdapter]);
    const target = (await list(ws)).find((c) => c.name === "Kuzey Lojistik A.Ş.")!;
    expect(await eraseCompany({ workspaceId: ws, companyId: target.id, reason: "deletion", note: "Başvuru 2026/14", userId })).toBe(true);
    expect((await list(ws)).some((c) => c.id === target.id)).toBe(false);
    const recs = await db.select().from(sourceRecords).where(eq(sourceRecords.workspaceId, ws));
    expect(recs.some((r) => JSON.stringify(r.data).includes("Kuzey"))).toBe(false);
    const keys = await db.select({ kind: suppressions.kind }).from(suppressions).where(eq(suppressions.workspaceId, ws));
    expect(keys.map((k) => k.kind).sort()).toEqual(["domain", "email", "name_city", "phone"]);
    // Running the same list again does not bring it back.
    await run(ws, [csvAdapter]);
    expect((await list(ws)).some((c) => c.name === "Kuzey Lojistik A.Ş.")).toBe(false);
    // Another workspace cannot erase it.
    expect(await eraseCompany({ workspaceId: ws, companyId: randomUUID(), reason: "deletion", note: null, userId })).toBe(false);
  });
});

describe("dışa aktarma", () => {
  it("filtrelenmiş firmaları CSV olarak verir; hariç tutulan, engellenen ve örnek kayıtları almaz; kaydı tutar", async () => {
    const ws = await newWorkspace();
    await upload(ws);
    await run(ws, [csvAdapter]);
    const rows = await list(ws);
    await db.update(companies).set({ status: "excluded" }).where(eq(companies.id, rows.find((c) => c.name === "Güney Nakliyat")!.id));
    await db.insert(companies).values({ workspaceId: ws, name: "Örnek DEMO", nameNorm: "ornek demo", isDemo: true, cityCode: "34" });
    await db.insert(suppressions).values({ workspaceId: ws, kind: "domain", valueKey: "kuzeylojistik.com.tr", reason: "objection" });

    const file = await createExport({ workspaceId: ws, userId, format: "csv", filters: parseLeadFilters({ il: "34" }), includeDemo: false });
    const text = new TextDecoder().decode(file.data);
    expect(file.rowCount).toBe(1);
    expect(file.suppressed).toBe(1);
    expect(text.split("\r\n")[0]).toContain("Firma;Sektör;İl;İlçe;Adres;Web sitesi;Telefon 1;Telefon 2;E-posta 1;E-posta 2;E-posta 3");
    expect(text).toContain("Doğu Depoculuk");
    expect(text).not.toContain("Kuzey");
    expect(text).not.toContain("Güney");
    expect(text).not.toContain("DEMO");

    const withDemo = await createExport({ workspaceId: ws, userId, format: "xlsx", filters: parseLeadFilters({}), includeDemo: true });
    expect(withDemo.rowCount).toBe(2);
    expect(withDemo.fileName).toMatch(/^musteriler-\d{8}-\d{4}\.xlsx$/);
    expect(strFromU8(withDemo.data.slice(0, 2))).toBe("PK");

    const logs = await db.select().from(exportsLog).where(eq(exportsLog.workspaceId, ws)).orderBy(exportsLog.createdAt);
    expect(logs.map((l) => [l.format, l.rowCount, l.includesDemo])).toEqual([
      ["csv", 1, false],
      ["xlsx", 2, true],
    ]);
    expect(logs[0].filters).toMatchObject({ query: "il=34" });
  });
});

describe("saklama süreleri", () => {
  it("süresi dolan elenen kayıtları ve dışa aktarım kayıtlarını siler, diğerlerine dokunmaz", async () => {
    const ws = await newWorkspace();
    await upload(ws);
    await run(ws, [csvAdapter]);
    await saveRetention(ws, { rejectedRecordDays: 7, runEventDays: 30, exportLogDays: 180, csvImportDays: 7 }, userId);
    await db.insert(exportsLog).values({ workspaceId: ws, userId, format: "csv", rowCount: 1, createdAt: new Date(Date.now() - 200 * 86_400_000) });
    const before = await db.select().from(sourceRecords).where(eq(sourceRecords.workspaceId, ws));
    expect(before.filter((r) => r.status === "rejected")).toHaveLength(1);

    const soon = await runCleanup(new Date(Date.now() + 3 * 86_400_000), db, ws);
    expect(soon).toMatchObject({ rejectedRecords: 0, exportLogs: 1, csvImports: 0 });

    const later = await runCleanup(new Date(Date.now() + 40 * 86_400_000), db, ws);
    expect(later.rejectedRecords).toBe(1);
    expect(later.csvImports).toBe(1);
    expect(later.runEvents).toBeGreaterThan(0);
    const after = await db.select().from(sourceRecords).where(eq(sourceRecords.workspaceId, ws));
    expect(after.every((r) => r.status === "accepted")).toBe(true);
    expect((await list(ws)).length).toBe(3);
  });
});
