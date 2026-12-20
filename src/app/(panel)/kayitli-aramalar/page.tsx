import type { Metadata } from "next";
import Link from "next/link";
import { StartRunButton } from "@/components/runs/run-controls";
import { DeleteProfileButton, DuplicateProfileButton } from "@/components/search/profile-actions";
import { Badge, Button, Card, Input, PageHeader, buttonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { listSearchProfiles } from "@/modules/search/profiles";
import { SOURCE_LABELS, summarizeCriteria } from "@/modules/search/summary";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Kayıtlı Aramalar" };

export default async function SavedSearchesPage({ searchParams }: PageProps<"/kayitli-aramalar">) {
  const ctx = await requirePermission("search", "read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const profiles = await listSearchProfiles(ctx.workspace.id, q);
  const canEdit = can(ctx.role, "search", "create");
  const canDeleteAny = can(ctx.role, "search", "delete");
  const canRun = can(ctx.role, "search", "run");

  return (
    <>
      <PageHeader
        title="Kayıtlı Aramalar"
        description="Kaydettiğiniz arama profilleri. Düzenleyebilir, kopyalayabilir ve veri kaynakları bağlandığında yeniden çalıştırabilirsiniz."
        actions={
          canEdit ? (
            <Link href="/musteri-bul" className={buttonClass("primary")}>
              Yeni arama
            </Link>
          ) : null
        }
      />

      <form role="search" className="flex max-w-lg gap-2" action="/kayitli-aramalar">
        <label htmlFor="q" className="sr-only">
          Arama adında ara
        </label>
        <Input id="q" name="q" defaultValue={q} placeholder="Arama adında ara (örn. sisli)" />
        <Button type="submit">Ara</Button>
      </form>

      {profiles.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-bold">{q ? "Eşleşen arama yok" : "Henüz kayıtlı arama yok"}</h2>
          <p className="text-sm text-muted">
            {q ? `“${q}” adında bir arama bulunamadı.` : "Müşteri Bul ekranında kriterlerinizi belirleyip profil olarak kaydedin."}
          </p>
          {q ? (
            <Link href="/kayitli-aramalar" className="text-sm font-semibold text-brand-700">
              Tüm aramaları göster
            </Link>
          ) : null}
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {profiles.map((p) => {
            const summary = summarizeCriteria(p.criteria);
            const canDelete = canDeleteAny || (canEdit && p.createdBy === ctx.user.id);
            return (
              <li key={p.id}>
                <Card className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h2 className="font-display text-lg font-bold">
                        {canEdit ? (
                          <Link href={`/musteri-bul?profil=${p.id}`} className="hover:underline">
                            {p.name}
                          </Link>
                        ) : (
                          p.name
                        )}
                      </h2>
                      <p className="text-xs text-muted">
                        {p.updatedByName ?? "Silinmiş kullanıcı"} · son değişiklik {formatDateTime(p.updatedAt)}
                        {p.lastRunAt ? ` · son çalıştırma ${formatDateTime(p.lastRunAt)}` : " · henüz çalıştırılmadı"}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex flex-wrap items-start gap-2">
                        <Link href={`/musteri-bul?profil=${p.id}`} className={buttonClass("secondary")}>
                          Düzenle
                        </Link>
                        <DuplicateProfileButton id={p.id} />
                        {canDelete ? <DeleteProfileButton id={p.id} name={p.name} /> : null}
                        {canRun ? <StartRunButton profileId={p.id} /> : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    {summary.map((s) => (
                      <p key={s} className="text-sm leading-relaxed text-[#344054]">
                        {s}
                      </p>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.criteria.sources.length ? (
                      p.criteria.sources.map((s) => <Badge key={s}>{SOURCE_LABELS[s]}</Badge>)
                    ) : (
                      <Badge>Kaynak seçilmedi</Badge>
                    )}
                    <Badge tone="blue">En fazla {p.criteria.maxResults} sonuç</Badge>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted">
        Yeniden çalıştırma: Her çalıştırma yeni bir arama işi oluşturur ve sonuçlarını ayrı saklar; önceki sonuçlar silinmez. Faz 4&apos;ten itibaren yeni bulunan firmalar
        Potansiyel Müşteriler tablosuna eklenecek, zaten olanların bilgileri güncellenecek.
      </p>
    </>
  );
}
