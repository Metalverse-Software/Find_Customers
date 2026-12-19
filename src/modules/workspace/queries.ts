import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { invitation, member, organization, user } from "@/db/schema";

export type Membership = {
  memberId: string;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  role: string;
};

export async function listMemberships(userId: string, db: Db = defaultDb): Promise<Membership[]> {
  return db
    .select({
      memberId: member.id,
      workspaceId: organization.id,
      workspaceName: organization.name,
      workspaceSlug: organization.slug,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt));
}

/**
 * Picks the workspace for this request: the session's active one if the user is (still)
 * a member of it, otherwise their first workspace. Never returns a workspace the user
 * does not belong to.
 */
export function resolveActiveMembership(memberships: Membership[], activeId: string | null | undefined): Membership | null {
  if (memberships.length === 0) return null;
  return memberships.find((m) => m.workspaceId === activeId) ?? memberships[0];
}

export async function listWorkspaceMembers(workspaceId: string, db: Db = defaultDb) {
  return db
    .select({
      memberId: member.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, workspaceId))
    .orderBy(asc(member.createdAt));
}

export async function listPendingInvitations(workspaceId: string, db: Db = defaultDb) {
  return db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .where(and(eq(invitation.organizationId, workspaceId), eq(invitation.status, "pending")))
    .orderBy(asc(invitation.createdAt));
}

export async function getMemberInWorkspace(workspaceId: string, memberId: string, db: Db = defaultDb) {
  const rows = await db
    .select({ id: member.id, userId: member.userId, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), eq(member.id, memberId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function countOwners(workspaceId: string, db: Db = defaultDb) {
  const rows = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), eq(member.role, "owner")));
  return rows.length;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public summary of an invitation for its landing page. Returns null for unknown or malformed ids. */
export async function getInvitationSummary(id: string, db: Db = defaultDb) {
  if (!UUID_RE.test(id)) return null;
  const rows = await db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      workspaceName: organization.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(eq(invitation.id, id))
    .limit(1);
  const row = rows[0];
  return row ? { ...row, expired: row.expiresAt.getTime() < Date.now() } : null;
}
