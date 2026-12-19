import { describe, expect, it } from "vitest";
import { assignableRoles, can, ROLE_PERMISSIONS, STATEMENTS } from "@/modules/auth/permissions";

describe("can()", () => {
  it("owner can do everything", () => {
    for (const [resource, actions] of Object.entries(STATEMENTS)) {
      for (const action of actions) {
        expect(can("owner", resource as never, action as never)).toBe(true);
      }
    }
  });
  it("only the owner can delete the workspace", () => {
    expect(can("owner", "organization", "delete")).toBe(true);
    expect(can("admin", "organization", "delete")).toBe(false);
    expect(can("researcher", "organization", "delete")).toBe(false);
  });
  it("researchers run searches and export, but cannot manage users or sources", () => {
    expect(can("researcher", "search", "run")).toBe(true);
    expect(can("researcher", "lead", "export")).toBe(true);
    expect(can("researcher", "member", "update")).toBe(false);
    expect(can("researcher", "provider", "manage")).toBe(false);
  });
  it("viewers are read-only", () => {
    const perms = ROLE_PERMISSIONS.viewer;
    for (const actions of Object.values(perms)) {
      for (const a of actions ?? []) expect(a).toBe("read");
    }
    expect(can("viewer", "lead", "export")).toBe(false);
  });
  it("denies unknown or missing roles", () => {
    expect(can("superuser", "lead", "read")).toBe(false);
    expect(can(null, "lead", "read")).toBe(false);
  });
});

describe("assignableRoles()", () => {
  it("owner can assign all roles", () => {
    expect(assignableRoles("owner")).toEqual(["owner", "admin", "researcher", "viewer"]);
  });
  it("admin cannot create owners", () => {
    expect(assignableRoles("admin")).not.toContain("owner");
  });
  it("researcher and viewer cannot assign roles", () => {
    expect(assignableRoles("researcher")).toEqual([]);
    expect(assignableRoles("viewer")).toEqual([]);
  });
});
