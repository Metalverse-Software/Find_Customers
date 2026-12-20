import type { SourceId } from "@/modules/search/criteria";
import { demoAdapter } from "./demo";
import { googlePlacesAdapter } from "./google/places";
import { ProviderError, type LeadSourceAdapter, type SourceCapabilities } from "./types";

/** Sources listed in the UI but delivered in a later phase. They never return data. */
function planned(key: SourceId, displayName: string, description: string, phase: number, capabilities: SourceCapabilities): LeadSourceAdapter {
  return {
    key,
    displayName,
    description,
    demo: false,
    availability: () => ({ state: "not_implemented", phase }),
    capabilities: () => capabilities,
    fetchPage: async () => {
      throw new ProviderError(`${displayName} henüz uygulanmadı.`, false);
    },
    healthCheck: async () => ({ ok: false, message: `${displayName} Faz ${phase} ile eklenecek.`, latencyMs: 0 }),
  };
}

const ADAPTERS: LeadSourceAdapter[] = [
  demoAdapter,
  googlePlacesAdapter,
  planned("websites", "Firma web siteleri (ayrı kaynak olarak)", "Kendi web sitesi listenizi taratma. Google Places sonuçlarının siteleri zaten otomatik okunur; liste yükleme CSV ile gelecek.", 6, {
    countries: ["TR"],
    nativeFilters: [],
    fields: ["description", "emails", "phones", "address"],
    limits: "Alan adı başına yavaş ve sınırlı istek; robots.txt'e uyulur.",
    cost: "Ücretsiz (sunucu kaynağı kullanır).",
    terms: "Yalnızca herkese açık kurumsal sayfalar okunur.",
  }),
  planned("csv", "CSV içe aktarma", "Kendi firma listelerinizi yükleyip kriterlere göre süzme.", 6, {
    countries: ["TR"],
    nativeFilters: [],
    fields: ["name", "address", "location", "website", "phones", "emails"],
    limits: "Dosya boyutu ve satır sayısı sınırlıdır.",
    cost: "Ücretsiz.",
    terms: "Yüklediğiniz verinin işleme hakkı size aittir.",
  }),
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
