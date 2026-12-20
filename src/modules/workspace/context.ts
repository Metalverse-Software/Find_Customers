import "server-only";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/lib/auth";
import { can, type Action, type Resource } from "@/modules/auth/permissions";
import { listMemberships, resolveActiveMembership, type Membership } from "./queries";

export type CurrentUser = { id: string; name: string; email: string };

export type WorkspaceContext = {
  user: CurrentUser;
  workspace: { id: string; name: string; slug: string };
  role: string;
  memberId: string;
  memberships: Membership[];
};

/** Session for this request (deduplicated per render). */
export const getSession = cache(async () => {
  // Read the request first: this marks the page as dynamic before any env/config is touched,
  // so `next build` never tries to prerender a signed-in page.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

export async function requireUser(): Promise<CurrentUser> {
  const session = await getSession();
  if (!session) redirect("/giris");
  return { id: session.user.id, name: session.user.name, email: session.user.email };
}

/**
 * The Data Access Layer entry point for every protected page and action.
 * Resolves the user, their membership and role in the active workspace from the database,
 * so a stale or tampered session can never reach another workspace's data.
 */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext> => {
  const session = await getSession();
  if (!session) redirect("/giris");
  const memberships = await listMemberships(session.user.id);
  const active = resolveActiveMembership(memberships, session.session.activeOrganizationId);
  if (!active) redirect("/calisma-alani/olustur");
  return {
    user: { id: session.user.id, name: session.user.name, email: session.user.email },
    workspace: { id: active.workspaceId, name: active.workspaceName, slug: active.workspaceSlug },
    role: active.role,
    memberId: active.memberId,
    memberships,
  };
});

/** Use in pages: renders the 403 page when the role lacks the permission. */
export async function requirePermission<R extends Resource>(resource: R, action: Action<R>) {
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, resource, action)) forbidden();
  return ctx;
}

export class PermissionError extends Error {
  constructor() {
    super("Bu işlem için yetkiniz yok.");
  }
}

/** Use in server actions: throws instead of rendering, so the action can return a message. */
export async function assertPermission<R extends Resource>(resource: R, action: Action<R>) {
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, resource, action)) throw new PermissionError();
  return ctx;
}
