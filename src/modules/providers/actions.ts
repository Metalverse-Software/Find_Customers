"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/modules/auth/actions";
import { recordAudit } from "@/modules/audit/audit";
import { upsertProviderSetting } from "@/modules/runs/repo";
import { assertPermission, PermissionError } from "@/modules/workspace/context";
import { getAdapter } from "./registry";

export async function checkProviderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertPermission("provider", "manage");
  } catch (err) {
    return { error: err instanceof PermissionError ? err.message : "Test edilemedi." };
  }
  const adapter = getAdapter(String(formData.get("key") ?? ""));
  if (!adapter) return { error: "Kaynak bulunamadı." };
  let ok = false;
  let message: string;
  try {
    const res = await Promise.race([
      adapter.healthCheck(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 10_000)),
    ]);
    ok = res.ok;
    message = `${res.message}${res.latencyMs ? ` (${res.latencyMs} ms)` : ""}`;
  } catch {
    message = "Kaynak 10 saniye içinde yanıt vermedi.";
  }
  await upsertProviderSetting(ctx.workspace.id, adapter.key, { lastCheckAt: new Date(), lastCheckOk: ok, lastCheckMessage: message.slice(0, 300) });
  await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "provider.checked", targetType: "provider", targetId: adapter.key, metadata: { ok } });
  revalidatePath("/veri-kaynaklari");
  return ok ? { success: message } : { error: message };
}

export async function toggleProviderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertPermission("provider", "manage");
  } catch (err) {
    return { error: err instanceof PermissionError ? err.message : "Kaydedilemedi." };
  }
  const adapter = getAdapter(String(formData.get("key") ?? ""));
  if (!adapter) return { error: "Kaynak bulunamadı." };
  const enabled = formData.get("enabled") === "true";
  await upsertProviderSetting(ctx.workspace.id, adapter.key, { enabled });
  await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "provider.updated", targetType: "provider", targetId: adapter.key, metadata: { enabled } });
  revalidatePath("/veri-kaynaklari");
  return { success: enabled ? "Kaynak açıldı." : "Kaynak kapatıldı." };
}
