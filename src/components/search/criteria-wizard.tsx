"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { SECTORS } from "@/data/sectors";
import { Alert, Badge, Button, Card, Input, Label, buttonClass, cx } from "@/components/ui";
import { trMatches } from "@/lib/tr/normalize";
import { saveSearchProfileAction, type SaveProfileResult } from "@/modules/search/actions";
import {
  CONTACT_CHANNELS,
  LEGAL_TYPES,
  STEPS,
  activeGroups,
  normalizeCriteria,
  validateCriteria,
  type SearchCriteria,
  type StepId,
} from "@/modules/search/criteria";
import type { SourceOption } from "@/modules/providers/registry";
import { CONTACT_LABELS, LEGAL_TYPE_LABELS, summarizeCriteria } from "@/modules/search/summary";
import { SignalPicker } from "./signal-picker";
import { CheckboxGroup, LocationPicker, RadioGroup, TagInput } from "./inputs";


const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);

export function CriteriaWizard(props: {
  profileId: string | null;
  initialName: string;
  initialCriteria: SearchCriteria;
  saved: boolean;
  startError: string | null;
  sources: SourceOption[];
  canRun: boolean;
}) {
  const [step, setStep] = useState<StepId>(props.profileId ? "incele" : "sektor");
  const [name, setName] = useState(props.initialName);
  const [criteria, setCriteria] = useState<SearchCriteria>(props.initialCriteria);
  const [sectorFilter, setSectorFilter] = useState("");
  const [result, setResult] = useState<SaveProfileResult>({});
  const [pending, startTransition] = useTransition();

  const normalized = useMemo(() => normalizeCriteria(criteria), [criteria]);
  const issues = useMemo(() => validateCriteria(normalized), [normalized]);
  const summary = useMemo(() => summarizeCriteria(normalized), [normalized]);
  const groupCount = activeGroups(normalized).length;
  const errorCount = issues.filter((i) => i.severity === "error").length;

  const update = <K extends keyof SearchCriteria>(key: K, value: SearchCriteria[K]) => setCriteria((c) => ({ ...c, [key]: value }));
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const go = (id: StepId) => {
    setStep(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = (start: boolean) => {
    setResult({});
    startTransition(async () => {
      const res = await saveSearchProfileAction({ id: props.profileId, name, criteria: normalized, start });
      if (res) setResult(res);
    });
  };
  const canStartNow = props.canRun && normalized.sources.some((k) => props.sources.find((o) => o.key === k)?.available);

  const visibleSectors = SECTORS.filter((s) => trMatches(`${s.label} ${s.keywords.join(" ")}`, sectorFilter));
  const stepIssues = (id: StepId) => issues.filter((i) => i.step === id);

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
      {/* Steps */}
      <nav aria-label="Adımlar" className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-xs font-semibold text-muted uppercase">Adımlar</p>
        <ol className="flex flex-wrap gap-1.5 lg:flex-col">
          {STEPS.map((s, i) => {
            const hasError = stepIssues(s.id).some((x) => x.severity === "error");
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => go(s.id)}
                  aria-current={s.id === step ? "step" : undefined}
                  className={cx(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm",
                    s.id === step ? "bg-brand-100 font-semibold text-brand-800" : "text-[#344054] hover:bg-gray-100",
                  )}
                >
                  <span className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", s.id === step ? "bg-brand-600 text-white" : "border border-line")}>
                    {i + 1}
                  </span>
                  <span>{s.label}</span>
                  {hasError ? (
                    <span className="ml-auto text-[#b42318]" title="Bu adımda düzeltilmesi gereken bir sorun var">
                      ●<span className="sr-only"> (sorun var)</span>
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step content */}
      <div className="flex min-w-0 flex-col gap-5">
        {props.saved ? <Alert tone="success">Arama profili kaydedildi.</Alert> : null}
        {props.startError ? <Alert tone="error">Arama başlatılamadı: {props.startError}</Alert> : null}
        <Card className="flex flex-col gap-5">
          <h2 className="font-display text-xl font-bold">
            {stepIndex + 1}. {STEPS[stepIndex].label}
          </h2>

          {step === "sektor" && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sector-filter">Sektörler</Label>
                <Input id="sector-filter" value={sectorFilter} onChange={(e) => setSectorFilter(e.target.value)} placeholder="Sektör ara (örn. lojistik, gida, insaat)" />
                <p className="text-xs text-muted">Birden fazla sektör seçebilirsiniz. Firmanın bunlardan herhangi birinde olması yeterlidir.</p>
              </div>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                {visibleSectors.map((s) => (
                  <label key={s.key} className="flex cursor-pointer items-center gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand-600"
                      checked={criteria.industries.includes(s.key)}
                      onChange={() =>
                        update("industries", criteria.industries.includes(s.key) ? criteria.industries.filter((k) => k !== s.key) : [...criteria.industries, s.key])
                      }
                    />
                    {s.label}
                  </label>
                ))}
                {visibleSectors.length === 0 ? <p className="text-sm text-muted">Bu aramayla eşleşen sektör yok. Aşağıya kendiniz yazabilirsiniz.</p> : null}
              </div>
              <TagInput
                label="Listede olmayan sektörler"
                values={criteria.customIndustries}
                onChange={(v) => update("customIndustries", v)}
                placeholder="Örn. soğuk zincir, ambalaj makineleri"
                hint="Yazdığınız ifadeler firmanın kategorisinde ve tanıtımında aranır."
              />
            </>
          )}

          {step === "konum" && (
            <>
              <RadioGroup
                legend="Arama bölgesi"
                name="scope"
                value={criteria.locations.scope}
                onChange={(scope) => update("locations", { ...criteria.locations, scope })}
                options={[
                  { value: "selected", label: "Seçtiğim il ve ilçeler" },
                  { value: "country", label: "Tüm Türkiye", hint: "Kaynaklar çok sayıda sorgu yapacağı için maliyet ve süre artar." },
                ]}
              />
              {criteria.locations.scope === "selected" && (
                <LocationPicker
                  label="İl ve ilçeler"
                  values={criteria.locations.include}
                  onChange={(include) => update("locations", { ...criteria.locations, include })}
                  hint="Bir il seçerseniz tüm ilçeleri dahil olur."
                />
              )}
              <LocationPicker
                label="Hariç tutulacak konumlar"
                tone="red"
                values={criteria.locations.exclude}
                onChange={(exclude) => update("locations", { ...criteria.locations, exclude })}
                hint="Örn. İstanbul'u seçip Adalar'ı hariç tutabilirsiniz."
              />
              <Alert tone="info">
                Konum filtresi, kaynağın verdiği adrese göre uygulanır. Adresi belli olmayan firmalar elenmez, “konum bilinmiyor” olarak işaretlenir. Google Places
                sonuçları seçilen bölgenin çevresinden de gelebilir; bunlar ayrıca süzülür.
              </Alert>
            </>
          )}

          {step === "profil" && (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold text-[#344054]">Çalışan sayısı</legend>
                <div className="flex flex-wrap items-center gap-2">
                  {(["min", "max"] as const).map((k) => (
                    <div key={k} className="flex items-center gap-2">
                      <Label htmlFor={`emp-${k}`} className="font-normal">
                        {k === "min" ? "En az" : "En fazla"}
                      </Label>
                      <Input
                        id={`emp-${k}`}
                        type="number"
                        min={0}
                        inputMode="numeric"
                        className="w-28"
                        value={criteria.employees[k] ?? ""}
                        onChange={(e) => update("employees", { ...criteria.employees, [k]: e.target.value === "" ? null : Math.max(0, Math.trunc(Number(e.target.value))) })}
                      />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted">Boş bırakırsanız sınır uygulanmaz.</p>
              </fieldset>
              <CheckboxGroup
                legend="Şirket türü"
                values={criteria.legalTypes}
                onChange={(v) => update("legalTypes", v)}
                options={LEGAL_TYPES.map((t) => ({ value: t, label: LEGAL_TYPE_LABELS[t] }))}
                columns
              />
              <RadioGroup
                legend="Kime satış yapıyor?"
                name="audience"
                value={criteria.audience}
                onChange={(v) => update("audience", v)}
                options={[
                  { value: "any", label: "Fark etmez" },
                  { value: "b2b", label: "İşletmelere (B2B)" },
                  { value: "b2c", label: "Tüketicilere (B2C)" },
                  { value: "both", label: "Her ikisine" },
                ]}
              />
            </>
          )}

          {step === "kelimeler" && (
            <>
              <TagInput
                label="İş anahtar kelimeleri (herhangi biri)"
                values={criteria.keywords.any}
                onChange={(v) => update("keywords", { ...criteria.keywords, any: v })}
                placeholder="Örn. soğuk hava deposu, frigorifik"
                hint="Firmanın adında, kategorisinde veya tanıtımında bunlardan en az biri geçmeli."
              />
              <TagInput
                label="Mutlaka geçmesi gerekenler (hepsi)"
                values={criteria.keywords.all}
                onChange={(v) => update("keywords", { ...criteria.keywords, all: v })}
              />
              <TagInput
                label="Hariç tutulacak kelimeler"
                tone="red"
                values={criteria.keywords.none}
                onChange={(v) => update("keywords", { ...criteria.keywords, none: v })}
                placeholder="Örn. komisyoncu, bireysel"
                hint="Bu kelimelerden biri geçen firmalar sonuçlara alınmaz."
              />
              <div className="grid gap-5 sm:grid-cols-2">
                <TagInput label="Firma adında geçsin" values={criteria.companyName.contains} onChange={(v) => update("companyName", { ...criteria.companyName, contains: v })} />
                <TagInput
                  label="Firma adında geçmesin"
                  tone="red"
                  values={criteria.companyName.excludes}
                  onChange={(v) => update("companyName", { ...criteria.companyName, excludes: v })}
                />
              </div>
              <p className="text-xs text-muted">Aramalar Türkçe karakterlere duyarsızdır: “gida” yazınca “gıda” da bulunur.</p>
            </>
          )}

          {step === "iletisim" && (
            <>
              <RadioGroup
                legend="Web sitesi"
                name="website"
                value={criteria.website}
                onChange={(v) => update("website", v)}
                options={[
                  { value: "any", label: "Fark etmez" },
                  { value: "has", label: "Web sitesi olan firmalar" },
                  { value: "none", label: "Web sitesi olmayan firmalar", hint: "Örneğin web sitesi hizmeti satıyorsanız." },
                ]}
              />
              <CheckboxGroup
                legend="Bulunması gereken herkese açık iletişim bilgileri"
                values={criteria.contacts.required}
                onChange={(required) => update("contacts", { ...criteria.contacts, required })}
                options={CONTACT_CHANNELS.map((ch) => ({ value: ch, label: capitalize(CONTACT_LABELS[ch]) }))}
                columns
              />
              {criteria.contacts.required.length > 1 && (
                <RadioGroup
                  legend="Seçilen iletişim bilgileri için"
                  name="contacts-mode"
                  value={criteria.contacts.mode}
                  onChange={(mode) => update("contacts", { ...criteria.contacts, mode })}
                  options={[
                    { value: "any", label: "En az biri yeterli" },
                    { value: "all", label: "Hepsi bulunmalı" },
                  ]}
                />
              )}
              <Alert tone="info">
                Yalnızca kurumsal ve herkese açık iletişim bilgileri toplanır (örn. info@, satis@, firma telefonu). Kişisel cep numaraları ve özel e-posta adresleri
                hedeflenmez, tahminle üretilmez.
              </Alert>
            </>
          )}

          {step === "firsat" && (
            <>
              <p className="text-sm text-muted">
                Çalışan, ulaşılabilir ve sitesini iyileştirmeye ihtiyacı olan işletmeleri öne çıkarır. Seçtikleriniz 0–100 arası bir <strong>fırsat puanı</strong> oluşturur;
                sonuçlar buna göre sıralanır ve her sonuçta puanın nedeni yazar.
              </p>
              <SignalPicker value={criteria.opportunity} onChange={(v) => update("opportunity", v)} />
              <Alert tone="info">
                “Zorunlu” kriteri açıkça karşılamayan firmalar elenir. Sitesi okunamayan ya da bilgisi bulunmayan firmalar elenmez; ilgili kriter “doğrulanamadı” olarak görünür
                ve puan kazandırmaz. Zorunlu kriter arttıkça liste kısalır.
              </Alert>
            </>
          )}

          {step === "kaynaklar" && (
            <>
              <CheckboxGroup
                legend="Kullanılacak kaynaklar"
                values={criteria.sources}
                onChange={(v) => update("sources", v)}
                options={props.sources.map((s) => ({ value: s.key, label: s.demo ? `${s.label} · DEMO` : s.label, hint: s.note }))}
              />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="max-results">En fazla sonuç sayısı</Label>
                <Input
                  id="max-results"
                  type="number"
                  min={10}
                  max={2000}
                  className="w-32"
                  value={criteria.maxResults}
                  onChange={(e) => update("maxResults", Math.min(100_000, Math.max(0, Math.trunc(Number(e.target.value) || 0))))}
                />
                <p className="text-xs text-muted">Maliyeti ve süreyi sınırlar. 10 ile 2.000 arasında.</p>
              </div>
              <Alert tone="warning">
                Şu anda gerçek bir veri kaynağı bağlı değil. DEMO kaynak yalnızca deneme amaçlı örnek firma üretir; bu kayıtlar her ekranda DEMO olarak işaretlenir ve
                gerçek değildir. Kapsam tahmini yalnızca kaynak güvenilir bir tahmin verebildiğinde gösterilir.
              </Alert>
            </>
          )}

          {step === "incele" && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="profile-name">Arama adı</Label>
                <Input
                  id="profile-name"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn. İstanbul lojistik firmaları"
                  aria-invalid={Boolean(result.nameError)}
                  aria-describedby={result.nameError ? "profile-name-error" : undefined}
                />
                {result.nameError ? (
                  <p id="profile-name-error" className="text-xs font-medium text-[#b42318]">
                    {result.nameError}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-line bg-canvas p-4">
                <h3 className="text-sm font-semibold">Arama özeti</h3>
                {summary.map((s) => (
                  <p key={s} className="text-sm leading-relaxed">
                    {s}
                  </p>
                ))}
                <p className="text-xs text-muted">Özet kriterlerinizden oluşturulur. Değiştirmek için ilgili adıma dönün.</p>
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Kriterler</h3>
                <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
                  {STEPS.filter((s) => s.id !== "incele").map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span>{s.label}</span>
                      <button type="button" className="font-semibold text-brand-700" onClick={() => go(s.id)}>
                        Düzenle
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {groupCount > 1 && (
                <div className="flex flex-col gap-3">
                  <RadioGroup
                    legend="Eşleşme mantığı"
                    name="match-mode"
                    value={criteria.match.mode}
                    onChange={(mode) => update("match", { ...criteria.match, mode })}
                    options={[
                      { value: "all", label: "Tümü eşleşsin (VE)", hint: "Seçilen kriterlerin hepsi sağlanmalı." },
                      { value: "any", label: "Herhangi biri (VEYA)", hint: "Belirlediğiniz sayıda kriter grubu yeterli." },
                    ]}
                  />
                  {criteria.match.mode === "any" && (
                    <div className="flex items-center gap-2">
                      <Label htmlFor="min-groups" className="font-normal">
                        En az kaç kriter grubu eşleşsin?
                      </Label>
                      <Input
                        id="min-groups"
                        type="number"
                        min={1}
                        max={groupCount}
                        className="w-20"
                        value={criteria.match.minGroups}
                        onChange={(e) => update("match", { ...criteria.match, minGroups: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })}
                      />
                      <span className="text-sm text-muted">/ {groupCount}</span>
                    </div>
                  )}
                  <p className="text-xs text-muted">Konum ve hariç tutma kuralları her durumda uygulanır.</p>
                </div>
              )}

              {result.error ? <Alert tone="error">{result.error}</Alert> : null}

              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="button" variant="primary" onClick={() => save(true)} disabled={pending || errorCount > 0 || !canStartNow}>
                  {pending ? "Kaydediliyor…" : "Kaydet ve aramayı başlat"}
                </Button>
                <Button type="button" onClick={() => save(false)} disabled={pending || errorCount > 0}>
                  {props.profileId ? "Değişiklikleri kaydet" : "Yalnızca kaydet"}
                </Button>
                <Link href="/kayitli-aramalar" className={buttonClass("ghost")}>
                  Kayıtlı aramalar
                </Link>
              </div>
              <p className="text-xs text-muted">
                {errorCount > 0
                  ? "Kaydetmek için sağdaki sorunları düzeltin."
                  : !props.canRun
                    ? "Rolünüz arama başlatmaya izin vermiyor; profili kaydedebilirsiniz."
                    : !canStartNow
                      ? "Aramayı başlatmak için Veri kaynakları adımında kullanılabilir bir kaynak (şimdilik DEMO) seçin."
                      : "Arama arka planda çalışır; ilerlemeyi Arama Geçmişi'nde izleyebilirsiniz."}
              </p>
            </>
          )}

          {step !== "incele" && (
            <div className="flex justify-between gap-2.5 border-t border-line pt-4">
              <Button type="button" variant="ghost" disabled={stepIndex === 0} onClick={() => go(STEPS[stepIndex - 1].id)}>
                Geri
              </Button>
              <Button type="button" variant="primary" onClick={() => go(STEPS[stepIndex + 1].id)}>
                Devam
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Live summary */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start" aria-label="Canlı özet">
        <Card className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Özet</h2>
          {summary.map((s) => (
            <p key={s} className="text-sm leading-relaxed text-[#344054]">
              {s}
            </p>
          ))}
        </Card>
        <Card className="flex flex-col gap-2" >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Kontroller</h2>
            {errorCount ? <Badge tone="purple">{errorCount} sorun</Badge> : <Badge tone="brand">Kaydedilebilir</Badge>}
          </div>
          {issues.length === 0 ? (
            <p className="text-sm text-muted">Kriterlerde sorun yok.</p>
          ) : (
            <ul className="flex flex-col gap-2" aria-live="polite">
              {issues.map((i) => (
                <li key={i.message} className="text-sm">
                  <button type="button" onClick={() => go(i.step)} className={cx("text-left", i.severity === "error" ? "text-[#b42318]" : "text-[#7a2e0e]")}>
                    <span className="font-semibold">{i.severity === "error" ? "Hata: " : "Not: "}</span>
                    {i.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}
