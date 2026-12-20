import type { Metadata } from "next";
import Link from "next/link";
import { CreateListForm, DeleteListButton, DeleteTagButton } from "@/components/leads/list-forms";
import { Card, PageHeader } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { listLeadLists, listTags } from "@/modules/leads/queries";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Listeler" };

export default async function ListsPage() {
  const ctx = await requirePermission("lead", "read");
  const [lists, tagList] = await Promise.all([listLeadLists(ctx.workspace.id), listTags(ctx.workspace.id)]);
  const canUpdate = can(ctx.role, "lead", "update");
  const canDeleteAny = can(ctx.role, "lead", "delete");

  return (
    <>
      <PageHeader title="Listeler" description="Firmaları kampanya, bölge veya ekip bazında gruplayın. Bir firma birden çok listede olabilir." />
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          {lists.length === 0 ? (
            <div className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-bold">Henüz liste yok</h2>
              <p className="text-sm text-muted">
                Liste oluşturduktan sonra Potansiyel Müşteriler tablosunda firmaları seçip “Listeye ekle” ile ekleyebilirsiniz.
              </p>
            </div>
          ) : (
            <div className="relative -mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="text-xs font-semibold text-muted uppercase">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2.5 pr-4">Liste</th>
                    <th scope="col" className="py-2.5 pr-4 text-right">Firma</th>
                    <th scope="col" className="py-2.5 pr-4">Oluşturan</th>
                    <th scope="col" className="py-2.5 pr-4">Tarih</th>
                    <th scope="col" className="py-2.5">
                      <span className="sr-only">İşlemler</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lists.map((l) => (
                    <tr key={l.id} className="border-b border-line last:border-0">
                      <td className="py-3 pr-4">
                        <Link href={`/musteriler?liste=${l.id}`} className="font-semibold text-brand-700 hover:underline">
                          {l.name}
                        </Link>
                        {l.description ? <span className="block text-xs text-muted">{l.description}</span> : null}
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums">{formatNumber(l.companies)}</td>
                      <td className="py-3 pr-4 text-muted">{l.creator ?? "—"}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-muted">{formatDate(l.createdAt)}</td>
                      <td className="py-3 text-right">
                        {canUpdate && (canDeleteAny || l.createdBy === ctx.user.id) ? <DeleteListButton id={l.id} name={l.name} /> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-5">
          {canUpdate ? (
            <Card className="flex flex-col gap-4">
              <h2 className="font-display text-lg font-bold">Yeni liste</h2>
              <CreateListForm />
            </Card>
          ) : null}
          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-bold">Etiketler</h2>
            {tagList.length === 0 ? (
              <p className="text-sm text-muted">Henüz etiket yok. Firmalara tablodan veya firma sayfasından etiket ekleyebilirsiniz.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {tagList.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <Link href={`/musteriler?etiket=${t.id}`} className="font-medium text-brand-700 hover:underline">
                      {t.name}
                    </Link>
                    <span className="flex items-center gap-3">
                      <span className="text-xs text-muted tabular-nums">{formatNumber(t.companies)} firma</span>
                      {canDeleteAny ? <DeleteTagButton id={t.id} name={t.name} /> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
