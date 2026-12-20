import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";
import { ROLE_LABELS, can, isRoleName } from "@/modules/auth/permissions";
import { getWorkspaceContext } from "@/modules/workspace/context";
import { countSearchProfiles } from "@/modules/search/profiles";
import { listPendingInvitations, listWorkspaceMembers } from "@/modules/workspace/queries";

export const metadata: Metadata = { title: "Panel" };

type Step = { title: string; detail: string; done: boolean; phase?: number; href?: string; cta?: string };

export default async function DashboardPage() {
  const ctx = await getWorkspaceContext();
  const [members, invites, profileCount] = await Promise.all([
    listWorkspaceMembers(ctx.workspace.id),
    listPendingInvitations(ctx.workspace.id),
    countSearchProfiles(ctx.workspace.id),
  ]);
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
    { title: "Veri kaynağı bağlayın", detail: "Google Places, firma web siteleri, CSV içe aktarma.", done: false, phase: 3 },
    { title: "İlk potansiyel müşteri listenizi oluşturun", detail: "Sonuçları inceleyin, listeye ekleyin, dışa aktarın.", done: false, phase: 4 },
  ];

  return (
    <>
      <PageHeader
        title={`Hoş geldiniz, ${firstName}`}
        description={`${ctx.workspace.name} · ${isRoleName(ctx.role) ? ROLE_LABELS[ctx.role] : ctx.role}`}
      />
      <Card className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-bold">Henüz potansiyel müşteri yok</h2>
        <p className="text-sm leading-relaxed text-muted">
          Panel, ilk aramalarınız tamamlandığında gerçek sayılarla dolacak. Uygulama hiçbir zaman örnek veya tahmini veri göstermez.
        </p>
      </Card>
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
