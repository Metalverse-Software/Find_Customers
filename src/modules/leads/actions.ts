"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatNumber } from "@/lib/tr/format";
import { recordAudit } from "@/modules/audit/audit";
import type { FormState } from "@/modules/auth/actions";
import { can } from "@/modules/auth/permissions";
import { assertPermission, PermissionError } from "@/modules/workspace/context";
import { parseLeadFilters } from "./filters";
import { getScoringRules } from "./import";
import { getLeadList, getTag, listCompanyIds } from "./queries";
import { SCORE_DIMENSIONS } from "./scoring";
import {
  addCompaniesToList,
  addNote,
  createLeadList,
  deleteLeadList,
  deleteNote,
  deleteTag,
  listNameTaken,
  removeCompanyFromList,
  saveScoringRules,
  setCompaniesStatus,
  tagCompanies,
  untagCompany,
} from "./service";
import { isCompanyStatus, STATUS_LABELS } from "./status";

const tagName = z.string().trim().min(1, "Etiket adı boş olamaz.").max(40, "Etiket adı en fazla 40 karakter olabilir.");
const listName = z.string().trim().min(2, "Liste adı en az 2 karakter olmalı.").max(80, "Liste adı en fazla 80 karakter olabilir.");
const noteBody = z.string().trim().min(1, "Not boş olamaz.").max(2000, "Not en fazla 2.000 karakter olabilir.");
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function updater() {
  return assertPermission("lead", "update");
}

function fail(err: unknown, fallback = "İşlem yapılamadı."): FormState {
  if (err instanceof PermissionError) return { error: err.message };
  console.error(err);
  return { error: fallback };
}

function refreshLeads(companyId?: string) {
  revalidatePath("/musteriler");
  revalidatePath("/listeler");
  revalidatePath("/panel");
  if (companyId) revalidatePath(`/musteriler/${companyId}`);
}

/**
 * Bulk action from the table. `scope=all` applies to every company matching the filters in
 * `query` (capped at 5.000), otherwise to the checked `id` values.
 */
export async function bulkLeadAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const ws = ctx.workspace.id;
    let ids = fd.getAll("id").map(String);
    if (str(fd, "scope") === "all") {
      const filters = parseLeadFilters(Object.fromEntries(new URLSearchParams(str(fd, "query"))));
      ids = await listCompanyIds(ws, { ...filters, sayfa: 1 }, await getScoringRules(ws));
    }
    if (!ids.length) return { error: "Önce en az bir firma seçin." };
    const op = str(fd, "op");
    const value = str(fd, "value");

    if (op === "status") {
      if (!isCompanyStatus(value)) return { error: "Bir durum seçin." };
      const n = await setCompaniesStatus(ws, ids, value, ctx.user.id);
      await recordAudit({ workspaceId: ws, actorUserId: ctx.user.id, action: "lead.status_changed", targetType: "company", metadata: { count: n, status: value } });
      refreshLeads();
      return { success: n ? `${formatNumber(n)} firmanın durumu “${STATUS_LABELS[value]}” olarak değiştirildi.` : "Seçilen firmalar zaten bu durumda." };
    }
    if (op === "tag") {
      const name = tagName.safeParse(value);
      if (!name.success) return { error: name.error.issues[0].message };
      const { tag, added } = await tagCompanies(ws, ids, name.data);
      await recordAudit({ workspaceId: ws, actorUserId: ctx.user.id, action: "lead.tagged", targetType: "tag", targetId: tag.id, metadata: { count: added, name: tag.name } });
      refreshLeads();
      return { success: `${formatNumber(added)} firmaya “${tag.name}” etiketi eklendi.` };
    }
    if (op === "list") {
      const list = await getLeadList(ws, value);
      if (!list) return { error: "Bir liste seçin." };
      const n = await addCompaniesToList(ws, list.id, ids, ctx.user.id);
      await recordAudit({ workspaceId: ws, actorUserId: ctx.user.id, action: "lead.list_added", targetType: "list", targetId: list.id, metadata: { count: n } });
      refreshLeads();
      return { success: n ? `${formatNumber(n ?? 0)} firma “${list.name}” listesine eklendi.` : `Seçilen firmalar zaten “${list.name}” listesinde.` };
    }
    return { error: "Bir işlem seçin." };
  } catch (err) {
    return fail(err);
  }
}

export async function setCompanyStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const status = str(fd, "status");
    if (!isCompanyStatus(status)) return { error: "Geçersiz durum." };
    const n = await setCompaniesStatus(ctx.workspace.id, [id], status, ctx.user.id);
    if (n) await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.status_changed", targetType: "company", targetId: id, metadata: { count: 1, status } });
    refreshLeads(id);
    return { success: n ? `Durum “${STATUS_LABELS[status]}” olarak kaydedildi.` : "Firma zaten bu durumda." };
  } catch (err) {
    return fail(err);
  }
}

export async function addTagAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const name = tagName.safeParse(fd.get("name"));
    if (!name.success) return { error: name.error.issues[0].message };
    const { tag, added } = await tagCompanies(ctx.workspace.id, [id], name.data);
    if (added) await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.tagged", targetType: "tag", targetId: tag.id, metadata: { count: 1, name: tag.name } });
    refreshLeads(id);
    return { success: added ? `“${tag.name}” etiketi eklendi.` : `Firmada “${tag.name}” etiketi zaten var.` };
  } catch (err) {
    return fail(err);
  }
}

