import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh, CancelRunButton, StartRunButton } from "@/components/runs/run-controls";
import { DemoBadge, RunStatusBadge } from "@/components/runs/run-badges";
import { LiveName } from "@/components/leads/live-name";
import { SITELESS_NAME } from "@/modules/leads/status";
import { Alert, Card, PageHeader, cx } from "@/components/ui";
import { locationLabel } from "@/data/locations";
import { formatDateTime, formatNumber } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { getAdapter } from "@/modules/providers/registry";
import { getRun, listRunEvents, listRunRecords } from "@/modules/runs/repo";
import { REJECT_REASON_LABELS, elapsedSeconds, formatDuration, isActive, waitingTooLong } from "@/modules/runs/status";
import type { CandidateCompany, MatchResult } from "@/modules/search/match";
import { chosenSignals, parseCriteria } from "@/modules/search/criteria";
import { SIGNALS, opportunityReasons, unverifiedSignals, type SignalResult } from "@/modules/search/signals";
import { summarizeCriteria } from "@/modules/search/summary";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Arama ayrıntısı" };

const GROUP_LABELS: Record<string, string> = {
  industry: "sektör",
  keywordsAny: "anahtar kelime",
  keywordsAll: "zorunlu kelimeler",
  nameContains: "firma adı",
  website: "web sitesi",
  employees: "çalışan sayısı",
  legalType: "şirket türü",
  audience: "B2B/B2C",
  contacts: "iletişim bilgisi",
};

function Stat({ label, value, tone }: { label: string; value: string; tone?: "muted" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-line px-4 py-3">
      <span className="text-xs text-muted">{label}</span>
      <span className={cx("font-display text-2xl font-bold tabular-nums", tone === "muted" && "text-muted")}>{value}</span>
    </div>
  );
}

