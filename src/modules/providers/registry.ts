import type { SourceId } from "@/modules/search/criteria";
import { csvAdapter } from "./csv";
import { demoAdapter } from "./demo";
import { googlePlacesAdapter } from "./google/places";
import { websitesAdapter } from "./website/adapter";
import type { LeadSourceAdapter } from "./types";

const ADAPTERS: LeadSourceAdapter[] = [
  demoAdapter,
  googlePlacesAdapter,
  websitesAdapter,
  csvAdapter,
];

const BY_KEY = new Map(ADAPTERS.map((a) => [a.key, a]));

export function listAdapters(): LeadSourceAdapter[] {
  return ADAPTERS;
}

export function getAdapter(key: string): LeadSourceAdapter | undefined {
  return BY_KEY.get(key);
}

export type SourceOption = { key: SourceId; label: string; note: string; available: boolean; demo: boolean };

/** What the criteria wizard shows for each source. Plain data, safe to pass to the browser. */
export function sourceOptions(disabledKeys: string[] = []): SourceOption[] {
  return ADAPTERS.map((a) => {
    const av = a.availability();
    const disabled = disabledKeys.includes(a.key);
    const note = disabled
      ? "Yöneticiniz bu kaynağı kapattı."
      : av.state === "ready"
        ? a.demo
          ? "Örnek veri üretir. Kayıtlar gerçek firma değildir ve DEMO olarak işaretlenir."
          : a.description
        : av.state === "not_configured"
          ? `Yapılandırılmadı: ${av.reason}`
          : `Faz ${av.phase} ile eklenecek. Seçiminiz kaydedilir, şimdilik arama yapılmaz.`;
    return { key: a.key as SourceId, label: a.displayName, note, available: av.state === "ready" && !disabled, demo: a.demo };
  });
}
