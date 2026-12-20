import type { Metadata } from "next";
import { ProviderControls } from "@/components/runs/provider-controls";
import { DemoBadge } from "@/components/runs/run-badges";
import { Badge, Card, PageHeader } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { listAdapters } from "@/modules/providers/registry";
import { FIELD_LABELS } from "@/modules/providers/types";
import { listProviderSettings, providerRequestsSince, startOfMonth } from "@/modules/runs/repo";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Veri Kaynakları" };

export default async function ProvidersPage() {
  const ctx = await requirePermission("provider", "read");
  const settings = new Map((await listProviderSettings(ctx.workspace.id)).map((s) => [s.providerKey, s]));
  const canManage = can(ctx.role, "provider", "manage");
  const adapters = listAdapters();
  const usage = new Map(
    await Promise.all(
      adapters.filter((a) => a.monthlyRequestLimit?.() != null).map(async (a) => [a.key, await providerRequestsSince(a.key, startOfMonth())] as const),
    ),
  );

  return (
    <>
      <PageHeader
        title="Veri Kaynakları"
        description="Aramalarda kullanılabilecek kaynaklar, durumları ve sınırlamaları. API anahtarları sunucu ortam değişkenlerinde tutulur ve burada gösterilmez."
      />
      <ul className="flex flex-col gap-4">
        {adapters.map((a) => {
          const av = a.availability();
          const s = settings.get(a.key);
          const enabled = s?.enabled ?? true;
          const cap = a.capabilities();
          const state =
            !enabled ? (
              <Badge>Kapalı</Badge>
            ) : av.state === "ready" ? (
              <Badge tone="brand">Kullanıma hazır</Badge>
            ) : av.state === "not_configured" ? (
              <Badge tone="purple">Yapılandırılmadı</Badge>
            ) : (
              <Badge>Faz {av.phase} ile eklenecek</Badge>
            );
          return (
            <li key={a.key}>
              <Card className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
                      {a.displayName} {a.demo ? <DemoBadge /> : null} {state}
                    </h2>
                    <p className="text-sm text-muted">{a.description}</p>
                    {av.state === "not_configured" ? <p className="text-sm text-[#53389e]">{av.reason}</p> : null}
                  </div>
                  {canManage ? <ProviderControls providerKey={a.key} enabled={enabled} canCheck={av.state !== "not_implemented"} /> : null}
                </div>
                <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold">Ülkeler</dt>
                    <dd className="text-muted">{cap.countries.map((c) => (c === "TR" ? "Türkiye" : c)).join(", ")}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Kaynağın kendisinin uyguladığı filtreler</dt>
                    <dd className="text-muted">{cap.nativeFilters.length ? cap.nativeFilters.join(", ") : "Yok; tüm kriterler sonuçlar alındıktan sonra uygulanır."}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-semibold">Verebildiği alanlar</dt>
                    <dd className="text-muted">{cap.fields.map((f) => FIELD_LABELS[f]).join(", ")}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Sınırlar</dt>
                    <dd className="text-muted">{cap.limits}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Maliyet</dt>
                    <dd className="text-muted">{cap.cost}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Kullanım koşulları</dt>
                    <dd className="text-muted">{cap.terms}</dd>
                  </div>
                  {usage.has(a.key) ? (
                    <div>
                      <dt className="font-semibold">Bu ayki kullanım (tüm çalışma alanları)</dt>
                      <dd className="text-muted">
                        {formatNumber(usage.get(a.key)!)} / {formatNumber(a.monthlyRequestLimit!()!)} istek
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt className="font-semibold">Son bağlantı testi</dt>
                    <dd className="text-muted">
                      {s?.lastCheckAt ? `${formatDateTime(s.lastCheckAt)} · ${s.lastCheckOk ? "Başarılı" : "Başarısız"}: ${s.lastCheckMessage ?? ""}` : "Henüz test edilmedi."}
                    </dd>
                  </div>
                </dl>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
