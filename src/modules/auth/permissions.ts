/**
 * Role-based permissions for a workspace. This file is the single source of truth:
 * Better Auth's access control (src/lib/auth.ts) and our own server checks both read it.
 *
 * Roles (from the brief):
 *  - owner:      everything, including deleting the workspace
 *  - admin:      users, sources, settings and data, but not owner-only actions
 *  - researcher: create/run searches, manage and export leads
 *  - viewer:     read-only
 */

export const STATEMENTS = {
  // Better Auth organization plugin resources (names must stay as they are)
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
  team: ["create", "update", "delete"],
  ac: ["create", "read", "update", "delete"],
  // Application resources
  search: ["read", "create", "run", "delete"],
  lead: ["read", "update", "export", "delete"],
  provider: ["read", "manage"],
  settings: ["manage"],
  audit: ["read"],
  privacy: ["manage"],
} as const;

export type Resource = keyof typeof STATEMENTS;
export type Action<R extends Resource> = (typeof STATEMENTS)[R][number];
export type RoleName = "owner" | "admin" | "researcher" | "viewer";
export const ROLES: readonly RoleName[] = ["owner", "admin", "researcher", "viewer"];

type RolePermissions = { [R in Resource]?: readonly Action<R>[] };

export const ROLE_PERMISSIONS: Record<RoleName, RolePermissions> = {
  owner: STATEMENTS,
  admin: {
    organization: ["update"],
    member: ["create", "update", "delete"],
    invitation: ["create", "cancel"],
    ac: ["read"],
    search: ["read", "create", "run", "delete"],
    lead: ["read", "update", "export", "delete"],
    provider: ["read", "manage"],
    settings: ["manage"],
    audit: ["read"],
    privacy: ["manage"],
  },
  researcher: {
    ac: ["read"],
    search: ["read", "create", "run"],
    lead: ["read", "update", "export"],
    provider: ["read"],
  },
  viewer: {
    ac: ["read"],
    search: ["read"],
    lead: ["read"],
    provider: ["read"],
  },
};

export const ROLE_LABELS: Record<RoleName, string> = {
  owner: "Sahip",
  admin: "Yönetici",
  researcher: "Araştırmacı",
  viewer: "İzleyici",
};

export function isRoleName(value: string): value is RoleName {
  return (ROLES as readonly string[]).includes(value);
}

/** Pure permission check. Unknown roles get no permissions. */
export function can<R extends Resource>(role: string | null | undefined, resource: R, action: Action<R>): boolean {
  if (!role || !isRoleName(role)) return false;
  const allowed = ROLE_PERMISSIONS[role][resource] as readonly string[] | undefined;
  return allowed?.includes(action) ?? false;
}

/**
 * Which roles a member with `actorRole` may assign to someone else.
 * Only an owner may create another owner; admins manage admins and below.
 */
export function assignableRoles(actorRole: string | null | undefined): RoleName[] {
  if (actorRole === "owner") return [...ROLES];
  if (actorRole === "admin") return ["admin", "researcher", "viewer"];
  return [];
}
