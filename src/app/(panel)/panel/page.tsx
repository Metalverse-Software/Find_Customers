import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";
import { ROLE_LABELS, can, isRoleName } from "@/modules/auth/permissions";
import { getWorkspaceContext } from "@/modules/workspace/context";
import { countSearchProfiles } from "@/modules/search/profiles";
import { formatNumber } from "@/lib/tr/format";
import { getScoringRules } from "@/modules/leads/import";
import { leadStats } from "@/modules/leads/queries";
import { BAND_LABELS } from "@/modules/leads/scoring";
import { STATUS_LABELS } from "@/modules/leads/status";
import { sourceOptions } from "@/modules/providers/registry";
import { countRunsSince, disabledProviderKeys } from "@/modules/runs/repo";
import { listPendingInvitations, listWorkspaceMembers } from "@/modules/workspace/queries";

export const metadata: Metadata = { title: "Panel" };

type Step = { title: string; detail: string; done: boolean; phase?: number; href?: string; cta?: string };

export default async function DashboardPage() {
  const ctx = await getWorkspaceContext();
  const rules = await getScoringRules(ctx.workspace.id);
  const [members, invites, profileCount, stats, runCount, disabled] = await Promise.all([
    listWorkspaceMembers(ctx.workspace.id),
    listPendingInvitations(ctx.workspace.id),
    countSearchProfiles(ctx.workspace.id),
    leadStats(ctx.workspace.id, rules),
    countRunsSince(ctx.workspace.id, new Date(0)),
    disabledProviderKeys(ctx.workspace.id),
  ]);
  const realSources = sourceOptions(disabled).filter((o) => o.available && !o.demo);
  const canSearch = can(ctx.role, "search", "create");
  const canManageMembers = can(ctx.role, "member", "update");
  const firstName = ctx.user.name.split(/\s+/)[0];

  const steps: Step[] = [
    { title: "Çalışma alanı oluşturuldu", detail: ctx.workspace.name, done: true },
    {
      title: "Ekibinizi davet edin",
      detail: `${members.length} üye${invites.length ? `, ${invites.length} bekleyen davet` : ""}`,
      done: members.length > 1,
      href: canManageMembers ? "/kullanicilar" : undefined,
      cta: "Kullanıcılara git",
    },
    {
      title: "Arama kriterlerini tanımlayın",
      detail: profileCount ? `${profileCount} kayıtlı arama profili` : "Sektör, il, ilçe ve anahtar kelimeyle arama profili oluşturun.",
      done: profileCount > 0,
      href: canSearch ? "/musteri-bul" : undefined,
      cta: "Müşteri Bul'a git",
    },
    {
      title: "Gerçek veri kaynağı bağlayın",
      detail: realSources.length ? realSources.map((o) => o.label).join(", ") : "Google Places ve firma web siteleri Faz 5'te, CSV içe aktarma Faz 6'da eklenecek. Şimdilik DEMO kaynakla deneyebilirsiniz.",
      done: realSources.length > 0,
      phase: realSources.length ? undefined : 5,
    },
    {
      title: "İlk aramanızı çalıştırın",
      detail: runCount ? `${formatNumber(runCount)} arama çalıştırıldı` : "Kayıtlı bir aramayı çalıştırın; sonuçlar Potansiyel Müşteriler'e aktarılır.",
      done: runCount > 0,
      href: canSearch ? "/kayitli-aramalar" : undefined,
      cta: "Kayıtlı aramalar",
    },
    {
      title: "İlk listenizi oluşturun",
      detail: stats.lists ? `${formatNumber(stats.lists)} liste` : "Sonuçları inceleyin, uygun firmaları bir listeye ekleyin.",
      done: stats.lists > 0,
      href: "/listeler",
      cta: "Listelere git",
    },
  ];

  return (
    <>
      <PageHeader
        title={`Hoş geldiniz, ${firstName}`}
        description={`${ctx.workspace.name} · ${isRoleName(ctx.role) ? ROLE_LABELS[ctx.role] : ctx.role}`}
      />
      {stats.total === 0 ? (
        <Card className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-bold">Henüz potansiyel müşteri yok</h2>
          <p className="text-sm leading-relaxed text-muted">
            Panel, ilk aramalarınız tamamlandığında gerçek sayılarla dolacak. Uygulama hiçbir zaman uydurma veri göstermez.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="flex flex-col gap-1">
              <span className="text-sm text-muted">Potansiyel müşteri</span>
              <span className="font-display text-3xl font-bold tabular-nums">{formatNumber(stats.total)}</span>
              {stats.demo ? <span className="text-xs font-semibold text-[#b54708]">{formatNumber(stats.demo)} tanesi DEMO (örnek veri)</span> : null}
            </Card>
            <Card className="flex flex-col gap-1">
              <span className="text-sm text-muted">Son 7 günde eklenen</span>
              <span className="font-display text-3xl font-bold tabular-nums">{formatNumber(stats.newThisWeek)}</span>
            </Card>
            <Card className="flex flex-col gap-1">
              <span className="text-sm text-muted">{BAND_LABELS.strong}</span>
              <span className="font-display text-3xl font-bold tabular-nums">{formatNumber(stats.bands.strong)}</span>
              <span className="text-xs text-muted">Puan {rules.bands.strong} ve üzeri</span>
            </Card>
            <Card className="flex flex-col gap-1">
              <span className="text-sm text-muted">Uygun olarak işaretlenen</span>
              <span className="font-display text-3xl font-bold tabular-nums">{formatNumber(stats.byStatus.qualified ?? 0)}</span>
            </Card>
          </div>
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Puan dağılımı</h2>
              <Link href="/musteriler" className="text-sm font-semibold text-brand-700 hover:underline">
                Tümünü gör
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(["strong", "good", "possible", "weak"] as const).map((b) => (
                <li key={b}>
                  <Link href={`/musteriler?bant=${b}`} className="flex flex-col rounded-lg border border-line p-3 hover:border-brand-600">
                    <span className="text-sm text-muted">{BAND_LABELS[b]}</span>
                    <span className="text-xl font-bold tabular-nums">{formatNumber(stats.bands[b])}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              Durumlar:{" "}
              {(["new", "reviewing", "qualified", "contacted", "not_fit", "excluded"] as const)
                .filter((s) => stats.byStatus[s])
                .map((s) => `${STATUS_LABELS[s]} ${formatNumber(stats.byStatus[s])}`)
                .join(" · ")}
            </p>
          </Card>
        </>
      )}
      <Card className="flex flex-col gap-4">
        <h2 className="font-display text-lg font-bold">Kurulum adımları</h2>
        <ol className="flex flex-col divide-y divide-line">
          {steps.map((s) => (
            <li key={s.title} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    s.done ? "bg-brand-600 text-white" : "border border-line text-muted"
                  }`}
                >
                  {s.done ? "✓" : ""}
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold">
                    {s.title}
                    <span className="sr-only">{s.done ? " (tamamlandı)" : " (bekliyor)"}</span>
                  </span>
                  <span className="text-sm text-muted">{s.detail}</span>
                </div>
              </div>
              {s.phase ? (
                <Badge>Faz {s.phase}</Badge>
              ) : s.href && !s.done ? (
                <Link href={s.href} className={buttonClass("secondary")}>
                  {s.cta}
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
