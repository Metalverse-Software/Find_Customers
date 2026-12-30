// Opportunity signals ("fırsat kriterleri"): keys, Turkish texts and weights. Pure data, safe
// for the browser. How each one is decided lives in src/modules/leads/opportunity.ts.

export const SIGNAL_KEYS = [
  "activeBusiness",
  "reviewRange",
  "independent",
  "hasEmail",
  "noWebsite",
  "notMobile",
  "noForm",
  "noPrice",
  "noQuickContact",
  "insecure",
  "slow",
  "outdated",
  "socialWeakSite",
] as const;
export type SignalKey = (typeof SIGNAL_KEYS)[number];

/** "score": adds to the opportunity score. "required": a clear mismatch also rejects the company. */
export type SignalMode = "score" | "required";
export type SignalOutcome = "match" | "fail" | "unknown";
export type SignalResult = { key: SignalKey; mode: SignalMode; result: SignalOutcome; note: string };

export type SignalInfo = {
  group: "business" | "site";
  label: string;
  hint: string;
  /** Share in the opportunity score, relative to the other chosen signals. */
  weight: number;
  /** Short reason shown next to the score. */
  reason: string;
};

export const SIGNALS: Record<SignalKey, SignalInfo> = {
  activeBusiness: { group: "business", label: "Aktif işletme", hint: "Son 6 ayda müşteri yorumu almış.", weight: 2, reason: "aktif işletme" },
  reviewRange: { group: "business", label: "Yorum sayısı ve puan aralığı", hint: "Küçük ama gerçek işletmeleri ayırmak için.", weight: 1, reason: "yorumları aralıkta" },
  independent: { group: "business", label: "Bağımsız işletme", hint: "Büyük bir zincirin şubesi değil. Zincir listesi ve tekrar eden adlarla bulunur, nadiren yanılabilir.", weight: 2, reason: "bağımsız" },
  hasEmail: { group: "business", label: "E-posta mevcut", hint: "Sitesinde açıkça yazan kurumsal e-postası var (kendi alan adında).", weight: 2, reason: "e-postası var" },
  noWebsite: { group: "business", label: "Sitesi hiç yok", hint: "Kaynakta web sitesi yok ya da yalnızca sosyal medya sayfası var.", weight: 3, reason: "sitesi yok" },
  notMobile: { group: "site", label: "Mobil uyumsuz site", hint: "Sitesi var ama telefonda zor okunuyor.", weight: 3, reason: "mobil uyumsuz" },
  noForm: { group: "site", label: "İletişim formu yok", hint: "Okunan sayfalarda iletişim ya da teklif formu yok.", weight: 2, reason: "form yok" },
  noPrice: { group: "site", label: "Fiyat bilgisi yok", hint: "Okunan sayfalarda fiyat ya da fiyat listesi yok.", weight: 1, reason: "fiyat bilgisi yok" },
  noQuickContact: { group: "site", label: "WhatsApp / online randevu yok", hint: "Sitede WhatsApp ya da online randevu bağlantısı yok.", weight: 1, reason: "WhatsApp/randevu yok" },
  insecure: { group: "site", label: "Güvenli bağlantı yok", hint: "Site https yerine http ile açılıyor.", weight: 2, reason: "güvenli bağlantı yok" },
  slow: { group: "site", label: "Yavaş site", hint: "Ana sayfanın yanıtı 3 saniyeden uzun sürüyor (tek ölçüm).", weight: 1, reason: "site yavaş" },
  outdated: { group: "site", label: "Site güncel değil", hint: "Alt bilgideki telif yılı en az 2 yıl eski.", weight: 2, reason: "site güncel değil" },
  socialWeakSite: { group: "site", label: "Sosyal medyası var, sitesi zayıf", hint: "Sitesinden sosyal medya hesabına bağlantı var ama sitede en az 2 zayıflık bulundu.", weight: 2, reason: "sosyal medyası var, sitesi zayıf" },
};

export const SITE_SIGNALS = SIGNAL_KEYS.filter((k) => SIGNALS[k].group === "site");
/** Decided from Google review data; other real sources cannot answer them. */
export const REVIEW_SIGNALS: SignalKey[] = ["activeBusiness", "reviewRange"];

/**
 * 0–100: weight of the matching signals over the weight of the applicable ones. Unverified
 * signals earn nothing. "Sitesi hiç yok" and the site weaknesses exclude each other, so a
 * company is only measured on the side that applies to it.
 */
export function opportunityScore(results: SignalResult[]): number | null {
  const siteless = results.find((r) => r.key === "noWebsite");
  const applicable = results.filter((r) => {
    if (!siteless) return true;
    if (siteless.result === "match") return SIGNALS[r.key].group !== "site";
    return r.key !== "noWebsite" || siteless.result === "unknown" || !results.some((x) => SIGNALS[x.key].group === "site");
  });
  const total = applicable.reduce((s, r) => s + SIGNALS[r.key].weight, 0);
  if (!total) return null;
  const hit = applicable.filter((r) => r.result === "match").reduce((s, r) => s + SIGNALS[r.key].weight, 0);
  return Math.round((hit / total) * 100);
}

/** Short reasons of the matching signals, strongest first. */
export function opportunityReasons(results: SignalResult[] | null | undefined): string[] {
  return (results ?? [])
    .filter((r) => r.result === "match" && SIGNALS[r.key])
    .sort((a, b) => SIGNALS[b.key].weight - SIGNALS[a.key].weight || (SIGNALS[a.key].group === "site" ? -1 : 1))
    .map((r) => SIGNALS[r.key].reason);
}

export function unverifiedSignals(results: SignalResult[] | null | undefined): string[] {
  return (results ?? []).filter((r) => r.result === "unknown" && SIGNALS[r.key]).map((r) => SIGNALS[r.key].label);
}

/** Merges two evaluations of the same run: a verified answer wins over an unverified one. */
export function mergeSignals(prev: SignalResult[], next: SignalResult[]): SignalResult[] {
  return next.map((n) => (n.result === "unknown" ? (prev.find((p) => p.key === n.key && p.result !== "unknown") ?? n) : n));
}
