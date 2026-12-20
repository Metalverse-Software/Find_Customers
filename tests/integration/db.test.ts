// Integration tests against the real PostgreSQL test database (DATABASE_URL in .env.test).
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, getPool } from "@/db";
import { member, organization, user } from "@/db/schema";
import { trSearchKey } from "@/lib/tr/normalize";
import { listAuditEvents, recordAudit } from "@/modules/audit/audit";
import { getInvitationSummary, listMemberships, listWorkspaceMembers, resolveActiveMembership } from "@/modules/workspace/queries";
import { runMigrations } from "../../scripts/migrate";

async function makeUser(name: string) {
  const id = randomUUID();
  await db.insert(user).values({ id, name, email: `${id}@example.test`, emailVerified: true });
  return id;
}

async function makeWorkspace(name: string) {
  const id = randomUUID();
  await db.insert(organization).values({ id, name, slug: `ws-${id}`, createdAt: new Date() });
  return id;
}

async function addMember(workspaceId: string, userId: string, role: string) {
  const id = randomUUID();
  await db.insert(member).values({ id, organizationId: workspaceId, userId, role, createdAt: new Date() });
  return id;
}

beforeAll(async () => {
  await runMigrations(process.env.DATABASE_URL);
  await db.execute(sql`TRUNCATE audit_events, invitation, member, session, account, organization, "user" RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await getPool().end();
});

describe("tr_normalize (SQL) ile trSearchKey (JS) aynı sonucu verir", () => {
  const samples = [
    "İSTANBUL",
    "Şişli / İstanbul",
    "ÇUKUROVA Gıda San. ve Tic. A.Ş.",
    "Isparta",
    "  Ağrı   Doğubayazıt  ",
    "Öz-Güneş Ltd. Şti.",
    "Kâğıthane",
    "IĞDIR",
    "ışık ILIK",
    "Üsküdar, Altunizade Mah. No:12",
  ];
  it.each(samples)("%s", async (input) => {
    const res = await db.execute<{ key: string }>(sql`SELECT tr_normalize(${input}) AS key`);
    expect(res.rows[0].key).toBe(trSearchKey(input));
  });

  it("aksansız arama: 'sisli' sorgusu 'Şişli' ile eşleşir", async () => {
    const res = await db.execute<{ hit: boolean }>(sql`SELECT tr_normalize('Şişli Merkez') LIKE '%' || tr_normalize('sisli') || '%' AS hit`);
    expect(res.rows[0].hit).toBe(true);
  });
});

describe("çalışma alanı izolasyonu", () => {
  it("işlem kayıtları ve üyeler yalnızca kendi çalışma alanından gelir", async () => {
    const alice = await makeUser("Ayşe Yılmaz");
    const bob = await makeUser("Barış Çelik");
    const wsA = await makeWorkspace("A Ekibi");
    const wsB = await makeWorkspace("B Ekibi");
    await addMember(wsA, alice, "owner");
    await addMember(wsB, bob, "owner");
    await recordAudit({ workspaceId: wsA, actorUserId: alice, action: "workspace.created" });
    await recordAudit({ workspaceId: wsB, actorUserId: bob, action: "workspace.created" });
    await recordAudit({ workspaceId: wsB, actorUserId: bob, action: "workspace.updated" });

    const eventsA = await listAuditEvents(wsA);
    expect(eventsA).toHaveLength(1);
    expect(eventsA[0].actorName).toBe("Ayşe Yılmaz");
    expect(await listAuditEvents(wsB)).toHaveLength(2);

    const membersA = await listWorkspaceMembers(wsA);
    expect(membersA.map((m) => m.userId)).toEqual([alice]);
  });

  it("oturumdaki aktif alan kullanıcının üyesi olmadığı bir alansa ona erişim verilmez", async () => {
    const carol = await makeUser("Cemre Öztürk");
    const own = await makeWorkspace("Cemre'nin alanı");
    const foreign = await makeWorkspace("Yabancı alan");
    await addMember(own, carol, "researcher");

    const memberships = await listMemberships(carol);
    const active = resolveActiveMembership(memberships, foreign);
    expect(active?.workspaceId).toBe(own);
    expect(memberships.some((m) => m.workspaceId === foreign)).toBe(false);
  });

  it("aynı kullanıcı aynı alana iki kez üye eklenemez", async () => {
    const dave = await makeUser("Deniz Kaya");
    const ws = await makeWorkspace("Tekil üyelik");
    await addMember(ws, dave, "viewer");
    await expect(addMember(ws, dave, "admin")).rejects.toThrow();
  });

  it("bir alan silinince işlem kayıtları da silinir", async () => {
    const erin = await makeUser("Ece Şahin");
    const ws = await makeWorkspace("Silinecek alan");
    await addMember(ws, erin, "owner");
    await recordAudit({ workspaceId: ws, actorUserId: erin, action: "workspace.created" });
    await db.execute(sql`DELETE FROM organization WHERE id = ${ws}`);
    expect(await listAuditEvents(ws)).toHaveLength(0);
  });
});

describe("davet sayfası sorgusu", () => {
  it("biçimi bozuk veya bilinmeyen kimlik için null döner", async () => {
    expect(await getInvitationSummary("'; DROP TABLE user; --")).toBeNull();
    expect(await getInvitationSummary(randomUUID())).toBeNull();
  });
});
