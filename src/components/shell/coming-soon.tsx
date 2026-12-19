import { forbidden, notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { withLocative } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { getWorkspaceContext } from "@/modules/workspace/context";
import { navItem } from "@/modules/workspace/navigation";

const PURPOSE: Record<string, string> = {
  "/musteri-bul": "Sektör, il, ilçe ve anahtar kelimeyle arama kriterlerini tanımlayıp aramayı başlatacağınız sayfa.",
  "/musteriler": "Bulunan firmaları il, ilçe, adres, telefon, e-posta 1–3 ve puanlarıyla tablo hâlinde göreceğiniz sayfa.",
  "/listeler": "Seçtiğiniz firmaları kampanya veya bölge bazında listelere ayıracağınız sayfa.",
  "/kayitli-aramalar": "Sık kullandığınız arama kriterlerini kaydedip tekrar çalıştıracağınız sayfa.",
  "/arama-gecmisi": "Geçmiş aramaların durumunu, süresini ve sonuç sayılarını göreceğiniz sayfa.",
  "/veri-kaynaklari": "Google Places, firma web siteleri ve CSV içe aktarma gibi kaynakları yöneteceğiniz sayfa.",
  "/disa-aktarimlar": "Listeleri CSV (Excel uyumlu) ve XLSX olarak dışa aktaracağınız sayfa.",
};

/** Honest placeholder for sections that a later phase delivers. Shows no sample data. */
export async function ComingSoon({ href }: { href: string }) {
  const item = navItem(href);
  if (!item) notFound();
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, item.requires.resource, item.requires.action as never)) forbidden();
  return (
    <>
      <PageHeader title={item.label} />
      <Card className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-bold">Bu bölüm Faz {withLocative(item.phase)} eklenecek</h2>
        <p className="text-sm leading-relaxed text-muted">{PURPOSE[href]}</p>
        <p className="text-sm leading-relaxed text-muted">Uygulama örnek veya uydurma veri göstermez; bu sayfa gerçek verilerle birlikte açılacak.</p>
      </Card>
    </>
  );
}
