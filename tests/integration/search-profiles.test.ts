import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { organization, user } from "@/db/schema";
import { emptyCriteria } from "@/modules/search/criteria";
import {
  copyName,
  deleteSearchProfile,
  getSearchProfile,
  insertSearchProfile,
  listSearchProfiles,
  nameTaken,
  updateSearchProfile,
} from "@/modules/search/profiles";
import { runMigrations } from "../../scripts/migrate";

let userId: string;
let wsA: string;
let wsB: string;
const criteria = { ...emptyCriteria(), industries: ["lojistik"] };

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "Gül Aydın", email: `${userId}@example.test`, emailVerified: true });
  wsA = randomUUID();
  wsB = randomUUID();
  await db.insert(organization).values([
    { id: wsA, name: "A", slug: `a-${wsA}`, createdAt: new Date() },
    { id: wsB, name: "B", slug: `b-${wsB}`, createdAt: new Date() },
  ]);
});

afterAll(async () => {
  await getPool().end();
});

describe("arama profilleri", () => {
  it("kaydeder, okur ve günceller", async () => {
    const id = await insertSearchProfile({ workspaceId: wsA, name: "Şişli Lojistik", criteria, userId });
    const row = await getSearchProfile(wsA, id);
    expect(row?.name).toBe("Şişli Lojistik");
    expect(row?.criteria.industries).toEqual(["lojistik"]);
    expect(row?.createdByName).toBe("Gül Aydın");
    expect(await updateSearchProfile({ workspaceId: wsA, id, name: "Şişli Lojistik 2", criteria, userId })).toBe(true);
    expect((await getSearchProfile(wsA, id))?.name).toBe("Şişli Lojistik 2");
  });

  it("aynı alanda Türkçe duyarsız ad tekrarına izin vermez, başka alanda verir", async () => {
    await insertSearchProfile({ workspaceId: wsA, name: "İzmir Gıda", criteria, userId });
    expect(await nameTaken(wsA, "izmir gida", null)).toBe(true);
    expect(await nameTaken(wsB, "izmir gida", null)).toBe(false);
    await expect(insertSearchProfile({ workspaceId: wsA, name: "IZMIR GIDA", criteria, userId })).rejects.toThrow();
    await expect(insertSearchProfile({ workspaceId: wsB, name: "İzmir Gıda", criteria, userId })).resolves.toBeTruthy();
  });

  it("başka alanın profilini okuyamaz, güncelleyemez, silemez", async () => {
    const id = await insertSearchProfile({ workspaceId: wsA, name: "Gizli arama", criteria, userId });
    expect(await getSearchProfile(wsB, id)).toBeNull();
    expect(await updateSearchProfile({ workspaceId: wsB, id, name: "Ele geçirildi", criteria, userId })).toBe(false);
    expect(await deleteSearchProfile(wsB, id)).toBe(false);
    expect((await listSearchProfiles(wsB)).some((p) => p.id === id)).toBe(false);
    expect(await deleteSearchProfile(wsA, id)).toBe(true);
    expect(await getSearchProfile(wsA, id)).toBeNull();
  });

  it("adla arama Türkçe karakterlere duyarsız; LIKE özel karakterleri güvenli", async () => {
    const names = (await listSearchProfiles(wsA, "sisli")).map((p) => p.name);
    expect(names).toContain("Şişli Lojistik 2");
    // Punctuation is not part of the search key, so "%" behaves like an empty filter, not a wildcard trick.
    expect(await listSearchProfiles(wsA, "%")).toHaveLength((await listSearchProfiles(wsA)).length);
    expect(await listSearchProfiles(wsA, "olmayan arama")).toHaveLength(0);
  });

  it("kopya adı sıradaki boş adı bulur", async () => {
    await insertSearchProfile({ workspaceId: wsA, name: "Bursa Tekstil", criteria, userId });
    const first = await copyName(wsA, "Bursa Tekstil");
    expect(first).toBe("Bursa Tekstil (kopya)");
    await insertSearchProfile({ workspaceId: wsA, name: first, criteria, userId });
    expect(await copyName(wsA, first)).toBe("Bursa Tekstil (kopya 2)");
  });

  it("geçersiz kimlik sorgu hatası üretmez", async () => {
    expect(await getSearchProfile(wsA, "x' OR 1=1 --")).toBeNull();
  });

  it("bozuk saklanmış kriterler boş kriterle açılır", async () => {
    const id = randomUUID();
    await db.execute(sql`INSERT INTO search_profiles (id, workspace_id, name, criteria, criteria_version) VALUES (${id}, ${wsA}, 'Bozuk', '{"maxResults":"x"}'::jsonb, 1)`);
    expect((await getSearchProfile(wsA, id))?.criteria.maxResults).toBe(200);
  });
});
