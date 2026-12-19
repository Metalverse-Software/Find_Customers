import "server-only";
import { randomBytes } from "node:crypto";
import { getAuth } from "@/lib/auth";
import { trSearchKey } from "@/lib/tr/normalize";
import { recordAudit } from "@/modules/audit/audit";

export function workspaceSlug(name: string): string {
  const base = trSearchKey(name).replace(/ /g, "-").slice(0, 40) || "calisma-alani";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Creates a workspace with `userId` as its Owner (server-side call, no session needed). */
export async function createWorkspaceForUser(userId: string, name: string) {
  const org = await getAuth().api.createOrganization({
    body: { name: name.trim(), slug: workspaceSlug(name), userId, keepCurrentActiveOrganization: false },
  });
  if (!org) throw new Error("Çalışma alanı oluşturulamadı");
  await recordAudit({ workspaceId: org.id, actorUserId: userId, action: "workspace.created", targetType: "workspace", targetId: org.id });
  return org;
}
