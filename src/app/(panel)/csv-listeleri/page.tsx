import type { Metadata } from "next";
import Link from "next/link";
import { CsvImportButtons, CsvUploadForm } from "@/components/csv/csv-forms";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { CSV_FIELDS, type CsvField } from "@/modules/csv/parse";
import { listCsvImports } from "@/modules/csv/service";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "CSV Listeleri" };

export default async function CsvListsPage() {
  const ctx = await requirePermission("search", "create");
  const imports = await listCsvImports(ctx.workspace.id);
  const canDelete = can(ctx.role, "lead", "delete");
  const active = imports.filter((i) => i.status === "active").reduce((s, i) => s + i.rowCount, 0);

  return (
    <>
      <PageHeader
        title="CSV Listeleri"
        description="Elinizdeki firma listelerini yükleyin. Aramalarda “CSV içe aktarma” kaynağı bu listeleri kriterlerinize göre süzer; “Firma web siteleri” kaynağı listedeki siteleri okur."
        actions={
          active > 0 ? (
            <Link href="/musteri-bul" className={buttonClass("primary")}>
              Listelerde ara
            </Link>
          ) : null
        }
      />
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="flex min-w-0 flex-col gap-4">
          <h2 className="font-display text-lg font-bold">Yeni liste yükle</h2>
          <CsvUploadForm />
          <p className="text-xs text-muted">
            Yüklediğiniz verinin işlenmesi için hukuki dayanağın size ait olduğunu unutmayın. Kişisel görünen e-posta adresleri (ör. ad.soyad@) alınmaz;
            engelleme listesindeki firmalar aramada saklanmaz.
          </p>
        </Card>
        <Card className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Yüklenen listeler</h2>
            <span className="text-sm text-muted tabular-nums">Aramada kullanılan: {formatNumber(active)} firma</span>
          </div>
          {imports.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">Henüz liste yüklenmedi.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {imports.map((i) => (
                <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold break-all">
                      {i.fileName}
                      {i.status === "active" ? <Badge tone="brand">Etkin</Badge> : <Badge>Arşivde</Badge>}
                    </span>
                    <span className="text-xs text-muted">
                      {formatNumber(i.rowCount)} firma{i.skippedCount ? `, ${formatNumber(i.skippedCount)} satır atlandı` : ""} · {formatDate(i.createdAt)} ·{" "}
                      {i.creator ?? "—"}
                    </span>
                    <span className="text-xs text-muted">
                      Alanlar:{" "}
                      {(Object.keys(CSV_FIELDS) as CsvField[])
                        .filter((f) => Object.values(i.mapping).includes(f))
                        .map((f) => CSV_FIELDS[f])
                        .join(", ")}
                    </span>
                  </div>
                  <CsvImportButtons id={i.id} status={i.status} canDelete={canDelete} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
