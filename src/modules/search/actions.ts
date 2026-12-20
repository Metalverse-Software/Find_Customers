"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { recordAudit } from "@/modules/audit/audit";
import { startRun } from "@/modules/runs/actions";
import type { FormState } from "@/modules/auth/actions";
import { can } from "@/modules/auth/permissions";
import { assertPermission, getWorkspaceContext, PermissionError } from "@/modules/workspace/context";
import { hasErrors, parseCriteria, validateCriteria, type CriteriaIssue } from "./criteria";
import { copyName, deleteSearchProfile, getSearchProfile, insertSearchProfile, nameTaken, updateSearchProfile } from "./profiles";

const nameSchema = z.string().trim().min(2, "Arama adı en az 2 karakter olmalı.").max(80, "Arama adı en fazla 80 karakter olabilir.");

export type SaveProfileResult = { error?: string; nameError?: string; issues?: CriteriaIssue[] };

/**
 * Creates or updates a search profile. Called from the wizard with plain data
 * (not FormData); everything is validated again here, the client is never trusted.
 */
export async function saveSearchProfileAction(input: { id?: string | null; name: string; criteria: unknown; start?: boolean }): Promise<SaveProfileResult> {
  let ctx;
  try {
    ctx = await assertPermission("search", "create");
  } catch (err) {
    return { error: err instanceof PermissionError ? err.message : "Kaydedilemedi." };
  }
  const name = nameSchema.safeParse(input.name);
  if (!name.success) return { nameError: name.error.issues[0].message };
  const parsed = parseCriteria(input.criteria);
  if (!parsed.ok) return { error: parsed.message };
  const issues = validateCriteria(parsed.criteria);
  if (hasErrors(issues)) return { issues, error: "Kaydetmeden önce işaretli sorunları düzeltin." };

  const id = input.id || null;
  if (id && !(await getSearchProfile(ctx.workspace.id, id))) return { error: "Bu arama profili bulunamadı. Silinmiş olabilir." };
  if (await nameTaken(ctx.workspace.id, name.data, id)) return { nameError: "Bu çalışma alanında aynı adla bir arama zaten var." };

  let savedId: string;
  try {
    if (id) {
      await updateSearchProfile({ workspaceId: ctx.workspace.id, id, name: name.data, criteria: parsed.criteria, userId: ctx.user.id });
      savedId = id;
    } else {
      savedId = await insertSearchProfile({ workspaceId: ctx.workspace.id, name: name.data, criteria: parsed.criteria, userId: ctx.user.id });
    }
  } catch {
    // Unique index race: someone saved the same name a moment ago.
    return { nameError: "Bu çalışma alanında aynı adla bir arama zaten var." };
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorUserId: ctx.user.id,
    action: id ? "search_profile.updated" : "search_profile.created",
    targetType: "search_profile",
    targetId: savedId,
    metadata: { name: name.data },
  });
  revalidatePath("/kayitli-aramalar");
  if (input.start) {
    const started = await startRun(savedId);
    if ("runId" in started) redirect(`/arama-gecmisi/${started.runId}`);
    redirect(`/musteri-bul?profil=${savedId}&kaydedildi=1&baslatilamadi=${encodeURIComponent(started.error)}`);
  }
  redirect(`/musteri-bul?profil=${savedId}&kaydedildi=1`);
}

export async function duplicateSearchProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertPermission("search", "create");
  } catch (err) {
    return { error: err instanceof PermissionError ? err.message : "Kopyalanamadı." };
  }
  const source = await getSearchProfile(ctx.workspace.id, String(formData.get("id") ?? ""));
  if (!source) return { error: "Arama profili bulunamadı." };
  const name = await copyName(ctx.workspace.id, source.name);
  const newId = await insertSearchProfile({ workspaceId: ctx.workspace.id, name, criteria: source.criteria, userId: ctx.user.id });
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorUserId: ctx.user.id,
    action: "search_profile.duplicated",
    targetType: "search_profile",
    targetId: newId,
    metadata: { from: source.id, name },
  });
  revalidatePath("/kayitli-aramalar");
  return { success: `“${name}” oluşturuldu.` };
}

/** Members with search:delete can delete any profile; others only the ones they created. */
export async function deleteSearchProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext();
  const profile = await getSearchProfile(ctx.workspace.id, String(formData.get("id") ?? ""));
  if (!profile) return { error: "Arama profili bulunamadı." };
  const allowed = can(ctx.role, "search", "delete") || (can(ctx.role, "search", "create") && profile.createdBy === ctx.user.id);
  if (!allowed) return { error: "Bu aramayı silme yetkiniz yok. Yalnızca kendi oluşturduğunuz aramaları silebilirsiniz." };
  await deleteSearchProfile(ctx.workspace.id, profile.id);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorUserId: ctx.user.id,
    action: "search_profile.deleted",
    targetType: "search_profile",
    targetId: profile.id,
    metadata: { name: profile.name },
  });
  revalidatePath("/kayitli-aramalar");
  return { success: `“${profile.name}” silindi.` };
}
