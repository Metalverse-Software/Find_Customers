import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { companies, companyStatusHistory, organization, user } from "@/db/schema";
import { parseLeadFilters } from "@/modules/leads/filters";
import { getScoringRules } from "@/modules/leads/import";
import { leadStats, listCompanies, listLeadLists, listTags, possibleDuplicates } from "@/modules/leads/queries";
import { DEFAULT_RULES } from "@/modules/leads/scoring";
import {
  addCompaniesToList,
  addNote,
  createLeadList,
  deleteNote,
  listNameTaken,
  saveScoringRules,
  setCompaniesStatus,
  tagCompanies,
} from "@/modules/leads/service";
import { normalizeCompanyName } from "@/lib/tr/normalize";
import { runMigrations } from "../../scripts/migrate";

let ws: string;
let other: string;
let userId: string;
const ids: Record<string, string> = {};

async function company(workspaceId: string, name: string, over: Partial<typeof companies.$inferInsert> = {}) {
  const [row] = await db
    .insert(companies)
    .values({ workspaceId, name, nameNorm: normalizeCompanyName(name), cityCode: "34", ...over })
    .returning({ id: companies.id });
  return row.id;
}

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  ws = randomUUID();
  other = randomUUID();
  await db.insert(user).values({ id: userId, name: "Gül Şahin", email: `${userId}@example.test`, emailVerified: true });
  for (const id of [ws, other]) await db.insert(organization).values({ id, name: "Leads", slug: `leads-${id}`, createdAt: new Date() });
  ids.cagri = await company(ws, "Çağrı Lojistik A.Ş.", { score: 90, sectors: ["lojistik"], district: "Şişli", emails: ["info@cagri.example"] });
  ids.isik = await company(ws, "Işık Nakliyat", { score: 65, cityCode: "06" });
  ids.ornek = await company(ws, "Örnek Taşımacılık", { score: 30, isDemo: true });
  ids.cagri2 = await company(ws, "Çağrı Lojistik Hizmetleri", { score: null });
  ids.foreign = await company(other, "Çağrı Lojistik A.Ş.", { score: 99 });
});

afterAll(async () => {
  await getPool().end();
});

const find = (q: Record<string, string>) => listCompanies(ws, parseLeadFilters(q), DEFAULT_RULES).then((r) => r.rows.map((x) => x.id));

