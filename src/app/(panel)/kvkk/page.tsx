import type { Metadata } from "next";
import Link from "next/link";
import { AddSuppressionForm, RemoveSuppressionButton, RetentionForm } from "@/components/compliance/forms";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { provinceByCode } from "@/data/locations";
import { formatDate, formatNumber } from "@/lib/tr/format";
import { KIND_LABELS, SUPPRESSION_REASONS, type SuppressionKind, type SuppressionReason } from "@/modules/compliance/labels";
import { getRetention } from "@/modules/compliance/retention";
import { listSuppressions } from "@/modules/compliance/suppression";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "KVKK ve Veri Saklama" };

/** Shows a stored key in a readable form: phones as 0XXX XXX XX XX, name+city without the code. */
function displayKey(kind: string, key: string): string {
  if (kind === "phone") return `0${key.slice(0, 3)} ${key.slice(3, 6)} ${key.slice(6, 8)} ${key.slice(8)}`;
  if (kind === "name_city") {
    const [name, code] = key.split("|");
    return `${name} (${provinceByCode(code)?.name ?? code})`;
  }
  return key;
}

export default async function KvkkPage() {
  const ctx = await requirePermission("privacy", "manage");
  const [rows, retention] = await Promise.all([listSuppressions(ctx.workspace.id), getRetention(ctx.workspace.id)]);

  return (
    <>
      <PageHeader
        title="KVKK ve Veri Saklama"
        description="İtiraz ve silme taleplerini yönetin, verilerin ne kadar süre saklanacağını belirleyin."
      />
      <Alert tone="info">
        Tek bir firma için gelen talepte en hızlı yol: firma sayfasındaki <strong>“Veri silme / itiraz talebi”</strong> düğmesi. Firmayı ve kaynak kayıtlarını siler, bütün
        iletişim bilgilerini buraya ekler. Firma sistemde yoksa (ör. e-postayla gelen genel itiraz) aşağıdan elle ekleyin. Kamuya açık aydınlatma metni şablonu:{" "}
        <Link href="/gizlilik" className="font-semibold underline">
          /gizlilik
        </Link>
        .
      </Alert>
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Engelleme listesi</h2>
            <span className="text-sm text-muted tabular-nums">{formatNumber(rows.length)} kayıt</span>
          </div>
          <p className="text-sm text-muted">
            Bu listedeki alan adı, e-posta, telefon veya firma adı + il ile eşleşen kayıtlar aramalarda saklanmaz, tabloda hariç tutulur ve dışa aktarılmaz.
          </p>
          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">Henüz engellenen kayıt yok.</p>
          ) : (
            <div className="relative -mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs font-semibold text-muted uppercase">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2.5 pr-4">Tür</th>
                    <th scope="col" className="py-2.5 pr-4">Değer</th>
                    <th scope="col" className="py-2.5 pr-4">Gerekçe</th>
                    <th scope="col" className="py-2.5 pr-4">Tarih</th>
                    <th scope="col" className="py-2.5">
                      <span className="sr-only">İşlemler</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-line align-top last:border-0">
                      <td className="py-3 pr-4">
                        <Badge>{KIND_LABELS[r.kind as SuppressionKind] ?? r.kind}</Badge>
                      </td>
                      <td className="py-3 pr-4 font-medium break-all">{displayKey(r.kind, r.valueKey)}</td>
                      <td className="py-3 pr-4 text-muted">
                        {SUPPRESSION_REASONS[r.reason as SuppressionReason] ?? r.reason}
                        {r.note ? <span className="block text-xs">{r.note}</span> : null}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-muted">{formatDate(r.createdAt)}</td>
                      <td className="py-3 text-right">
                        <RemoveSuppressionButton id={r.id} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-4">
            <h2 className="font-display text-lg font-bold">Elle ekle</h2>
            <AddSuppressionForm />
          </Card>
          <Card className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-lg font-bold">Saklama süreleri</h2>
              <p className="text-sm text-muted">Süresi dolan veriler her gece 03:30&apos;da otomatik silinir. Firmalar ve notlar bu temizlikten etkilenmez.</p>
            </div>
            <RetentionForm settings={retention} />
          </Card>
        </div>
      </div>
    </>
  );
}
