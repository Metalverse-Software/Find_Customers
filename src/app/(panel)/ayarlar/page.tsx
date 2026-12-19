import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceNameForm } from "@/components/forms/workspace-forms";
import { Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/tr/format";
import { AUDIT_LABELS, listAuditEvents, type AuditAction } from "@/modules/audit/audit";
import { can } from "@/modules/auth/permissions";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Ayarlar" };

export default async function SettingsPage() {
  const ctx = await requirePermission("organization", "update");
  const canReadAudit = can(ctx.role, "audit", "read");
  const events = canReadAudit ? await listAuditEvents(ctx.workspace.id, 50) : [];

  return (
    <>
      <PageHeader title="Ayarlar" description="Çalışma alanı bilgileri ve işlem kayıtları." />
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
