import type { ScoreDetail } from "@/db/schema/companies";
import type { FieldProvenance } from "@/modules/providers/types";
import { activeGroups, type SearchCriteria } from "@/modules/search/criteria";
import type { CandidateCompany, MatchResult } from "@/modules/search/match";

/**
 * Lead-fit score (0–100). Transparent and reproducible: the same company data, criteria and
 * rules always give the same score, and every point is explained.
 *
 * Rules:
 *  - Each dimension has a weight. Dimensions that do not apply (e.g. no size filter chosen)
 *    are left out and the remaining weights are rescaled to 100.
 *  - Missing information earns 0 points for that dimension, never a positive match.
 *  - The score describes fit with the search criteria, not buying intent or creditworthiness.
 */

export const SCORE_DIMENSIONS = [
  { key: "industry", label: "Sektör uyumu", defaultWeight: 25 },
  { key: "location", label: "Konum uyumu", defaultWeight: 20 },
  { key: "size", label: "Firma büyüklüğü uyumu", defaultWeight: 10 },
  { key: "keywords", label: "Anahtar kelime / hizmet uyumu", defaultWeight: 15 },
  { key: "website", label: "Web sitesi", defaultWeight: 10 },
  { key: "contact", label: "Herkese açık iletişim kanalı", defaultWeight: 10 },
  { key: "completeness", label: "Veri bütünlüğü", defaultWeight: 5 },
  { key: "reliability", label: "Kaynak güvenilirliği", defaultWeight: 5 },
] as const;
export type DimensionKey = (typeof SCORE_DIMENSIONS)[number]["key"];

export type ScoringRules = {
  weights: Record<DimensionKey, number>;
  bands: { strong: number; good: number; possible: number };
  version: number;
};

export const DEFAULT_RULES: ScoringRules = {
  weights: Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, d.defaultWeight])) as Record<DimensionKey, number>,
  bands: { strong: 80, good: 60, possible: 40 },
  version: 1,
};

export type Band = "strong" | "good" | "possible" | "weak";
export const BAND_LABELS: Record<Band, string> = {
  strong: "Güçlü eşleşme",
  good: "İyi eşleşme",
  possible: "Olası eşleşme",
  weak: "Zayıf eşleşme",
};

export function bandFor(score: number | null, bands: ScoringRules["bands"]): Band | null {
  if (score === null) return null;
  if (score >= bands.strong) return "strong";
  if (score >= bands.good) return "good";
  if (score >= bands.possible) return "possible";
  return "weak";
}

/** Makes user-entered rules safe: non-negative integer weights, at least one positive, ordered bands. */
export function sanitizeRules(input: { weights: Partial<Record<string, unknown>>; bands: Partial<Record<string, unknown>>; version?: number }): ScoringRules {
  const weights = {} as Record<DimensionKey, number>;
  for (const d of SCORE_DIMENSIONS) {
    const n = Number(input.weights[d.key]);
    weights[d.key] = Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : d.defaultWeight;
  }
  if (Object.values(weights).every((w) => w === 0)) Object.assign(weights, DEFAULT_RULES.weights);
  const num = (v: unknown, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : d;
  };
  const strong = num(input.bands.strong, 80);
  const good = Math.min(num(input.bands.good, 60), strong);
  const possible = Math.min(num(input.bands.possible, 40), good);
  return { weights, bands: { strong, good, possible }, version: input.version ?? 1 };
}

const CONFIDENCE_VALUE = { high: 1, medium: 0.6, low: 0.3 } as const;
const COMPLETENESS_FIELDS = ["address", "location", "website", "phones", "emails", "categories"] as const;

function present(c: CandidateCompany, field: (typeof COMPLETENESS_FIELDS)[number]): boolean {
  const v = c[field];
  return Array.isArray(v) ? v.length > 0 : Boolean(v);
}

export type ScoreInput = {
  company: CandidateCompany;
  criteria: SearchCriteria;
  match: MatchResult;
  fields: Partial<Record<string, FieldProvenance>>;
};

export function scoreCompany(input: ScoreInput, rules: ScoringRules = DEFAULT_RULES): { score: number; details: ScoreDetail[] } {
  const { company, criteria, match, fields } = input;
  const groups = activeGroups(criteria);
  const g = (k: string) => match.groups[k];

  type Part = { key: DimensionKey; ratio: number; note: string };
  const parts: Part[] = [];

  if (groups.includes("industry")) {
    parts.push({ key: "industry", ratio: g("industry") === "match" ? 1 : 0, note: g("industry") === "match" ? "Seçilen sektörle eşleşiyor" : g("industry") === "unknown" ? "Sektör bilgisi yok" : "Sektör eşleşmiyor" });
  }
  if (criteria.locations.scope === "selected" && criteria.locations.include.length) {
    const known = Boolean(company.location);
    parts.push({ key: "location", ratio: known && !match.rejectedBy ? 1 : 0, note: known ? "Seçilen bölgede" : "Konum bilinmiyor" });
  }
  if (groups.includes("employees")) {
    parts.push({ key: "size", ratio: g("employees") === "match" ? 1 : 0, note: g("employees") === "match" ? "Çalışan sayısı aralıkta" : g("employees") === "unknown" ? "Çalışan sayısı bilinmiyor" : "Çalışan sayısı aralık dışında" });
  }
  const kw = (["keywordsAny", "keywordsAll", "nameContains"] as const).filter((k) => groups.includes(k));
  if (kw.length) {
    const hit = kw.filter((k) => g(k) === "match").length;
    parts.push({ key: "keywords", ratio: hit / kw.length, note: `${kw.length} kelime ölçütünden ${hit} tanesi eşleşti` });
  }
  parts.push({ key: "website", ratio: company.website ? 1 : 0, note: company.website ? "Resmî web sitesi var" : "Web sitesi bilgisi yok" });
  const channels = [company.phones?.length, company.emails?.length].filter(Boolean).length;
  parts.push({ key: "contact", ratio: channels / 2, note: channels === 2 ? "Telefon ve e-posta var" : channels === 1 ? (company.phones?.length ? "Yalnızca telefon var" : "Yalnızca e-posta var") : "Herkese açık iletişim bilgisi yok" });
  const filled = COMPLETENESS_FIELDS.filter((f) => present(company, f)).length;
  parts.push({ key: "completeness", ratio: filled / COMPLETENESS_FIELDS.length, note: `${COMPLETENESS_FIELDS.length} temel alandan ${filled} tanesi dolu` });
  const conf = Object.values(fields).filter(Boolean) as FieldProvenance[];
  const avg = conf.length ? conf.reduce((s, f) => s + CONFIDENCE_VALUE[f.confidence], 0) / conf.length : 0;
  parts.push({ key: "reliability", ratio: avg, note: conf.length ? `Ortalama alan güveni %${Math.round(avg * 100)}` : "Kaynak bilgisi yok" });

  const totalWeight = parts.reduce((s, p) => s + rules.weights[p.key], 0);
  if (totalWeight === 0) return { score: 0, details: [] };
  const details: ScoreDetail[] = parts
    .filter((p) => rules.weights[p.key] > 0)
    .map((p) => {
      const weight = (rules.weights[p.key] / totalWeight) * 100;
      return {
        dimension: p.key,
        label: SCORE_DIMENSIONS.find((d) => d.key === p.key)!.label,
        weight: Math.round(weight * 10) / 10,
        points: Math.round(weight * p.ratio * 10) / 10,
        note: p.note,
      };
    });
  const score = Math.max(0, Math.min(100, Math.round(details.reduce((s, d) => s + d.points, 0))));
  return { score, details };
}
