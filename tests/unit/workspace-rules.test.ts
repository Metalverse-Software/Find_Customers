import { describe, expect, it } from "vitest";
import { checkInvite, checkRemoval, checkRoleChange, safeNextPath } from "@/modules/workspace/rules";

const base = { actorMemberId: "me", ownerCount: 2 };

describe("checkRoleChange", () => {
  it("lets an owner promote a researcher to admin", () => {
    expect(checkRoleChange({ ...base, actorRole: "owner", target: { memberId: "x", role: "researcher" }, newRole: "admin" })).toBeNull();
  });
  it("stops an admin from creating an owner", () => {
    expect(checkRoleChange({ ...base, actorRole: "admin", target: { memberId: "x", role: "viewer" }, newRole: "owner" })).not.toBeNull();
  });
  it("stops an admin from demoting an owner", () => {
    expect(checkRoleChange({ ...base, actorRole: "admin", target: { memberId: "x", role: "owner" }, newRole: "viewer" })).not.toBeNull();
  });
  it("keeps at least one owner", () => {
    expect(checkRoleChange({ actorRole: "owner", actorMemberId: "me", ownerCount: 1, target: { memberId: "me", role: "owner" }, newRole: "admin" })).toMatch(/en az bir Sahip/);
  });
  it("rejects researchers and viewers", () => {
    expect(checkRoleChange({ ...base, actorRole: "researcher", target: { memberId: "x", role: "viewer" }, newRole: "researcher" })).not.toBeNull();
    expect(checkRoleChange({ ...base, actorRole: "viewer", target: { memberId: "x", role: "viewer" }, newRole: "researcher" })).not.toBeNull();
  });
  it("rejects unknown roles", () => {
    expect(checkRoleChange({ ...base, actorRole: "owner", target: { memberId: "x", role: "viewer" }, newRole: "god" })).toBe("Geçersiz rol.");
  });
});

describe("checkRemoval", () => {
  it("does not allow removing yourself", () => {
    expect(checkRemoval({ ...base, actorRole: "owner", target: { memberId: "me", role: "owner" } })).not.toBeNull();
  });
  it("does not allow an admin to remove an owner", () => {
    expect(checkRemoval({ ...base, actorRole: "admin", target: { memberId: "x", role: "owner" } })).not.toBeNull();
  });
  it("allows an admin to remove a viewer", () => {
    expect(checkRemoval({ ...base, actorRole: "admin", target: { memberId: "x", role: "viewer" } })).toBeNull();
  });
});

describe("checkInvite", () => {
  it("allows admins to invite researchers", () => {
    expect(checkInvite("admin", "researcher")).toBeNull();
  });
  it("blocks admins from inviting owners and researchers from inviting anyone", () => {
    expect(checkInvite("admin", "owner")).not.toBeNull();
    expect(checkInvite("researcher", "viewer")).not.toBeNull();
  });
});

describe("safeNextPath", () => {
  it("accepts relative paths", () => {
    expect(safeNextPath("/kullanicilar")).toBe("/kullanicilar");
  });
  it("rejects open redirects", () => {
    expect(safeNextPath("https://evil.example")).toBe("/panel");
    expect(safeNextPath("//evil.example")).toBe("/panel");
    expect(safeNextPath("/\\evil.example")).toBe("/panel");
    expect(safeNextPath(null)).toBe("/panel");
  });
});
