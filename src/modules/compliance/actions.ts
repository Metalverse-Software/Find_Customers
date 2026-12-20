"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { provinceByCode } from "@/data/locations";
import { formatNumber } from "@/lib/tr/format";
import { recordAudit } from "@/modules/audit/audit";
import type { FormState } from "@/modules/auth/actions";
import { assertPermission, PermissionError } from "@/modules/workspace/context";
import { RETENTION_FIELDS, sanitizeRetention } from "./labels";
import { saveRetention } from "./retention";
import {
  addSuppression,
  applySuppressions,
  eraseCompany,
  KIND_LABELS,
  removeSuppression,
  SUPPRESSION_KINDS,
  SUPPRESSION_REASONS,
  suppressionKey,
  type SuppressionKind,
  type SuppressionReason,
} from "./suppression";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function fail(err: unknown, fallback = "İşlem yapılamadı."): FormState {
  if (err instanceof PermissionError) return { error: err.message };
  console.error(err);
  return { error: fallback };
}

const isKind = (v: string): v is SuppressionKind => (SUPPRESSION_KINDS as readonly string[]).includes(v);
const isReason = (v: string): v is SuppressionReason => v in SUPPRESSION_REASONS;

/** Adds a value to the suppression list and hides matching companies right away. */
export async function addSuppressionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = { kind: str(fd, "kind"), value: str(fd, "value"), city: str(fd, "city"), reason: str(fd, "reason"), note: str(fd, "note") };
  try {
    const ctx = await assertPermission("privacy", "manage");
    if (!isKind(values.kind)) return { error: "Tür seçin.", values };
    if (!isReason(values.reason)) return { error: "Gerekçe seçin.", values };
    if (values.kind === "name_city" && !provinceByCode(values.city)) return { fieldErrors: { city: "Firma adıyla engellemek için il seçin." }, values };
    const key = suppressionKey(values.kind, values.value, values.city || null);
    if (!key) {
      const msg = {
        domain: "Geçerli bir alan adı veya web adresi yazın (ör. ornekfirma.com.tr).",
        email: "Geçerli bir e-posta adresi yazın.",
        phone: "10 haneli bir telefon numarası yazın (ör. 0212 555 00 00).",
        name_city: "Firma adını yazın.",
      }[values.kind];
      return { fieldErrors: { value: msg }, values };
    }
    const added = await addSuppression({
      workspaceId: ctx.workspace.id,
      kind: values.kind,
      valueKey: key,
      reason: values.reason,
      note: values.note.slice(0, 500) || null,
      userId: ctx.user.id,
    });
    if (!added) return { error: "Bu değer zaten engelleme listesinde.", values };
    const hidden = await applySuppressions(ctx.workspace.id);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorUserId: ctx.user.id,
      action: "suppression.added",
      targetType: "suppression",
      metadata: { kind: values.kind, reason: values.reason, companiesHidden: hidden },
    });
    revalidatePath("/kvkk");
    revalidatePath("/musteriler");
    return {
      success: `${KIND_LABELS[values.kind]} engelleme listesine eklendi.${hidden ? ` ${formatNumber(hidden)} firma hariç tutuldu ve iletişim bilgileri silindi.` : ""}`,
    };
  } catch (err) {
    return fail(err);
  }
}

export async function removeSuppressionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("privacy", "manage");
    const ok = await removeSuppression(ctx.workspace.id, str(fd, "id"));
    if (!ok) return { error: "Kayıt bulunamadı." };
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "suppression.removed", targetType: "suppression", targetId: str(fd, "id") });
    revalidatePath("/kvkk");
    return { success: "Engelleme kaldırıldı." };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Data subject request on a company page: deletes the company and its source records and
 * adds its domain, emails, phones and name+city to the suppression list.
 */
export async function eraseCompanyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let done = false;
  try {
    const ctx = await assertPermission("lead", "delete");
    const reason = str(fd, "reason");
    if (!isReason(reason)) return { error: "Gerekçe seçin." };
    if (fd.get("confirm") !== "on") return { error: "Silme işlemini onaylamak için kutuyu işaretleyin." };
    const companyId = str(fd, "companyId");
    const ok = await eraseCompany({ workspaceId: ctx.workspace.id, companyId, reason, note: str(fd, "note").slice(0, 500) || null, userId: ctx.user.id });
    if (!ok) return { error: "Firma bulunamadı." };
    // The company name is personal-data adjacent; the audit keeps only the id and reason.
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.erased", targetType: "company", targetId: companyId, metadata: { reason } });
    revalidatePath("/musteriler");
    revalidatePath("/panel");
    revalidatePath("/kvkk");
    done = true;
  } catch (err) {
    return fail(err);
  }
  if (done) redirect("/musteriler?silindi=1");
  return {};
}

export async function saveRetentionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("privacy", "manage");
    const raw = Object.fromEntries(RETENTION_FIELDS.map((f) => [f.key, str(fd, f.key)]));
    const s = sanitizeRetention(raw);
    await saveRetention(ctx.workspace.id, s, ctx.user.id);
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "retention.updated", targetType: "workspace", metadata: s });
    revalidatePath("/kvkk");
    const clamped = RETENTION_FIELDS.some((f) => raw[f.key] !== String(s[f.key]));
    return { success: clamped ? "Kaydedildi. İzin verilen aralığın dışındaki değerler en yakın sınıra çekildi." : "Saklama süreleri kaydedildi." };
  } catch (err) {
    return fail(err);
  }
}
