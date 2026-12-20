import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Badge, Button, Card, PageHeader } from "@/components/ui";
import { provinceByCode } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { formatDateTime, formatNumber } from "@/lib/tr/format";
import { EXPORT_FORMATS, EXPORT_HEADERS, MAX_EXPORT_ROWS, exportPreview, listExports } from "@/modules/exports/service";
import { leadsHref, parseLeadFilters, type LeadFilters } from "@/modules/leads/filters";
import { getLeadList, getTag } from "@/modules/leads/queries";
import { BAND_LABELS } from "@/modules/leads/scoring";
import { STATUS_LABELS } from "@/modules/leads/status";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Dışa Aktarımlar" };

const ERRORS: Record<string, string> = {
  onay: "Dışa aktarmak için KVKK ve İYS sorumluluk onayını işaretlemelisiniz.",
  bos: "Bu filtrelerle dışa aktarılacak firma yok. Örnek veriyi dahil etmeyi veya filtreleri değiştirmeyi deneyin.",
};

async function filterSummary(ws: string, f: LeadFilters): Promise<string[]> {
  const out: string[] = [];
  if (f.liste) out.push(`Liste: ${(await getLeadList(ws, f.liste))?.name ?? "—"}`);
  if (f.etiket) out.push(`Etiket: ${(await getTag(ws, f.etiket))?.name ?? "—"}`);
  if (f.q) out.push(`Arama: “${f.q}”`);
  if (f.il) out.push(`İl: ${provinceByCode(f.il)?.name}`);
  if (f.sektor) out.push(`Sektör: ${sectorByKey(f.sektor)?.label}`);
  if (f.durum && f.durum !== "excluded") out.push(`Durum: ${STATUS_LABELS[f.durum]}`);
  if (f.bant) out.push(`Bant: ${BAND_LABELS[f.bant]}`);
  if (f.veri) out.push(f.veri === "demo" ? "Yalnızca örnek veri" : "Yalnızca gerçek veri");
  return out;
}

export default async function ExportsPage(props: PageProps<"/disa-aktarimlar">) {
  const ctx = await requirePermission("lead", "export");
  const ws = ctx.workspace.id;
  const sp = await props.searchParams;
  const f = parseLeadFilters(sp);
  const error = typeof sp.hata === "string" ? ERRORS[sp.hata] : undefined;
  const query = leadsHref({ ...f, sayfa: 1 }, "").replace(/^\?/, "");
  const [preview, history, summary] = await Promise.all([exportPreview(ws, f), listExports(ws), filterSummary(ws, f)]);
  const real = preview.total - preview.demo;

  return (
    <>
      <PageHeader
        title="Dışa Aktarımlar"
        description="Potansiyel müşterileri CSV veya Excel olarak indirin. Her indirme kimin, ne zaman, kaç kayıt aldığıyla kaydedilir."
      />
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-lg font-bold">Yeni dışa aktarım</h2>
            <p className="text-sm text-muted">
              {summary.length ? summary.join(" · ") : "Filtre yok: hariç tutulanlar dışındaki tüm firmalar."}{" "}
              <Link href={leadsHref({ ...f, sayfa: 1 })} className="font-semibold text-brand-700 hover:underline">
                Filtreleri değiştir
              </Link>
            </p>
          </div>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-line p-3">
              <dt className="text-xs font-semibold text-muted">Gerçek kayıt</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">{formatNumber(real)}</dd>
            </div>
            <div className="rounded-lg border border-line p-3">
              <dt className="text-xs font-semibold text-muted">Örnek (DEMO) kayıt</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">{formatNumber(preview.demo)}</dd>
            </div>
            <div className="rounded-lg border border-line p-3">
              <dt className="text-xs font-semibold text-muted">En fazla</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">{formatNumber(MAX_EXPORT_ROWS)}</dd>
            </div>
          </dl>
          <form method="post" action="/api/disa-aktar" className="flex flex-col gap-4">
            <input type="hidden" name="query" value={query} />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold text-[#344054]">Dosya biçimi</legend>
              {Object.entries(EXPORT_FORMATS).map(([value, label], i) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="format" value={value} defaultChecked={i === 0} className="size-4 accent-brand-600" />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="includeDemo" className="mt-0.5 size-4 accent-brand-600" defaultChecked={real === 0 && preview.demo > 0} />
              <span>
                Örnek (DEMO) kayıtları da dahil et. <span className="text-muted">Bu kayıtlar gerçek firma değildir; dosyada “Örnek veri: Evet” olarak işaretlenir.</span>
              </span>
            </label>
            <Alert tone="warning">
              <strong>Ticari ileti uyarısı (İYS):</strong> Bu listedeki firmalara e-posta, SMS veya arama ile ticari ileti göndermeden önce 6563 sayılı
              Kanun ve Ticari İletişim Yönetmeliği kapsamında onay gerekip gerekmediğini kontrol edin. Tacir ve esnaflara gönderilen iletilerde
              onay aranmasa da alıcıların İYS üzerinden ret hakkı vardır; göndermeden önce İYS kontrolü yapın ve her iletide ret yolu sunun.
            </Alert>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="ack" required className="mt-0.5 size-4 accent-brand-600" />
              <span>
                Verileri yalnızca meşru iş geliştirme amacıyla kullanacağımı, KVKK ve İYS kurallarına uyacağımı ve itiraz eden firmaları engelleme listesine
                ekleteceğimi onaylıyorum.
              </span>
            </label>
            <Button type="submit" variant="primary" className="self-start" disabled={preview.total === 0}>
              Dosyayı indir
            </Button>
            <p className="text-xs text-muted">
              Hariç tutulan firmalar ve engelleme listesindeki kayıtlar hiçbir zaman dışa aktarılmaz. Sütunlar: {EXPORT_HEADERS.join(", ")}.
            </p>
          </form>
        </Card>
        <Card className="flex min-w-0 flex-col gap-3">
          <h2 className="font-display text-lg font-bold">Geçmiş</h2>
          {history.length === 0 ? (
            <p className="text-sm text-muted">Henüz dışa aktarım yapılmadı.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {history.map((h) => (
                <li key={h.id} className="flex flex-col gap-1 py-2.5 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold tabular-nums">{formatNumber(h.rowCount)} firma</span>
                    <Badge>{h.format.toUpperCase()}</Badge>
                    {h.includesDemo ? <Badge tone="purple">Örnek veri içeriyor</Badge> : null}
                  </span>
                  <span className="text-xs text-muted">
                    {formatDateTime(h.createdAt)} · {h.userName ?? "Silinmiş kullanıcı"}
                    {h.listName ? ` · Liste: ${h.listName}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
