"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Button, Input } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { saveScoringAction } from "@/modules/leads/actions";
import { BAND_LABELS, DEFAULT_RULES, SCORE_DIMENSIONS, type ScoringRules } from "@/modules/leads/scoring";

const initial: FormState = {};

export function ScoringForm({ rules }: { rules: ScoringRules }) {
  const [state, action, pending] = useActionState(saveScoringAction, initial);
  const v = state.error ? state.values : undefined;
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, v?.[`w_${d.key}`] ?? String(rules.weights[d.key])])),
  );
  const total = Object.values(weights).reduce((s, w) => s + (Number(w) > 0 ? Number(w) : 0), 0);

  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-[#344054]">Ölçüt ağırlıkları</legend>
        <p className="text-sm text-muted">
          Ağırlıklar oran olarak kullanılır: toplamları 100 olmak zorunda değildir. Bir aramada uygulanmayan ölçüt (ör. çalışan sayısı seçilmediyse) hesaptan çıkarılır, kalanlar
          100&apos;e ölçeklenir. 0 yazılan ölçüt hiç kullanılmaz.
        </p>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {SCORE_DIMENSIONS.map((d) => {
            const w = Number(weights[d.key]) > 0 ? Number(weights[d.key]) : 0;
            return (
              <label key={d.key} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm">
                <span>
                  {d.label}
                  <span className="block text-xs text-muted">{total ? `≈ %${Math.round((w / total) * 100)}` : "—"}</span>
                </span>
                <Input
                  type="number"
                  name={`w_${d.key}`}
                  min={0}
                  max={100}
                  step={1}
                  inputMode="numeric"
                  value={weights[d.key]}
                  onChange={(e) => setWeights((p) => ({ ...p, [d.key]: e.target.value }))}
                  className="w-20 text-right"
                />
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-[#344054]">Puan bantları (alt sınır)</legend>
        <div className="flex flex-wrap gap-4">
          {(["strong", "good", "possible"] as const).map((b) => (
            <label key={b} className="flex flex-col gap-1 text-sm">
              {BAND_LABELS[b]}
              <Input type="number" name={`b_${b}`} min={0} max={100} step={1} inputMode="numeric" defaultValue={v?.[`b_${b}`] ?? rules.bands[b]} className="w-24 text-right" />
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">Alt sınırın altındaki puanlar “{BAND_LABELS.weak}” sayılır.</p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Kaydediliyor ve yeniden hesaplanıyor…" : "Kaydet ve puanları yeniden hesapla"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setWeights(Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, String(DEFAULT_RULES.weights[d.key])])))}>
          Varsayılan ağırlıklar
        </Button>
        <span className="text-xs text-muted">Şu anki sürüm: {rules.version}</span>
      </div>
    </form>
  );
}