export default async function RunDetailPage({ params, searchParams }: PageProps<"/arama-gecmisi/[id]">) {
  const ctx = await requirePermission("search", "read");
  const { id } = await params;
  const sp = await searchParams;
  const run = await getRun(ctx.workspace.id, id);
  if (!run) notFound();
  const filter = sp.durum === "elenen" ? "rejected" : sp.durum === "tumu" ? null : "accepted";
  const [events, records] = await Promise.all([listRunEvents(run.id), listRunRecords(ctx.workspace.id, run.id, filter)]);
  const active = isActive(run.status);
  const elapsed = elapsedSeconds(run);
  const canRun = can(ctx.role, "search", "run");
  const parsed = parseCriteria(run.criteria); // older runs lack newer criteria fields
  const summary = parsed.ok ? summarizeCriteria(parsed.criteria) : [];

  return (
    <>
      <AutoRefresh active={active} />
      <PageHeader
        title={run.profileName}
        description={`${run.startedByName ?? "Silinmiş kullanıcı"} tarafından ${formatDateTime(run.createdAt)} tarihinde başlatıldı.`}
        actions={
          <>
            {active && canRun ? <CancelRunButton runId={run.id} /> : null}
            {!active && canRun && run.profileId ? <StartRunButton profileId={run.profileId} label="Yeniden çalıştır" /> : null}
          </>
        }
      />

      {run.isDemo ? (
        <Alert tone="warning">
          <strong>DEMO arama.</strong> Bu aramanın sonuçları DEMO kaynaktan gelen örnek verilerdir. Hiçbiri gerçek bir firmaya ait değildir; satış veya iletişim için
          kullanmayın.
        </Alert>
      ) : null}
      {waitingTooLong(run) ? (
        <Alert tone="warning">
          Arama hâlâ sırada. Arka plan işçisi çalışmıyor olabilir. Docker kullanıyorsanız <code>docker compose ps</code> ile <code>worker</code> servisinin çalıştığını
          kontrol edin; geliştirme ortamında <code>pnpm worker</code> komutunu çalıştırın.
        </Alert>
      ) : null}

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <RunStatusBadge status={run.status} />
          {run.status === "running" ? <span className="text-sm text-muted">Kaynaklar taranıyor ve sonuçlar işleniyor…</span> : null}
          {run.status === "queued" ? <span className="text-sm text-muted">İşçinin aramayı alması bekleniyor…</span> : null}
          {elapsed !== null ? <span className="text-sm text-muted">Süre: {formatDuration(elapsed)}</span> : null}
          {run.cancelRequested && active ? <span className="text-sm font-medium text-[#b42318]">Durdurma isteği gönderildi</span> : null}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Bulunan kayıt" value={formatNumber(run.discovered)} />
          <Stat label="Kriterlere uygun" value={formatNumber(run.accepted)} />
          <Stat label="Elenen" value={formatNumber(run.rejected)} tone="muted" />
          <Stat label="Kaynakta tekrar eden" value={formatNumber(run.duplicates)} tone="muted" />
          <Stat label="Uyarı / hata" value={`${run.warnings} / ${run.errors}`} tone="muted" />
        </div>
        {!active && run.status !== "failed" ? (
          <p className="text-sm">
            Potansiyel müşterilere aktarım: <strong>{formatNumber(run.newCompanies)}</strong> yeni firma, <strong>{formatNumber(run.updatedCompanies)}</strong> güncellenen firma
            {run.excludedCompanies ? <>, {formatNumber(run.excludedCompanies)} hariç tutulmuş firma (değiştirilmedi)</> : null}.{" "}
            <Link href={parsed.ok && chosenSignals(parsed.criteria).length ? "/musteriler" : "/musteriler?sirala=yeni"} className="font-semibold text-brand-700 hover:underline">
              Potansiyel Müşteriler’e git
            </Link>
          </p>
        ) : null}
        <p className="text-xs text-muted">
          Yüzde göstergesi yok: kaynaklar toplam sonuç sayısını önceden bildirmediği için gerçek bir ilerleme oranı hesaplanamıyor.
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
          <span>
            Kaynaklar:{" "}
            {run.sources.map((k) => getAdapter(k)?.displayName ?? k).join(", ")}
          </span>
          {Object.entries(run.usage).map(([k, u]) => (
            <span key={k}>
              {getAdapter(k)?.displayName ?? k}: {u.requests} istek{u.estimatedCostUsd ? `, tahmini ${u.estimatedCostUsd.toFixed(2)} USD` : ""}
            </span>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Kayıtlar</h2>
            <nav aria-label="Kayıt filtresi" className="flex gap-1 text-sm">
              {[
                { key: undefined, label: "Uygun", on: filter === "accepted" },
                { key: "elenen", label: "Elenen", on: filter === "rejected" },
                { key: "tumu", label: "Tümü", on: filter === null },
              ].map((t) => (
                <Link
                  key={t.label}
                  href={t.key ? `/arama-gecmisi/${run.id}?durum=${t.key}` : `/arama-gecmisi/${run.id}`}
                  aria-current={t.on ? "page" : undefined}
                  className={cx("rounded-lg px-3 py-1.5 font-medium", t.on ? "bg-brand-100 text-brand-800" : "text-[#344054] hover:bg-gray-100")}
                >
                  {t.label}
                </Link>
              ))}
            </nav>
          </div>
          {records.length === 0 ? (
            <p className="text-sm text-muted">{active ? "Henüz kayıt yok; arama sürüyor." : "Bu filtrede kayıt yok."}</p>
          ) : (
            <div className="relative -mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs font-semibold text-muted uppercase">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3">Firma</th>
                    <th scope="col" className="py-2 pr-3">İl / İlçe</th>
                    <th scope="col" className="py-2 pr-3">Telefon</th>
                    <th scope="col" className="py-2 pr-3">E-posta</th>
                    <th scope="col" className="py-2 pr-3">Sonuç</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const c = (r.data as { company: CandidateCompany }).company;
                    const m = r.match as unknown as MatchResult;
                    const signals = (r.match as { opportunity?: SignalResult[] }).opportunity ?? [];
                    const failed = signals.filter((s) => s.mode === "required" && s.result === "fail").map((s) => SIGNALS[s.key].label);
                    const reasons = opportunityReasons(signals);
                    const unverified = unverifiedSignals(signals);
                    const unknown = Object.entries(m.groups ?? {}).filter(([, v]) => v === "unknown").map(([g]) => GROUP_LABELS[g] ?? g);
                    return (
                      <tr key={r.id} className="border-b border-line align-top last:border-0">
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                            {c.name?.startsWith(SITELESS_NAME) && r.providerKey === "google_places" ? (
                              <LiveName placeId={r.providerRecordId} fallback={c.name} />
                            ) : c.name ? (
                              c.name
                            ) : r.sourceUrl ? (
                              <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-700 underline">
                                Google Maps kaydı
                              </a>
                            ) : (
                              <span className="text-muted">Adı saklanmayan kayıt</span>
                            )}{" "}
                            {r.isDemo ? <DemoBadge /> : null}
                          </div>
                          <div className="text-xs text-muted">
                            {getAdapter(r.providerKey)?.displayName ?? r.providerKey} · {formatDateTime(r.collectedAt)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{c.location ? locationLabel(c.location) : <span className="text-muted">bilinmiyor</span>}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{c.phones?.[0] ?? <span className="text-muted">—</span>}</td>
                        <td className="py-2.5 pr-3">{c.emails?.[0] ?? <span className="text-muted">—</span>}</td>
                        <td className="py-2.5 pr-3">
                          {r.status === "accepted" ? (
                            <span className="font-medium text-brand-700">Uygun</span>
                          ) : (
                            <span className="font-medium text-[#b42318]">Elendi: {REJECT_REASON_LABELS[r.rejectReason ?? "criteria"] ?? r.rejectReason}</span>
                          )}
                          {r.rejectReason === "opportunity" && failed.length ? <div className="text-xs text-muted">Karşılanmayan: {failed.join(", ")}</div> : null}
                          {r.status === "accepted" && reasons.length ? <div className="text-xs text-muted">Fırsat: {reasons.join(", ")}</div> : null}
                          {r.status === "accepted" && unverified.length ? <div className="text-xs text-muted">Doğrulanamadı: {unverified.join(", ")}</div> : null}
                          {unknown.length ? <div className="text-xs text-muted">Bilinmeyen: {unknown.join(", ")}</div> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted">
            İlk 200 kayıt gösteriliyor. Uygun kayıtlar arama bitince tekilleştirilip Potansiyel Müşteriler tablosuna aktarılır.
          </p>
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Arama kriterleri (başlatıldığı anki hâli)</h2>
            {summary.map((s) => (
              <p key={s} className="text-sm leading-relaxed text-[#344054]">
                {s}
              </p>
            ))}
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Olay kaydı</h2>
            {events.length === 0 ? (
              <p className="text-sm text-muted">Henüz olay yok.</p>
            ) : (
              <ol className="flex flex-col gap-2" aria-live="polite">
                {events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <time className="mr-2 text-xs text-muted tabular-nums" dateTime={e.createdAt.toISOString()}>
                      {formatDateTime(e.createdAt).split(" ").at(-1)}
                    </time>
                    <span className={cx(e.level === "error" && "text-[#b42318]", e.level === "warning" && "text-[#b54708]")}>
                      {e.level === "error" ? "Hata: " : e.level === "warning" ? "Uyarı: " : ""}
                      {e.message}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
