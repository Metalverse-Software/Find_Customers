import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { auditEvents, user } from "@/db/schema";

export type AuditAction =
  | "workspace.created"
  | "workspace.updated"
  | "member.role_changed"
  | "member.removed"
  | "invitation.created"
  | "invitation.cancelled"
  | "invitation.accepted"
  | "search_profile.created"
  | "search_profile.updated"
  | "search_profile.duplicated"
  | "search_profile.deleted"
  | "search_run.started"
  | "search_run.cancelled"
  | "provider.updated"
  | "provider.checked"
  | "lead.status_changed"
  | "lead.tagged"
  | "lead.untagged"
  | "lead.note_added"
  | "lead.note_deleted"
  | "lead.list_added"
  | "lead.list_removed"
  | "list.created"
  | "list.deleted"
  | "tag.deleted"
  | "scoring.updated"
  | "export.created"
  | "suppression.added"
  | "suppression.removed"
  | "lead.erased"
  | "csv_import.created"
  | "csv_import.archived"
  | "csv_import.deleted"
  | "retention.updated";

export const AUDIT_LABELS: Record<AuditAction, string> = {
  "workspace.created": "Çalışma alanı oluşturuldu",
  "workspace.updated": "Çalışma alanı güncellendi",
  "member.role_changed": "Üye rolü değiştirildi",
  "member.removed": "Üye çıkarıldı",
  "invitation.created": "Davet gönderildi",
  "invitation.cancelled": "Davet iptal edildi",
  "invitation.accepted": "Davet kabul edildi",
  "search_profile.created": "Arama profili oluşturuldu",
  "search_profile.updated": "Arama profili güncellendi",
  "search_profile.duplicated": "Arama profili kopyalandı",
  "search_profile.deleted": "Arama profili silindi",
  "search_run.started": "Arama başlatıldı",
  "search_run.cancelled": "Arama durduruldu",
  "provider.updated": "Veri kaynağı ayarı değiştirildi",
  "provider.checked": "Veri kaynağı bağlantısı test edildi",
  "lead.status_changed": "Firma durumu değiştirildi",
  "lead.tagged": "Firmalara etiket eklendi",
  "lead.untagged": "Firmadan etiket kaldırıldı",
  "lead.note_added": "Firmaya not eklendi",
  "lead.note_deleted": "Firma notu silindi",
  "lead.list_added": "Firmalar listeye eklendi",
  "lead.list_removed": "Firma listeden çıkarıldı",
  "list.created": "Liste oluşturuldu",
  "list.deleted": "Liste silindi",
  "tag.deleted": "Etiket silindi",
  "scoring.updated": "Puanlama kuralları değiştirildi",
  "export.created": "Veri dışa aktarıldı",
  "suppression.added": "Engelleme listesine eklendi",
  "suppression.removed": "Engelleme listesinden çıkarıldı",
  "lead.erased": "Firma verisi silindi (KVKK talebi)",
  "csv_import.created": "CSV listesi yüklendi",
  "csv_import.archived": "CSV listesi arşivlendi",
  "csv_import.deleted": "CSV listesi silindi",
  "retention.updated": "Saklama süreleri değiştirildi",
};

export async function recordAudit(
  input: {
    workspaceId: string;
    actorUserId: string | null;
    action: AuditAction;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
  },
  db: Db = defaultDb,
) {
  await db.insert(auditEvents).values({
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    metadata: input.metadata ?? {},
  });
}

/** Always scoped to one workspace: there is no way to list another workspace's events. */
export async function listAuditEvents(workspaceId: string, limit = 50, db: Db = defaultDb) {
  return db
    .select({
      id: auditEvents.id,
      action: auditEvents.action,
      targetType: auditEvents.targetType,
      metadata: auditEvents.metadata,
      createdAt: auditEvents.createdAt,
      actorName: user.name,
    })
    .from(auditEvents)
    .leftJoin(user, eq(user.id, auditEvents.actorUserId))
    .where(and(eq(auditEvents.workspaceId, workspaceId)))
    .orderBy(desc(auditEvents.createdAt))
    .limit(Math.min(Math.max(limit, 1), 200));
}
