"use server";

import { revalidatePath } from "next/cache";
import { formatNumber } from "@/lib/tr/format";
import { recordAudit } from "@/modules/audit/audit";
import type { FormState } from "@/modules/auth/actions";
import { assertPermission, PermissionError } from "@/modules/workspace/context";
import { isCsvField, MAX_CSV_BYTES, MAX_CSV_ROWS, type CsvField } from "./parse";
import { createCsvImport, deleteCsvImport, setCsvImportStatus } from "./service";

function fail(err: unknown, fallback = "İşlem yapılamadı."): FormState {
  if (err instanceof PermissionError) return { error: err.message };
  console.error(err);
  return { error: fallback };
}

export async function importCsvAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("search", "create");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Bir CSV dosyası seçin." };
    if (file.size > MAX_CSV_BYTES) return { error: "Dosya en fazla 5 MB olabilir. Listeyi bölerek yükleyin." };
    if (!/\.(csv|txt)$/i.test(file.name)) return { error: "Yalnızca .csv dosyaları yüklenebilir. Excel'de “Farklı Kaydet > CSV UTF-8” seçin." };
    const count = Number(fd.get("columns") ?? 0);
    const mapping: (CsvField | "")[] = Array.from({ length: Math.min(Math.max(count, 0), 200) }, (_, i) => {
      const v = String(fd.get(`map_${i}`) ?? "");
      return isCsvField(v) ? v : "";
    });
    if (!mapping.includes("name")) return { error: "Hangi sütunun firma adı olduğunu seçin." };
    const r = await createCsvImport({ workspaceId: ctx.workspace.id, userId: ctx.user.id, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()), mapping });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorUserId: ctx.user.id,
      action: "csv_import.created",
      targetType: "csv_import",
      targetId: r.importId,
      metadata: { rows: r.rows, skipped: r.skipped },
    });
    revalidatePath("/csv-listeleri");
    const notes = [`${formatNumber(r.rows)} firma yüklendi.`];
    if (r.skipped) notes.push(`${formatNumber(r.skipped)} satırda firma adı olmadığı için atlandı.`);
    if (r.droppedEmails) notes.push(`Kişisel görünen ${formatNumber(r.droppedEmails)} e-posta adresi KVKK gereği alınmadı.`);
    if (r.truncated) notes.push(`Yalnızca ilk ${formatNumber(MAX_CSV_ROWS)} satır okundu.`);
    if (r.encoding !== "utf-8") notes.push("Dosya Türkçe Windows kodlamasıyla okundu.");
    notes.push("Müşteri Bul'da kaynak olarak “CSV içe aktarma”yı seçip kriterlerinizle süzebilirsiniz.");
    return { success: notes.join(" ") };
  } catch (err) {
    return fail(err, "Dosya okunamadı. Biçimini kontrol edip tekrar deneyin.");
  }
}

export async function csvImportStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const ctx = await assertPermission("search", "create");
    const id = String(fd.get("id") ?? "");
    const op = String(fd.get("op") ?? "");
    if (op === "delete") {
      const ctxDel = await assertPermission("lead", "delete");
      if (!(await deleteCsvImport(ctxDel.workspace.id, id))) return { error: "Liste bulunamadı." };
      await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "csv_import.deleted", targetType: "csv_import", targetId: id });
    } else {
      const status = op === "archive" ? "archived" : "active";
      if (!(await setCsvImportStatus(ctx.workspace.id, id, status))) return { error: "Liste bulunamadı." };
      if (status === "archived") await recordAudit({ workspaceId: ctx.workspace.id, actorUserId: ctx.user.id, action: "csv_import.archived", targetType: "csv_import", targetId: id });
    }
    revalidatePath("/csv-listeleri");
    return { success: "Güncellendi." };
  } catch (err) {
    return fail(err);
  }
}
