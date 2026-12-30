import type { Metadata } from "next";
import Link from "next/link";
import { LeadsTable, type LeadRow } from "@/components/leads/leads-table";
import { Alert, Card, Input, PageHeader, Select, buttonClass } from "@/components/ui";
import { PROVINCES, provinceByCode } from "@/data/locations";
import { SECTORS, sectorByKey } from "@/data/sectors";
import { formatDateTime, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { PAGE_SIZE, SORTS, activeFilterCount, leadsHref, parseLeadFilters } from "@/modules/leads/filters";
import { getScoringRules } from "@/modules/leads/import";
import { getLeadList, getTag, listCompanies, listLeadLists, listTags, placeIdsFor, tagsForCompanies } from "@/modules/leads/queries";
import { BAND_LABELS, bandFor } from "@/modules/leads/scoring";
import { COMPANY_STATUSES, STATUS_LABELS, completeness } from "@/modules/leads/status";
import { SIGNALS, SIGNAL_KEYS, opportunityReasons, unverifiedSignals } from "@/modules/search/signals";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Potansiyel Müşteriler" };

export default async function LeadsPage(props: PageProps<"/musteriler">) {
  const ctx = await requirePermission("lead", "read");
  const ws = ctx.workspace.id;
  const sp = await props.searchParams;
  const f = parseLeadFilters(sp);
  const rules = await getScoringRules(ws);
  const [{ rows, total }, lists, tagList, activeList, activeTag] = await Promise.all([
    listCompanies(ws, f, rules),
    listLeadLists(ws),
    listTags(ws),
    f.liste ? getLeadList(ws, f.liste) : null,
    f.etiket ? getTag(ws, f.etiket) : null,
  ]);
  const [tagMap, placeIds] = await Promise.all([tagsForCompanies(rows.map((r) => r.id)), placeIdsFor(rows)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = activeFilterCount(f) > 0;

  const data: LeadRow[] = rows.map((c) => ({
    id: c.id,
    name: c.name,
    placeId: placeIds.get(c.id) ?? null,
    isDemo: c.isDemo,
    sector: c.sectors.map((s) => sectorByKey(s)?.label).find(Boolean) ?? c.categories[0] ?? null,
    province: c.cityCode ? (provinceByCode(c.cityCode)?.name ?? null) : null,
    district: c.district,
    address: c.address,
    website: c.website,
    phone: c.phones[0] ?? null,
    emails: c.emails.slice(0, 3),
    opportunity: c.opportunityScore,
    reasons: opportunityReasons(c.opportunity),
    unverified: unverifiedSignals(c.opportunity),
    score: c.score,
    band: bandFor(c.score, rules.bands),
    completeness: completeness(c),
    conflicts: c.conflicts.length,
    status: c.status,
    lastChecked: formatDateTime(c.lastCheckedAt),
    tags: tagMap.get(c.id) ?? [],
  }));
  const query = leadsHref({ ...f, sayfa: 1 }).split("?")[1] ?? "";

  return (
    <>
      <PageHeader
        title={activeList ? `Liste: ${activeList.name}` : "Potansiyel Müşteriler"}
        description={
          activeList?.description ??
          "Aramalarınızın bulduğu firmalar. Her bilgi kaynağıyla saklanır; boş alanlar kaynakta bulunamamış demektir."
        }
        actions={
          <>
            {can(ctx.role, "lead", "export") && total > 0 ? (
              <Link href={query ? `/disa-aktarimlar?${query}` : "/disa-aktarimlar"} className={buttonClass("secondary")}>
                Dışa aktar
              </Link>
            ) : null}
            {can(ctx.role, "search", "create") ? (
              <Link href="/musteri-bul" className={buttonClass("primary")}>
                Yeni arama
              </Link>
            ) : null}
          </>
        }
      />

      {sp.silindi ? <Alert tone="success">Firma silindi ve iletişim bilgileri engelleme listesine eklendi.</Alert> : null}
      <Card className="min-w-0">
        <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8" role="search" aria-label="Firmaları filtrele">
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054] sm:col-span-2">
            Ara
            <Input name="q" type="search" defaultValue={f.q} placeholder="Firma adı, adres, alan adı, e-posta…" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            İl
            <Select name="il" defaultValue={f.il ?? ""}>
              <option value="">Tümü</option>
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Sektör
            <Select name="sektor" defaultValue={f.sektor ?? ""}>
              <option value="">Tümü</option>
              {SECTORS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Durum
            <Select name="durum" defaultValue={f.durum ?? ""}>
              <option value="">Tümü</option>
              {COMPANY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Uyum puanı
            <Select name="bant" defaultValue={f.bant ?? ""}>
              <option value="">Tümü</option>
              {(["strong", "good", "possible", "weak"] as const).map((b) => (
                <option key={b} value={b}>
                  {BAND_LABELS[b]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Fırsat
            <Select name="sinyal" defaultValue={f.sinyal ?? ""}>
              <option value="">Tümü</option>
              {SIGNAL_KEYS.map((k) => (
                <option key={k} value={k}>
                  {SIGNALS[k].label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Veri
            <Select name="veri" defaultValue={f.veri ?? ""}>
              <option value="">Tümü</option>
              <option value="gercek">Yalnızca gerçek</option>
              <option value="demo">Yalnızca DEMO</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Etiket
            <Select name="etiket" defaultValue={f.etiket ?? ""}>
              <option value="">Tümü</option>
              {tagList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.companies})
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Liste
            <Select name="liste" defaultValue={f.liste ?? ""}>
              <option value="">Tümü</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.companies})
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
            Sırala
            <Select name="sirala" defaultValue={f.sirala}>
              {Object.entries(SORTS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
            <button type="submit" className={buttonClass("primary", "flex-1")}>
              Uygula
            </button>
            {filtered ? (
              <Link href="/musteriler" className={buttonClass("ghost")}>
                Temizle
              </Link>
            ) : null}
          </div>
        </form>
        {activeTag ? <p className="mt-3 text-sm text-muted">Etiket: {activeTag.name}</p> : null}
      </Card>

      {total === 0 ? (
        <Card className="flex flex-col gap-2">
          {filtered ? (
            <>
              <h2 className="font-display text-lg font-bold">Bu filtrelere uyan firma yok</h2>
              <p className="text-sm text-muted">Filtreleri gevşetin ya da temizleyin.</p>
            </>
          ) : (
            <>
              <h2 className="font-display text-lg font-bold">Henüz potansiyel müşteri yok</h2>
              <p className="text-sm text-muted">
                Bir arama çalıştırdığınızda kriterlere uyan firmalar burada listelenir. Uygulama hiçbir zaman uydurma veri göstermez.
              </p>
            </>
          )}
        </Card>
      ) : (
        <Card className="min-w-0">
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {formatNumber(total)} firma
            {pages > 1 ? ` · sayfa ${formatNumber(f.sayfa)} / ${formatNumber(pages)}` : ""}
            {f.durum ? "" : " · hariç tutulanlar gizli (görmek için Durum: Hariç tutuldu)"}
          </p>
          <LeadsTable key={`${query}|${f.sayfa}`} rows={data} total={total} query={query} canUpdate={can(ctx.role, "lead", "update")} lists={lists.map((l) => ({ id: l.id, name: l.name }))} />
          {pages > 1 ? (
            <nav aria-label="Sayfalar" className="mt-4 flex items-center justify-between gap-3">
              {f.sayfa > 1 ? (
                <Link href={leadsHref({ ...f, sayfa: f.sayfa - 1 })} className={buttonClass("secondary")}>
                  ← Önceki
                </Link>
              ) : (
                <span />
              )}
              <span className="text-sm text-muted">
                {formatNumber((f.sayfa - 1) * PAGE_SIZE + 1)}–{formatNumber(Math.min(f.sayfa * PAGE_SIZE, total))} / {formatNumber(total)}
              </span>
              {f.sayfa < pages ? (
                <Link href={leadsHref({ ...f, sayfa: f.sayfa + 1 })} className={buttonClass("secondary")}>
                  Sonraki →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </Card>
      )}
    </>
  );
}
