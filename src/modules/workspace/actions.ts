"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { invitation, member, organization } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { env } from "@/lib/env";
import { recordAudit } from "@/modules/audit/audit";
import { authErrorMessage } from "@/modules/auth/errors";
import { can } from "@/modules/auth/permissions";
import type { FormState } from "@/modules/auth/actions";
import { assertPermission, getWorkspaceContext, PermissionError, requireUser } from "./context";
import { countOwners, getMemberInWorkspace, listMemberships } from "./queries";
import { checkInvite, checkRemoval, checkRoleChange } from "./rules";
import { createWorkspaceForUser } from "./service";

const nameSchema = z.string().trim().min(2, "En az 2 karakter yazın.").max(80, "En fazla 80 karakter.");

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = nameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message }, values: { name: String(formData.get("name") ?? "") } };
  const org = await createWorkspaceForUser(user.id, parsed.data);
  await getAuth().api.setActiveOrganization({ headers: await headers(), body: { organizationId: org.id } });
  redirect("/panel");
}

export async function switchWorkspaceAction(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("workspaceId") ?? "");
  const memberships = await listMemberships(user.id);
  if (!memberships.some((m) => m.workspaceId === id)) return; // not a member: ignore silently
  await getAuth().api.setActiveOrganization({ headers: await headers(), body: { organizationId: id } });
  redirect("/panel");
}

export async function updateWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("organization", "update");
    const parsed = nameSchema.safeParse(formData.get("name"));
    if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message }, values: { name: String(formData.get("name") ?? "") } };
    await db.update(organization).set({ name: parsed.data }).where(eq(organization.id, ctx.workspace.id));
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorUserId: ctx.user.id,
      action: "workspace.updated",
      targetType: "workspace",
      targetId: ctx.workspace.id,
      metadata: { name: parsed.data },
    });
    revalidatePath("/", "layout");
    return { success: "Çalışma alanı adı güncellendi." };
  } catch (err) {
    return { error: err instanceof PermissionError ? err.message : "Kaydedilemedi." };
  }
}

export async function changeMemberRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext();
  const memberId = String(formData.get("memberId") ?? "");
  const newRole = String(formData.get("role") ?? "");
  const target = await getMemberInWorkspace(ctx.workspace.id, memberId);
  if (!target) return { error: "Üye bulunamadı." };
  const error = checkRoleChange({
    actorRole: ctx.role,
    actorMemberId: ctx.memberId,
    target: { memberId: target.id, role: target.role },
    newRole,
    ownerCount: await countOwners(ctx.workspace.id),
  });
  if (error) return { error };
  if (target.role === newRole) return {};
  await db.update(member).set({ role: newRole }).where(and(eq(member.id, target.id), eq(member.organizationId, ctx.workspace.id)));
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorUserId: ctx.user.id,
    action: "member.role_changed",
    targetType: "member",
    targetId: target.id,
    metadata: { from: target.role, to: newRole },
  });
  revalidatePath("/kullanicilar");
  return { success: "Rol güncellendi." };
}

export async function removeMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext();
  const target = await getMemberInWorkspace(ctx.workspace.id, String(formData.get("memberId") ?? ""));
  if (!target) return { error: "Üye bulunamadı." };
  const error = checkRemoval({
    actorRole: ctx.role,
    actorMemberId: ctx.memberId,
    target: { memberId: target.id, role: target.role },
    ownerCount: await countOwners(ctx.workspace.id),
  });
  if (error) return { error };
  await db.delete(member).where(and(eq(member.id, target.id), eq(member.organizationId, ctx.workspace.id)));
  await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "member.removed", targetType: "member", targetId: target.id });
  revalidatePath("/kullanicilar");
  return { success: "Üye çalışma alanından çıkarıldı." };
}

export type InviteState = FormState & { inviteLink?: string };

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const ctx = await getWorkspaceContext();
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().email("Geçerli bir e-posta adresi girin."), role: z.string() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: { email: parsed.error.issues[0].message }, values: { email: String(formData.get("email") ?? "") } };
  const error = checkInvite(ctx.role, parsed.data.role);
  if (error) return { error };
  try {
    const inv = await getAuth().api.createInvitation({
      headers: await headers(),
      body: { email: parsed.data.email, role: parsed.data.role as "viewer", organizationId: ctx.workspace.id },
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorUserId: ctx.user.id,
      action: "invitation.created",
      targetType: "invitation",
      targetId: inv.id,
      metadata: { role: parsed.data.role },
    });
    revalidatePath("/kullanicilar");
    const link = `${env().APP_URL}/davet/${inv.id}`;
    return env().RESEND_API_KEY
      ? { success: `Davet ${parsed.data.email} adresine gönderildi.` }
      : { success: "Davet oluşturuldu. E-posta servisi henüz ayarlanmadığı için bağlantıyı kişiye siz iletin:", inviteLink: link };
  } catch (err) {
    return { error: authErrorMessage(err, "Davet gönderilemedi."), values: { email: parsed.data.email } };
  }
}

export async function cancelInvitationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext();
  const id = String(formData.get("invitationId") ?? "");
  if (!can(ctx.role, "invitation", "cancel")) return { error: "Davet iptal etme yetkiniz yok." };
  const updated = await db
    .update(invitation)
    .set({ status: "canceled" })
    .where(and(eq(invitation.id, id), eq(invitation.organizationId, ctx.workspace.id), eq(invitation.status, "pending")))
    .returning({ id: invitation.id });
  if (updated.length === 0) return { error: "Davet bulunamadı." };
  await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "invitation.cancelled", targetType: "invitation", targetId: id });
  revalidatePath("/kullanicilar");
  return { success: "Davet iptal edildi." };
}

export async function acceptInvitationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(formData.get("invitationId") ?? "");
  try {
    const res = await getAuth().api.acceptInvitation({ headers: await headers(), body: { invitationId: id } });
    const orgId = res?.invitation.organizationId;
    if (orgId) {
      await getAuth().api.setActiveOrganization({ headers: await headers(), body: { organizationId: orgId } });
      await recordAudit({ workspaceId: orgId, actorUserId: user.id, action: "invitation.accepted", targetType: "invitation", targetId: id });
    }
  } catch (err) {
    return { error: authErrorMessage(err, "Davet kabul edilemedi.") };
  }
  redirect("/panel");
}
