"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { DemoBadge } from "@/components/runs/run-badges";
import { Button, Input, Select, cx } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { bulkLeadAction } from "@/modules/leads/actions";
import type { Band } from "@/modules/leads/scoring";
import { COMPANY_STATUSES, STATUS_LABELS } from "@/modules/leads/status";
import { LiveName } from "./live-name";
import { CompanyStatusBadge, CompletenessMeter, OpportunityBadge, ScoreBadge } from "./badges";

export type LeadRow = {
  id: string;
  name: string;
  /** Set when the name may not be stored and is fetched live from Google. */
  placeId: string | null;
  isDemo: boolean;
  sector: string | null;
  province: string | null;
  district: string | null;
  address: string | null;
  website: string | null;
  phone: string | null;
  emails: string[];
  opportunity: number | null;
  reasons: string[];
  unverified: string[];
  score: number | null;
  band: Band | null;
  completeness: number;
  conflicts: number;
  status: string;
  lastChecked: string;
  tags: string[];
};

const initial: FormState = {};
const dash = <span className="text-subtle">—</span>;

function websiteLabel(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

export function LeadsTable({
  rows,
  total,
  query,
  canUpdate,
  lists,
}: {
  rows: LeadRow[];
  total: number;
  /** Current filter query string, for "select every matching company". */
  query: string;
  canUpdate: boolean;
  lists: { id: string; name: string }[];
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [state, action, pending] = useActionState(bulkLeadAction, initial);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const count = allMatching ? total : selected.size;

  function toggle(id: string) {
    setAllMatching(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function togglePage() {
    setAllMatching(false);
    setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)));
  }

  const hidden = (
    <>
      {allMatching ? (
        <>
          <input type="hidden" name="scope" value="all" />
          <input type="hidden" name="query" value={query} />
        </>
      ) : (
        [...selected].map((id) => <input key={id} type="hidden" name="id" value={id} />)
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      {canUpdate && count > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4" role="region" aria-label="Toplu işlemler">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <strong>{count.toLocaleString("tr-TR")} firma seçildi</strong>
            {allOnPage && !allMatching && total > rows.length ? (
              <button type="button" className="font-semibold text-brand-700 underline" onClick={() => setAllMatching(true)}>
                Filtreye uyan {total.toLocaleString("tr-TR")} firmanın tümünü seç
              </button>
            ) : null}
            <button
              type="button"
              className="font-semibold text-muted underline"
              onClick={() => {
                setSelected(new Set());
                setAllMatching(false);
              }}
            >
              Seçimi temizle
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <form action={action} className="flex items-end gap-2">
              {hidden}
              <input type="hidden" name="op" value="status" />
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
                Durum
                <Select name="value" defaultValue="" className="min-w-40">
                  <option value="" disabled>
                    Durum seçin
                  </option>
                  {COMPANY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </label>
              <Button type="submit" disabled={pending}>
                Uygula
              </Button>
            </form>
            <form action={action} className="flex items-end gap-2">
              {hidden}
              <input type="hidden" name="op" value="tag" />
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
                Etiket
                <Input name="value" placeholder="ör. Fuar 2027" maxLength={40} className="w-40" />
              </label>
              <Button type="submit" disabled={pending}>
                Etiketle
              </Button>
            </form>
            <form action={action} className="flex items-end gap-2">
              {hidden}
              <input type="hidden" name="op" value="list" />
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#344054]">
                Liste
                <Select name="value" defaultValue="" className="min-w-40" disabled={!lists.length}>
                  <option value="" disabled>
                    {lists.length ? "Liste seçin" : "Önce liste oluşturun"}
                  </option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </label>
              <Button type="submit" disabled={pending || !lists.length}>
                Listeye ekle
              </Button>
            </form>
            <form action={action}>
              {hidden}
              <input type="hidden" name="op" value="status" />
              <input type="hidden" name="value" value="excluded" />
              <Button type="submit" variant="danger" disabled={pending}>
                Hariç tut
              </Button>
            </form>
          </div>
          {pending ? <p className="text-sm text-muted">İşleniyor…</p> : null}
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-[#b42318]">
          {state.error}
        </p>
      ) : state.success ? (
        <p role="status" className="text-sm font-medium text-brand-700">
          {state.success}
        </p>
      ) : null}

      <div className="relative -mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[1840px] border-separate border-spacing-0 text-left text-sm">
          <thead className="text-xs font-semibold whitespace-nowrap text-muted uppercase">
            <tr>
              <th scope="col" className="sticky left-0 z-10 min-w-64 border-b border-line bg-white py-2.5 pr-4">
                <span className="flex items-center gap-3">
                  {canUpdate ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand-600"
                      checked={allOnPage}
                      onChange={togglePage}
                      aria-label="Bu sayfadaki tüm firmaları seç"
                    />
                  ) : null}
                  Firma
                </span>
              </th>
              <th scope="col" className="min-w-60 border-b border-line py-2.5 pr-4">Fırsat</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">İl</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">İlçe</th>
              <th scope="col" className="min-w-48 border-b border-line py-2.5 pr-4">Adres</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">Web sitesi</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">Telefon</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">E-posta 1</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">E-posta 2</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">E-posta 3</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">Uyum puanı</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">Veri durumu</th>
              <th scope="col" className="border-b border-line py-2.5 pr-4">Durum</th>
              <th scope="col" className="border-b border-line py-2.5">Son kontrol</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isSel = allMatching || selected.has(r.id);
              const cell = cx("border-b border-line py-3 pr-4 align-top", isSel && "bg-brand-50");
              return (
                <tr key={r.id}>
                  <td className={cx(cell, "sticky left-0 z-10", isSel ? "bg-brand-50" : "bg-white")}>
                    <span className="flex items-start gap-3">
                      {canUpdate ? (
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0 accent-brand-600"
                          checked={isSel}
                          onChange={() => toggle(r.id)}
                          aria-label={`${r.name} firmasını seç`}
                        />
                      ) : null}
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/musteriler/${r.id}`} className="font-semibold text-brand-700 hover:underline">
                            {r.placeId ? <LiveName placeId={r.placeId} fallback={r.name} showAddress /> : r.name}
                          </Link>
                          {r.isDemo ? <DemoBadge /> : null}
                        </span>
                        {r.sector ? <span className="text-xs text-muted">{r.sector}</span> : null}
                        {r.tags.length ? (
                          <span className="flex flex-wrap gap-1">
                            {r.tags.map((t) => (
                              <span key={t} className="rounded bg-[#f2f4f7] px-1.5 py-0.5 text-[11px] font-medium text-[#344054]">
                                {t}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </td>
                  <td className={cell}>
                    <OpportunityBadge score={r.opportunity} reasons={r.reasons} unverified={r.unverified} />
                  </td>
                  <td className={cell}>{r.province ?? dash}</td>
                  <td className={cell}>{r.district ?? dash}</td>
                  <td className={cx(cell, "text-muted")}>{r.address ?? dash}</td>
                  <td className={cx(cell, "whitespace-nowrap")}>
                    {r.website ? (
                      <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-700 hover:underline">
                        {websiteLabel(r.website)}
                      </a>
                    ) : (
                      dash
                    )}
                  </td>
                  <td className={cx(cell, "whitespace-nowrap tabular-nums")}>{r.phone ?? dash}</td>
                  {[0, 1, 2].map((i) => (
                    <td key={i} className={cell}>
                      {r.emails[i] ? <span className="whitespace-nowrap">{r.emails[i]}</span> : dash}
                    </td>
                  ))}
                  <td className={cell}>
                    <ScoreBadge score={r.score} band={r.band} />
                  </td>
                  <td className={cell}>
                    <CompletenessMeter value={r.completeness} conflicts={r.conflicts} />
                  </td>
                  <td className={cell}>
                    <CompanyStatusBadge status={r.status} />
                  </td>
                  <td className={cx(cell, "pr-0 whitespace-nowrap text-muted")}>{r.lastChecked}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
