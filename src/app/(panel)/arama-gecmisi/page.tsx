import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/runs/run-controls";
import { DemoBadge, RunStatusBadge } from "@/components/runs/run-badges";
import { Card, PageHeader, buttonClass } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { listRuns } from "@/modules/runs/repo";
import { isActive } from "@/modules/runs/status";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Arama Geçmişi" };

export default async function RunHistoryPage() {
  const ctx = await requirePermission("search", "read");
  const runs = await listRuns(ctx.workspace.id);
  const anyActive = runs.some((r) => isActive(r.status));

  return (
    <>
      <AutoRefresh active={anyActive} intervalMs={4000} />
      <PageHeader
        title="Arama Geçmişi"
        description="Çalıştırılan aramalar, durumları ve sonuç sayıları."
        actions={
          can(ctx.role, "search", "create") ? (
            <Link href="/kayitli-aramalar" className={buttonClass("secondary")}>
              Kayıtlı aramalar
            </Link>
          ) : null
        }
      />
      {runs.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-bold">Henüz arama çalıştırılmadı</h2>
          <p className="text-sm text-muted">Kayıtlı bir aramayı çalıştırdığınızda burada görünür.</p>
        </Card>
      ) : (
        <Card className="min-w-0">
          <div className="relative -mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs font-semibold text-muted uppercase">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2.5 pr-4">Arama</th>
                  <th scope="col" className="py-2.5 pr-4">Durum</th>
                  <th scope="col" className="py-2.5 pr-4">Başlatan</th>
                  <th scope="col" className="py-2.5 pr-4">Başlangıç</th>
                  <th scope="col" className="py-2.5 pr-4 text-right">Bulunan</th>
                  <th scope="col" className="py-2.5 pr-4 text-right">Uygun</th>
                  <th scope="col" className="py-2.5 text-right">Elenen</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="py-3 pr-4">
                      <Link href={`/arama-gecmisi/${r.id}`} className="font-semibold text-brand-700 hover:underline">
                        {r.profileName}
                      </Link>{" "}
                      {r.isDemo ? <DemoBadge /> : null}
                    </td>
                    <td className="py-3 pr-4">
                      <RunStatusBadge status={r.status} />
                    </td>
                    <td className="py-3 pr-4 text-muted">{r.startedByName ?? "—"}</td>
                    <td className="py-3 pr-4 whitespace-nowrap text-muted">{formatDateTime(r.createdAt)}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{formatNumber(r.discovered)}</td>
                    <td className="py-3 pr-4 text-right font-semibold tabular-nums">{formatNumber(r.accepted)}</td>
                    <td className="py-3 text-right tabular-nums text-muted">{formatNumber(r.rejected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