describe("potansiyel müşteri sorguları", () => {
  it("aksansız Türkçe arama yapar ve yalnızca kendi çalışma alanını getirir", async () => {
    expect(await find({ q: "cagri lojistik" })).toEqual([ids.cagri, ids.cagri2]);
    expect(await find({ q: "ISIK" })).toEqual([ids.isik]);
    expect(await find({ q: "işık nakliyat" })).toEqual([ids.isik]);
    expect(await find({ q: "sisli" })).toEqual([ids.cagri]);
    expect(await find({ q: "cagri.example" })).toEqual([ids.cagri]);
    expect(await find({})).not.toContain(ids.foreign);
  });

  it("il, bant, sektör ve demo filtrelerini uygular; puansızlar en sonda", async () => {
    expect(await find({ il: "06" })).toEqual([ids.isik]);
    expect(await find({ bant: "strong" })).toEqual([ids.cagri]);
    expect(await find({ bant: "good" })).toEqual([ids.isik]);
    expect(await find({ bant: "weak" })).toEqual([ids.ornek]);
    expect(await find({ sektor: "lojistik" })).toEqual([ids.cagri]);
    expect(await find({ veri: "demo" })).toEqual([ids.ornek]);
    expect(await find({})).toEqual([ids.cagri, ids.isik, ids.ornek, ids.cagri2]);
    expect(await find({ sirala: "ad" })).toEqual([ids.cagri, ids.cagri2, ids.isik, ids.ornek]);
  });

  it("durum değişikliğini geçmişe yazar, hariç tutulanları varsayılan görünümden gizler", async () => {
    expect(await setCompaniesStatus(ws, [ids.ornek, ids.foreign], "excluded", userId)).toBe(1);
    expect(await setCompaniesStatus(ws, [ids.ornek], "excluded", userId)).toBe(0);
    const history = await db.select().from(companyStatusHistory).where(eq(companyStatusHistory.companyId, ids.ornek));
    expect(history).toMatchObject([{ fromStatus: "new", toStatus: "excluded", userId }]);
    expect(await find({})).not.toContain(ids.ornek);
    expect(await find({ durum: "excluded" })).toEqual([ids.ornek]);
    const [foreign] = await db.select().from(companies).where(eq(companies.id, ids.foreign));
    expect(foreign.status).toBe("new");
  });

  it("etiketleri Türkçe büyük/küçük harf duyarsız tekilleştirir", async () => {
    const a = await tagCompanies(ws, [ids.cagri, ids.isik], "İzmir Fuarı");
    const b = await tagCompanies(ws, [ids.cagri, ids.foreign], "izmir fuari");
    expect(b.tag.id).toBe(a.tag.id);
    expect(a.added).toBe(2);
    expect(b.added).toBe(0);
    expect(await find({ etiket: a.tag.id })).toEqual([ids.cagri, ids.isik]);
    expect((await listTags(ws)).find((t) => t.id === a.tag.id)?.companies).toBe(2);
    expect(await listTags(other)).toEqual([]);
  });

  it("listeler: ad tekil, başka alanın firması eklenmez, başka alanın listesine eklenmez", async () => {
    const listId = await createLeadList({ workspaceId: ws, name: "Ocak Kampanyası", description: null, userId });
    expect(await listNameTaken(ws, "OCAK kampanyasi")).toBe(true);
    expect(await listNameTaken(other, "Ocak Kampanyası")).toBe(false);
    expect(await addCompaniesToList(ws, listId, [ids.cagri, ids.foreign], userId)).toBe(1);
    expect(await addCompaniesToList(ws, listId, [ids.cagri], userId)).toBe(0);
    expect(await addCompaniesToList(other, listId, [ids.foreign], userId)).toBeNull();
    expect(await find({ liste: listId })).toEqual([ids.cagri]);
    expect((await listLeadLists(ws))[0]).toMatchObject({ name: "Ocak Kampanyası", companies: 1 });
  });

  it("not ekler; başkasının notunu yalnızca yetkili siler", async () => {
    expect(await addNote(other, ids.cagri, userId, "yanlış alan")).toBe(false);
    expect(await addNote(ws, ids.cagri, userId, "Pazartesi aranacak")).toBe(true);
    const { listNotes } = await import("@/modules/leads/queries");
    const [note] = await listNotes(ids.cagri);
    expect(await deleteNote(ws, note.id, randomUUID())).toBe(false);
    expect(await deleteNote(other, note.id, null)).toBe(false);
    expect(await deleteNote(ws, note.id, userId)).toBe(true);
  });

  it("benzer adlı olası tekrarları bulur", async () => {
    const [row] = await db.select().from(companies).where(eq(companies.id, ids.cagri));
    const dups = await possibleDuplicates(row);
    expect(dups.map((d) => d.id)).toEqual([ids.cagri2]);
  });

  it("panel sayıları gerçek kayıtlardan gelir", async () => {
    const s = await leadStats(ws, DEFAULT_RULES);
    expect(s.total).toBe(3);
    expect(s.bands).toMatchObject({ strong: 1, good: 1, unscored: 1 });
    expect(s.byStatus.excluded).toBe(1);
    expect(s.lists).toBe(1);
  });

  it("puanlama kuralları kaydedilince sürüm artar ve kurallar okunur", async () => {
    const { rules } = await saveScoringRules(ws, { weights: { ...DEFAULT_RULES.weights, website: 0 }, bands: { strong: 85, good: 65, possible: 45 } }, userId);
    expect(rules.version).toBe(2);
    expect(await getScoringRules(ws)).toMatchObject({ version: 2, bands: { strong: 85 }, weights: { website: 0 } });
    expect((await saveScoringRules(ws, { weights: DEFAULT_RULES.weights, bands: DEFAULT_RULES.bands }, userId)).rules.version).toBe(3);
    expect((await getScoringRules(other)).version).toBe(1);
  });
});
