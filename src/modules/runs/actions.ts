"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/modules/auth/actions";
import { recordAudit } from "@/modules/audit/audit";
import { can } from "@/modules/auth/permissions";
import { getAdapter } from "@/modules/providers/registry";
import { hasErrors, validateCriteria } from "@/modules/search/criteria";
import { getSearchProfile } from "@/modules/search/profiles";
import { getWorkspaceContext } from "@/modules/workspace/context";
import { enqueueRun } from "./queue";
import { countActiveRuns, countRunsSince, createRun, disabledProviderKeys, providerRequestsSince, requestCancel, startOfMonth } from "./repo";

const MAX_ACTIVE = () => Number(process.env.MAX_ACTIVE_RUNS_PER_WORKSPACE ?? 2);
const MAX_PER_DAY = () => Number(process.env.MAX_RUNS_PER_DAY ?? 50);

/**
 * Starts a run from a saved profile. Checks permission, criteria, usable sources and
 * per-workspace quotas, snapshots the criteria and puts a job on the queue.
 */
export async function startRun(profileId: string): Promise<{ error: string } | { runId: string }> {
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, "search", "run")) return { error: "Arama başlatma yetkiniz yok." };
  const profile = await getSearchProfile(ctx.workspace.id, profileId);
  if (!profile) return { error: "Arama profili bulunamadı." };
  if (hasErrors(validateCriteria(profile.criteria))) return { error: "Bu profilde düzeltilmesi gereken sorunlar var. Önce profili düzenleyin." };

  const disabled = await disabledProviderKeys(ctx.workspace.id);
  const usable = profile.criteria.sources
    .map((k) => getAdapter(k))
    .filter((a) => a && a.availability().state === "ready" && !disabled.includes(a.key));
  if (usable.length === 0) {
    return { error: "Seçili kaynakların hiçbiri şu anda kullanılamıyor. Profilde DEMO kaynağı veya bağlı bir kaynak seçin." };
  }
  const overLimit: string[] = [];
  for (const a of usable) {
    const limit = a!.monthlyRequestLimit?.() ?? null;
    if (limit !== null && (await providerRequestsSince(a!.key, startOfMonth())) >= limit) overLimit.push(a!.displayName);
  }
  if (overLimit.length === usable.length) {
    return { error: `${overLimit.join(", ")} için bu ayki istek sınırı doldu. Yöneticiniz sınırı artırabilir ya da ay başını bekleyebilirsiniz.` };
  }
  if ((await countActiveRuns(ctx.workspace.id)) >= MAX_ACTIVE()) {
    return { error: `Aynı anda en fazla ${MAX_ACTIVE()} arama çalışabilir. Biri bitince tekrar deneyin.` };
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if ((await countRunsSince(ctx.workspace.id, since)) >= MAX_PER_DAY()) {
    return { error: `Son 24 saatte çalışma alanı başına ${MAX_PER_DAY()} arama sınırına ulaşıldı.` };
  }

  const runId = await createRun({
    workspaceId: ctx.workspace.id,
    profileId: profile.id,
    profileName: profile.name,
    criteria: profile.criteria,
    userId: ctx.user.id,
    isDemo: usable.some((a) => a!.demo),
  });
  try {
    await enqueueRun(runId);
  } catch {
    // The run stays queued; the worker or a retry can still pick it up.
    return { error: "Arama oluşturuldu ama kuyruğa eklenemedi. Veritabanı bağlantısını kontrol edin." };
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorUserId: ctx.user.id,
    action: "search_run.started",
    targetType: "search_run",
    targetId: runId,
    metadata: { profile: profile.name, sources: profile.criteria.sources },
  });
  revalidatePath("/arama-gecmisi");
  return { runId };
}

export async function startRunAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const res = await startRun(String(formData.get("profileId") ?? ""));
  if ("error" in res) return { error: res.error };
  redirect(`/arama-gecmisi/${res.runId}`);
}

export async function cancelRunAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, "search", "run")) return { error: "Arama durdurma yetkiniz yok." };
  const id = String(formData.get("runId") ?? "");
  const result = await requestCancel(ctx.workspace.id, id);
  if (result === "not_active") return { error: "Bu arama zaten bitmiş." };
  await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "search_run.cancelled", targetType: "search_run", targetId: id });
  revalidatePath(`/arama-gecmisi/${id}`);
  return { success: result === "cancelled" ? "Arama iptal edildi." : "Durdurma isteği alındı. Arama, işlediği sayfayı bitirince duracak." };
}
