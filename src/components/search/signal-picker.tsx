"use client";

import { Button, Input, Label, Select, cx } from "@/components/ui";
import type { SearchCriteria } from "@/modules/search/criteria";
import { SIGNALS, SIGNAL_KEYS, type SignalKey, type SignalMode } from "@/modules/search/signals";

type Opportunity = SearchCriteria["opportunity"];

/** The combination the product was designed around: active, reachable, independent, weak site. */
const SUGGESTED: SignalKey[] = ["activeBusiness", "independent", "hasEmail", "notMobile", "noForm", "noPrice"];

const GROUPS = [
  { id: "business", title: "İşletme" },
  { id: "site", title: "Web sitesinin zayıf yönleri" },
] as const;

const RANGE_FIELDS = [
  { key: "minCount", label: "En az yorum", max: 1_000_000, step: 1 },
  { key: "maxCount", label: "En fazla yorum", max: 1_000_000, step: 1 },
  { key: "minRating", label: "En düşük puan", max: 5, step: 0.1 },
  { key: "maxRating", label: "En yüksek puan", max: 5, step: 0.1 },
] as const;

export function SignalPicker({ value, onChange }: { value: Opportunity; onChange: (v: Opportunity) => void }) {
  const set = (key: SignalKey, mode: SignalMode | null) => {
    const signals = { ...value.signals };
    if (mode) signals[key] = mode;
    else delete signals[key];
    onChange({ ...value, signals });
  };
  const count = Object.keys(value.signals).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" onClick={() => onChange({ ...value, signals: { ...Object.fromEntries(SUGGESTED.map((k) => [k, "score"])), ...value.signals } })}>
          Önerilenleri seç
        </Button>
        {count ? (
          <Button type="button" variant="ghost" onClick={() => onChange({ ...value, signals: {} })}>
            Seçimi temizle
          </Button>
        ) : null}
        <span className="text-sm text-muted">{count ? `${count} kriter seçili` : "Kriter seçilmezse fırsat puanı hesaplanmaz."}</span>
      </div>
      {GROUPS.map((g) => (
        <fieldset key={g.id} className="flex flex-col">
          <legend className="mb-1 text-sm font-semibold text-[#344054]">{g.title}</legend>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {SIGNAL_KEYS.filter((k) => SIGNALS[k].group === g.id).map((k) => {
              const mode = value.signals[k];
              const s = SIGNALS[k];
              return (
                <li key={k} className={cx("flex flex-col gap-2 px-3 py-2.5", mode && "bg-brand-50")}>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <label className="flex min-w-0 flex-1 basis-56 cursor-pointer items-start gap-2.5 text-sm">
                      <input type="checkbox" checked={Boolean(mode)} onChange={() => set(k, mode ? null : "score")} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
                      <span>
                        <span className="font-medium">{s.label}</span>
                        <span className="block text-xs text-muted">{s.hint}</span>
                      </span>
                    </label>
                    {mode ? (
                      <Select value={mode} onChange={(e) => set(k, e.target.value as SignalMode)} aria-label={`${s.label}: nasıl kullanılsın`} className="w-36">
                        <option value="score">Puana katkı</option>
                        <option value="required">Zorunlu</option>
                      </Select>
                    ) : null}
                  </div>
                  {k === "reviewRange" && mode ? (
                    <div className="flex flex-wrap gap-3 pl-6.5">
                      {RANGE_FIELDS.map((f) => (
                        <div key={f.key} className="flex flex-col gap-1">
                          <Label htmlFor={`rev-${f.key}`} className="text-xs">
                            {f.label}
                          </Label>
                          <Input
                            id={`rev-${f.key}`}
                            type="number"
                            min={0}
                            max={f.max}
                            step={f.step}
                            className="w-28"
                            value={value.reviews[f.key] ?? ""}
                            onChange={(e) => {
                              const n = Math.min(f.max, Math.max(0, Number(e.target.value) || 0));
                              onChange({ ...value, reviews: { ...value.reviews, [f.key]: e.target.value === "" ? null : f.step === 1 ? Math.trunc(n) : n } });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}
