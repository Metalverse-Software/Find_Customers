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
  | "provider.checked";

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