export async function removeTagAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const ok = await untagCompany(ctx.workspace.id, id, str(fd, "tagId"));
    if (ok) await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.untagged", targetType: "company", targetId: id });
    refreshLeads(id);
    return {};
  } catch (err) {
    return fail(err);
  }
}

export async function deleteTagAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("lead", "delete");
    const tag = await getTag(ctx.workspace.id, str(fd, "tagId"));
    if (!tag) return { error: "Etiket bulunamadı." };
    await deleteTag(ctx.workspace.id, tag.id);
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "tag.deleted", targetType: "tag", targetId: tag.id, metadata: { name: tag.name } });
    refreshLeads();
    return { success: `“${tag.name}” etiketi silindi.` };
  } catch (err) {
    return fail(err);
  }
}

export async function addNoteAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const body = noteBody.safeParse(fd.get("body"));
    if (!body.success) return { error: body.error.issues[0].message, values: { body: str(fd, "body") } };
    if (!(await addNote(ctx.workspace.id, id, ctx.user.id, body.data))) return { error: "Firma bulunamadı." };
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.note_added", targetType: "company", targetId: id });
    refreshLeads(id);
    return { success: "Not eklendi." };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteNoteAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    // Anyone may delete their own note; deleting someone else's needs lead:delete.
    const onlyAuthor = can(ctx.role, "lead", "delete") ? null : ctx.user.id;
    const ok = await deleteNote(ctx.workspace.id, str(fd, "noteId"), onlyAuthor);
    if (!ok) return { error: "Not silinemedi. Yalnızca kendi notlarınızı silebilirsiniz." };
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.note_deleted", targetType: "company", targetId: id });
    refreshLeads(id);
    return {};
  } catch (err) {
    return fail(err);
  }
}

export async function addToListAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const list = await getLeadList(ctx.workspace.id, str(fd, "listId"));
    if (!list) return { error: "Bir liste seçin." };
    const n = await addCompaniesToList(ctx.workspace.id, list.id, [id], ctx.user.id);
    if (n) await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.list_added", targetType: "list", targetId: list.id, metadata: { count: 1 } });
    refreshLeads(id);
    return { success: n ? `“${list.name}” listesine eklendi.` : `Firma zaten “${list.name}” listesinde.` };
  } catch (err) {
    return fail(err);
  }
}

export async function removeFromListAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const id = str(fd, "id");
    const listId = str(fd, "listId");
    const ok = await removeCompanyFromList(ctx.workspace.id, listId, id);
    if (ok) await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "lead.list_removed", targetType: "list", targetId: listId });
    refreshLeads(id);
    return {};
  } catch (err) {
    return fail(err);
  }
}

export async function createListAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = { name: str(fd, "name"), description: str(fd, "description") };
  try {
    const ctx = await updater();
    const name = listName.safeParse(values.name);
    if (!name.success) return { fieldErrors: { name: name.error.issues[0].message }, values };
    const description = values.description.trim().slice(0, 300) || null;
    if (await listNameTaken(ctx.workspace.id, name.data)) return { fieldErrors: { name: "Bu adla bir liste zaten var." }, values };
    let id: string;
    try {
      id = await createLeadList({ workspaceId: ctx.workspace.id, name: name.data, description, userId: ctx.user.id });
    } catch {
      return { fieldErrors: { name: "Bu adla bir liste zaten var." }, values };
    }
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "list.created", targetType: "list", targetId: id, metadata: { name: name.data } });
    refreshLeads();
    return { success: `“${name.data}” listesi oluşturuldu.` };
  } catch (err) {
    return { ...fail(err), values };
  }
}

export async function deleteListAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await updater();
    const list = await getLeadList(ctx.workspace.id, str(fd, "listId"));
    if (!list) return { error: "Liste bulunamadı." };
    // Researchers may delete their own lists; any list needs lead:delete.
    if (!can(ctx.role, "lead", "delete") && list.createdBy !== ctx.user.id) return { error: "Yalnızca kendi oluşturduğunuz listeleri silebilirsiniz." };
    await deleteLeadList(ctx.workspace.id, list.id);
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "list.deleted", targetType: "list", targetId: list.id, metadata: { name: list.name } });
    refreshLeads();
    return { success: `“${list.name}” listesi silindi. Firmalar silinmedi.` };
  } catch (err) {
    return fail(err);
  }
}

export async function saveScoringAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
  try {
    const ctx = await assertPermission("settings", "manage");
    const weights = Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, values[`w_${d.key}`]]));
    if (SCORE_DIMENSIONS.every((d) => Number(values[`w_${d.key}`]) <= 0)) return { error: "En az bir ölçütün ağırlığı sıfırdan büyük olmalı.", values };
    const strong = Number(values.b_strong);
    const good = Number(values.b_good);
    const possible = Number(values.b_possible);
    if (![strong, good, possible].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) return { error: "Bant sınırları 0 ile 100 arasında olmalı.", values };
    if (!(strong > good && good > possible)) return { error: "Bant sınırları büyükten küçüğe sıralanmalı: Güçlü > İyi > Olası.", values };
    const { rules, rescored } = await saveScoringRules(ctx.workspace.id, { weights, bands: { strong, good, possible } }, ctx.user.id);
    await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "scoring.updated", targetType: "scoring", metadata: { version: rules.version, weights: rules.weights, bands: rules.bands } });
    refreshLeads();
    revalidatePath("/ayarlar");
    return { success: `Puanlama kuralları kaydedildi (sürüm ${rules.version}). ${formatNumber(rescored)} firmanın puanı yeniden hesaplandı.` };
  } catch (err) {
    return { ...fail(err), values };
  }
}
