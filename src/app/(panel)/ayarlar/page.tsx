import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceNameForm } from "@/components/forms/workspace-forms";
import { ScoringForm } from "@/components/leads/scoring-form";
import { Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/tr/format";
import { AUDIT_LABELS, listAuditEvents, type AuditAction } from "@/modules/audit/audit";
import { can } from "@/modules/auth/permissions";
import { getScoringRules } from "@/modules/leads/import";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Ayarlar" };

export default async function SettingsPage() {
  const ctx = await requirePermission("organization", "update");
  const canReadAudit = can(ctx.role, "audit", "read");
  const canScore = can(ctx.role, "settings", "manage");
  const [events, rules] = await Promise.all([canReadAudit ? listAuditEvents(ctx.workspace.id, 50) : [], canScore ? getScoringRules(ctx.workspace.id) : null]);

  return (
    <>
      <PageHeader title="Ayarlar" description="Çalışma alanı bilgileri, puanlama kuralları ve işlem kayıtları." />
      <Card className="flex max-w-xl flex-col gap-4">
        <h2 className="font-display text-lg font-bold">Çalışma alanı</h2>
        <WorkspaceNameForm mode="update" defaultValue={ctx.workspace.name} />
        <p className="text-sm text-muted">
          Başka bir ekip için ayrı bir alan mı lazım?{" "}
          <Link href="/calisma-alani/olustur" className="font-semibold text-brand-700">
            Yeni çalışma alanı oluşturun
          </Link>
          .
        </p>
      </Card>
      {rules ? (
        <Card className="flex max-w-3xl flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-lg font-bold">Puanlama kuralları</h2>
            <p className="text-sm text-muted">
              Puan 0–100 arasıdır ve firmanın arama kriterlerinize uyumunu gösterir. Eksik bilgi hiçbir zaman puan kazandırmaz. Kaydettiğinizde sürüm artar ve tüm firmaların puanı
              yeni kurallarla yeniden hesaplanır.
            </p>
          </div>
          <ScoringForm rules={rules} />
        </Card>
      ) : null}
      {canReadAudit ? (
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-bold">İşlem kayıtları</h2>
          {events.length === 0 ? (
            <p className="text-sm text-muted">Henüz kayıt yok.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
                  <span>
                    <span className="font-semibold">{AUDIT_LABELS[e.action as AuditAction] ?? e.action}</span>
                    {e.actorName ? <span className="text-muted"> · {e.actorName}</span> : null}
                  </span>
                  <time dateTime={e.createdAt.toISOString()} className="text-muted">
                    {formatDateTime(e.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </>
  );
}
