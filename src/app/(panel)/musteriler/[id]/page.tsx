import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CompanyStatusBadge, OpportunityBadge, ScoreBadge } from "@/components/leads/badges";
import {
  DeleteNoteButton,
  ListForm,
  NoteForm,
  RemoveFromListButton,
  RemoveTagButton,
  StatusForm,
  TagForm,
} from "@/components/leads/company-forms";
import { LiveName } from "@/components/leads/live-name";
import { EraseCompanyForm } from "@/components/compliance/forms";
import { DemoBadge } from "@/components/runs/run-badges";
import { Alert, Card, PageHeader, buttonClass } from "@/components/ui";
import { provinceByCode } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { formatDateTime } from "@/lib/tr/format";
import { can } from "@/modules/auth/permissions";
import { getScoringRules } from "@/modules/leads/import";
import {
  getCompany,
  listCompanyLists,
  listCompanyTags,
  listEvidence,
  listLeadLists,
  listNotes,
  listStatusHistory,
  listTags,
  possibleDuplicates,
  type Evidence,
} from "@/modules/leads/queries";
import { bandFor } from "@/modules/leads/scoring";
import { CONFLICT_LABELS, MATCH_RULE_LABELS, SITELESS_NAME, STATUS_LABELS, isCompanyStatus } from "@/modules/leads/status";
import { getAdapter } from "@/modules/providers/registry";
import { FIELD_LABELS, type FieldProvenance } from "@/modules/providers/types";
import { LEGAL_TYPE_LABELS } from "@/modules/search/summary";
import { SIGNALS, opportunityReasons } from "@/modules/search/signals";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Firma detayı" };

const CONFIDENCE_LABELS = { high: "Yüksek güven", medium: "Orta güven", low: "Düşük güven" } as const;
const AUDIENCE_LABELS: Record<string, string> = { b2b: "Kurumsal (B2B)", b2c: "Bireysel (B2C)", both: "Her ikisi" };

function statusName(s: string | null) {
  return s && isCompanyStatus(s) ? STATUS_LABELS[s] : "—";
}

/** The newest source that supplied a field, for the "Kaynak" hint next to each value. */
function provenanceFor(evidence: Evidence[], field: string): { ev: Evidence; p: FieldProvenance } | null {
  for (const ev of evidence) {
    const p = ev.fields[field];
    if (p) return { ev, p };
  }
  return null;
}

function SourceHint({ evidence, field }: { evidence: Evidence[]; field: string }) {
  const found = provenanceFor(evidence, field);
  if (!found) return null;
  // Google requires the "Google Maps" attribution wherever its content is shown without a map.
  const fromMaps = found.p.sourceUrl?.startsWith("https://www.google.com/maps") ?? false;
  const name = fromMaps
    ? "Google Maps"
    : found.ev.providerKey === "google_places"
      ? "Firmanın web sitesi"
      : (getAdapter(found.ev.providerKey)?.displayName ?? found.ev.providerKey);
  return (
    <span className="text-xs text-subtle">
      Kaynak: {found.p.sourceUrl ? (
        <a href={found.p.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
          {name}
        </a>
      ) : (
        name
      )}{" "}
      · {CONFIDENCE_LABELS[found.p.confidence]}
      {found.p.verified ? " · doğrulandı" : ""}
    </span>
  );
}

function Row({ label, children, evidence, field }: { label: string; children: ReactNode; evidence: Evidence[]; field: string }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-line py-3 last:border-0 sm:grid-cols-[160px_1fr]">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-col gap-0.5 text-sm">
        {children ?? <span className="text-subtle">Kaynakta bulunamadı</span>}
        <SourceHint evidence={evidence} field={field} />
      </dd>
    </div>
  );
}

export default async function CompanyPage(props: PageProps<"/musteriler/[id]">) {
  const ctx = await requirePermission("lead", "read");
  const { id } = await props.params;
  const company = await getCompany(ctx.workspace.id, id);
  if (!company) notFound();

  const [rules, evidence, notes, history, companyTags, allTags, companyLists, allLists, duplicates] = await Promise.all([
    getScoringRules(ctx.workspace.id),
    listEvidence(company.id),
    listNotes(company.id),
    listStatusHistory(company.id),
    listCompanyTags(company.id),
    listTags(ctx.workspace.id),
    listCompanyLists(company.id),
    listLeadLists(ctx.workspace.id),
    possibleDuplicates(company),
  ]);
  const canUpdate = can(ctx.role, "lead", "update");
  const canDeleteAny = can(ctx.role, "lead", "delete");
  const province = company.cityCode ? provinceByCode(company.cityCode)?.name : null;
  const sectors = company.sectors.map((s) => sectorByKey(s)?.label ?? s);
  const band = bandFor(company.score, rules.bands);
  const outdated = company.scoreVersion !== null && company.scoreVersion !== rules.version;
  const runs = [...new Map(evidence.map((e) => [e.runId, e])).values()];
  const placeId = company.name.startsWith(SITELESS_NAME) ? (evidence.find((e) => e.providerKey === "google_places")?.providerRecordId ?? null) : null;
  const mapsLink = evidence.find((e) => e.providerKey === "google_places" && e.sourceUrl)?.sourceUrl ?? null;

  return (
    <>
      <div>
        <Link href="/musteriler" className="text-sm font-semibold text-brand-700 hover:underline">
          ← Potansiyel Müşteriler
        </Link>
      </div>
      <PageHeader
        title={placeId ? <LiveName placeId={placeId} fallback={company.name} showAddress /> : company.name}
        description={[sectors[0] ?? company.categories[0], province && company.district ? `${province} / ${company.district}` : province].filter(Boolean).join(" · ") || undefined}
        actions={
          <span className="flex items-center gap-2">
            {mapsLink ? (
              <a href={mapsLink} target="_blank" rel="noopener noreferrer nofollow" className={buttonClass("secondary")}>
                Google Maps&apos;te aç
              </a>
            ) : null}
            {company.isDemo ? <DemoBadge /> : null}
            <CompanyStatusBadge status={company.status} />
          </span>
        }
      />
      {company.isDemo ? (
        <Alert tone="warning">
          Bu kayıt <strong>DEMO kaynaktan</strong> gelen örnek veridir; gerçek bir firmaya ait değildir. Adlar “Örnek …”, alan adları .example ve telefonlar +90 000 ile başlar.
        </Alert>
      ) : null}
      {placeId ? (
        <Alert tone="info">
          Bu işletmenin adı ve adresi Google’dan canlı gösterilir, kaydedilmez. Telefonu için “Google Maps&apos;te aç” bağlantısını kullanın.
        </Alert>
      ) : null}
      {company.conflicts.length ? (
        <Alert tone="warning">
          Kaynaklar şu alanlarda farklı bilgi veriyor: <strong>{company.conflicts.map((c) => CONFLICT_LABELS[c] ?? c).join(", ")}</strong>. İlk bulunan değer gösteriliyor;
          diğer değerleri aşağıdaki “Kaynak kayıtları” bölümünde görebilirsiniz.
        </Alert>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <h2 className="mb-1 font-display text-lg font-bold">Firma bilgileri</h2>
            <dl>
              <Row label="Firma adı" evidence={evidence} field="name">
                {placeId ? "Kaydedilmiyor; sayfanın başında Google’dan canlı gösterilir" : company.name}
              </Row>
              <Row label="Sektör / kategori" evidence={evidence} field="categories">
                {sectors.length || company.categories.length ? [...sectors, ...company.categories].join(", ") : null}
              </Row>
              <Row label="Tanıtım" evidence={evidence} field="description">
                {company.description}
              </Row>
              <Row label="İl / ilçe" evidence={evidence} field="location">
                {province ? [province, company.district].filter(Boolean).join(" / ") : null}
              </Row>
              <Row label="Adres" evidence={evidence} field="address">
                {company.address}
              </Row>
              <Row label="Web sitesi" evidence={evidence} field="website">
                {company.website ? (
                  <a href={company.website} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-700 hover:underline">
                    {company.website}
                  </a>
                ) : null}
              </Row>
              <Row label="Telefon" evidence={evidence} field="phones">
                {company.phones.length ? (
                  <ul>
                    {company.phones.map((p) => (
                      <li key={p} className="tabular-nums">
                        {p}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Row>
              <Row label="E-posta" evidence={evidence} field="emails">
                {company.emails.length ? (
                  <ol className="flex flex-col">
                    {company.emails.map((e, i) => (
                      <li key={e} className="break-all">
                        <span className="text-xs text-subtle">E-posta {i + 1}: </span>
                        {e}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </Row>
              <Row label="Çalışan sayısı" evidence={evidence} field="employees">
                {company.employees !== null ? company.employees.toLocaleString("tr-TR") : null}
              </Row>
              <Row label="Şirket türü" evidence={evidence} field="legalType">
                {company.legalType ? (LEGAL_TYPE_LABELS[company.legalType as keyof typeof LEGAL_TYPE_LABELS] ?? company.legalType) : null}
              </Row>
              <Row label="Hedef kitle" evidence={evidence} field="audience">
                {company.audience ? (AUDIENCE_LABELS[company.audience] ?? company.audience) : null}
              </Row>
            </dl>
            <p className="mt-3 text-xs text-subtle">
              İlk bulunma: {formatDateTime(company.firstSeenAt)} · Son kontrol: {formatDateTime(company.lastCheckedAt)}
            </p>
          </Card>

          {company.opportunity?.length ? (
            <Card className="flex flex-col gap-3">
              <h2 className="font-display text-lg font-bold">Fırsat puanı</h2>
              <OpportunityBadge score={company.opportunityScore} reasons={opportunityReasons(company.opportunity)} unverified={[]} />
              <ul className="flex flex-col divide-y divide-line text-sm">
                {company.opportunity.map((s) => (
                  <li key={s.key} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 py-2.5 sm:grid-cols-[1.25rem_220px_minmax(0,1fr)]">
                    <span aria-hidden="true" className={s.result === "match" ? "font-bold text-brand-700" : "text-subtle"}>
                      {s.result === "match" ? "✓" : s.result === "fail" ? "✕" : "?"}
                    </span>
                    <span className="font-medium">
                      {SIGNALS[s.key]?.label ?? s.key}
                      {s.mode === "required" ? <span className="text-xs font-normal text-muted"> (zorunlu)</span> : null}
                      <span className="sr-only">: {s.result === "match" ? "karşılıyor" : s.result === "fail" ? "karşılamıyor" : "doğrulanamadı"}</span>
                    </span>
                    <span className="col-start-2 text-muted sm:col-start-3">{s.note}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-relaxed text-subtle">
                Site bilgileri firmanın herkese açık en fazla 3 sayfasından otomatik ölçülür. İlk e-postada kullanmadan önce siteye bir göz atın. Doğrulanamayan kriter puan
                kazandırmaz.
              </p>
            </Card>
          ) : null}

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold">Uyum puanı açıklaması</h2>
              <ScoreBadge score={company.score} band={band} />
            </div>
            {company.scoreDetails?.length ? (
              <>
                <div className="relative -mx-5 overflow-x-auto px-5">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="text-xs font-semibold text-muted uppercase">
                      <tr className="border-b border-line">
                        <th scope="col" className="py-2 pr-4">Ölçüt</th>
                        <th scope="col" className="py-2 pr-4">Açıklama</th>
                        <th scope="col" className="py-2 pr-4 text-right">Puan</th>
                        <th scope="col" className="py-2 text-right">En fazla</th>
                      </tr>
                    </thead>
                    <tbody>
                      {company.scoreDetails.map((d) => (
                        <tr key={d.dimension} className="border-b border-line last:border-0">
                          <td className="py-2.5 pr-4 font-medium">{d.label}</td>
                          <td className="py-2.5 pr-4 text-muted">{d.note}</td>
                          <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">{d.points.toLocaleString("tr-TR")}</td>
                          <td className="py-2.5 text-right tabular-nums text-muted">{d.weight.toLocaleString("tr-TR")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-subtle">
                  Puan, firmanın arama kriterlerinize ne kadar uyduğunu gösterir; satın alma niyeti veya kredi değerliliği değildir. Eksik bilgi puan kazandırmaz.
                  Kurallar sürüm {company.scoreVersion ?? "—"}
                  {outdated ? ` (güncel sürüm ${rules.version}; bir sonraki aramada ya da ayarlar kaydedildiğinde yenilenir)` : ""}.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">Bu firma henüz puanlanmadı.</p>
            )}
          </Card>

          <Card>
            <h2 className="mb-1 font-display text-lg font-bold">Kaynak kayıtları</h2>
            <p className="mb-3 text-sm text-muted">Bu firmanın bilgileri aşağıdaki kayıtlardan birleştirildi. Her kayıt toplandığı haliyle saklanır.</p>
            {evidence.length === 0 ? (
              <p className="text-sm text-muted">Bağlı kaynak kaydı yok.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {evidence.map((ev) => {
                  const name = getAdapter(ev.providerKey)?.displayName ?? ev.providerKey;
                  const fieldKeys = Object.keys(ev.fields);
                  return (
                    <li key={ev.sourceRecordId} className="rounded-lg border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <strong>{name}</strong>
                        {ev.isDemo ? <DemoBadge /> : null}
                        <span className="text-muted">· {formatDateTime(ev.collectedAt)}</span>
                        <span className="text-muted">· {MATCH_RULE_LABELS[ev.matchRule] ?? ev.matchRule}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Arama:{" "}
                        <Link href={`/arama-gecmisi/${ev.runId}`} className="text-brand-700 hover:underline">
                          {ev.profileName}
                        </Link>
                        {ev.sourceUrl ? (
                          <>
                            {" · "}
                            <a href={ev.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline">
                              Kaynağı aç
                            </a>
                          </>
                        ) : null}
                      </p>
                      {fieldKeys.length ? (
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-[#344054]">Alanlar ve güven düzeyi ({fieldKeys.length})</summary>
                          <ul className="mt-2 flex flex-col gap-1">
                            {fieldKeys.map((k) => {
                              const p = ev.fields[k]!;
                              const raw = ev.values[k];
                              const value = Array.isArray(raw)
                                ? raw.join(", ")
                                : raw && typeof raw === "object"
                                  ? [provinceByCode(String((raw as { cityCode?: string }).cityCode ?? ""))?.name, (raw as { district?: string }).district].filter(Boolean).join(" / ")
                                  : raw === undefined || raw === null
                                    ? "—"
                                    : String(raw);
                              return (
                                <li key={k} className="flex flex-wrap gap-x-2">
                                  <span className="font-semibold">{FIELD_LABELS[k as keyof typeof FIELD_LABELS] ?? k}:</span>
                                  <span className="break-all">{value}</span>
                                  <span className="text-subtle">
                                    ({CONFIDENCE_LABELS[p.confidence]}
                                    {p.verified ? ", doğrulandı" : ""})
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-4">
            {canUpdate ? <StatusForm id={company.id} status={company.status} /> : null}
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-[#344054]">Durum geçmişi</h2>
              {history.length ? (
                <ol className="flex flex-col gap-1.5 text-sm">
                  {history.map((h) => (
                    <li key={h.id}>
                      <span className="font-medium">{statusName(h.from)} → {statusName(h.to)}</span>
                      <span className="block text-xs text-muted">
                        {h.author ?? "Silinmiş kullanıcı"} · {formatDateTime(h.createdAt)}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Durum henüz değiştirilmedi.</p>
              )}
            </div>
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base font-bold">Etiketler</h2>
            {companyTags.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {companyTags.map((t) => (
                  <li key={t.id} className="inline-flex items-center rounded-full bg-[#f2f4f7] py-0.5 pr-1 pl-2.5 text-xs font-semibold text-[#344054]">
                    <Link href={`/musteriler?etiket=${t.id}`} className="hover:underline">
                      {t.name}
                    </Link>
                    {canUpdate ? <RemoveTagButton id={company.id} tagId={t.id} name={t.name} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Etiket yok.</p>
            )}
            {canUpdate ? <TagForm id={company.id} suggestions={allTags.filter((t) => !companyTags.some((c) => c.id === t.id)).map((t) => t.name)} /> : null}
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base font-bold">Listeler</h2>
            {companyLists.length ? (
              <ul className="flex flex-col gap-1.5 text-sm">
                {companyLists.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2">
                    <Link href={`/musteriler?liste=${l.id}`} className="font-medium text-brand-700 hover:underline">
                      {l.name}
                    </Link>
                    {canUpdate ? <RemoveFromListButton id={company.id} listId={l.id} name={l.name} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Bu firma henüz bir listede değil.</p>
            )}
            {canUpdate ? <ListForm id={company.id} lists={allLists.filter((l) => !companyLists.some((c) => c.id === l.id)).map((l) => ({ id: l.id, name: l.name }))} /> : null}
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base font-bold">Notlar</h2>
            {canUpdate ? <NoteForm id={company.id} /> : null}
            {notes.length ? (
              <ol className="flex flex-col gap-3">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg bg-canvas p-3">
                    <p className="text-sm whitespace-pre-wrap">{n.body}</p>
                    <div className="mt-1.5 flex items-start justify-between gap-2">
                      <span className="text-xs text-muted">
                        {n.author ?? "Silinmiş kullanıcı"} · {formatDateTime(n.createdAt)}
                      </span>
                      {canUpdate && (canDeleteAny || n.userId === ctx.user.id) ? <DeleteNoteButton id={company.id} noteId={n.id} /> : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">Henüz not yok.</p>
            )}
          </Card>

          <Card className="flex flex-col gap-2">
            <h2 className="font-display text-base font-bold">Bulan aramalar</h2>
            {runs.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {runs.map((r) => (
                  <li key={r.runId}>
                    <Link href={`/arama-gecmisi/${r.runId}`} className="text-brand-700 hover:underline">
                      {r.profileName}
                    </Link>
                    <span className="text-xs text-muted"> · {formatDateTime(r.collectedAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">—</p>
            )}
          </Card>

          {duplicates.length ? (
            <Card className="flex flex-col gap-2">
              <h2 className="font-display text-base font-bold">Olası tekrar kayıtlar</h2>
              <p className="text-xs text-muted">Adı çok benzeyen firmalar. Aynı firmaysa birini “Hariç tutuldu” olarak işaretleyebilirsiniz.</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {duplicates.map((d) => (
                  <li key={d.id}>
                    <Link href={`/musteriler/${d.id}`} className="font-medium text-brand-700 hover:underline">
                      {d.name}
                    </Link>
                    <span className="block text-xs text-muted">
                      {[d.cityCode ? provinceByCode(d.cityCode)?.name : null, d.district, d.domain].filter(Boolean).join(" · ") || "Konum yok"} · benzerlik %
                      {Math.round(d.similarity * 100)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {canDeleteAny ? (
            <Card className="flex flex-col gap-2">
              <h2 className="font-display text-base font-bold">KVKK talebi</h2>
              <p className="text-xs text-muted">Firma verilerinin silinmesini isterse veya iletişime itiraz ederse kullanın.</p>
              <EraseCompanyForm companyId={company.id} />
            </Card>
          ) : null}

          <Link href={`/musteriler`} className={buttonClass("secondary")}>
            Listeye dön
          </Link>
        </div>
      </div>
    </>
  );
}
