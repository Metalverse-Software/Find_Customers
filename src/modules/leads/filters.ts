// Parses the /musteriler query string into safe filters. Pure, so it is unit-tested.
import { provinceByCode } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { SIGNAL_KEYS, type SignalKey } from "@/modules/search/signals";
import type { Band } from "./scoring";
import { isCompanyStatus, type CompanyStatus } from "./status";

export const SORTS = {
  firsat: "Fırsat puanına göre",
  puan: "Uyum puanına göre",
  ad: "Firma adına göre (A–Z)",
  yeni: "En yeni",
  kontrol: "Son kontrole göre",
} as const;
export type SortKey = keyof typeof SORTS;

export const PAGE_SIZE = 50;

export type LeadFilters = {
  q: string;
  il: string | null;
  durum: CompanyStatus | null;
  bant: Band | null;
  sektor: string | null;
  /** Companies where this opportunity signal was found. */
  sinyal: SignalKey | null;
  veri: "gercek" | "demo" | null;
  etiket: string | null;
  liste: string | null;
  sirala: SortKey;
  sayfa: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLeadFilters(p: Params): LeadFilters {
  const il = one(p.il);
  const durum = one(p.durum);
  const bant = one(p.bant);
  const sektor = one(p.sektor);
  const veri = one(p.veri);
  const sinyal = one(p.sinyal);
  const sirala = one(p.sirala);
  const sayfa = Number.parseInt(one(p.sayfa), 10);
  const etiket = one(p.etiket);
  const liste = one(p.liste);
  return {
    q: one(p.q).slice(0, 100),
    il: il && provinceByCode(il) ? il : null,
    durum: isCompanyStatus(durum) ? durum : null,
    bant: ["strong", "good", "possible", "weak"].includes(bant) ? (bant as Band) : null,
    sektor: sektor && sectorByKey(sektor) ? sektor : null,
    sinyal: (SIGNAL_KEYS as readonly string[]).includes(sinyal) ? (sinyal as SignalKey) : null,
    veri: veri === "gercek" || veri === "demo" ? veri : null,
    etiket: uuidRe.test(etiket) ? etiket : null,
    liste: uuidRe.test(liste) ? liste : null,
    sirala: sirala in SORTS ? (sirala as SortKey) : "firsat",
    sayfa: Number.isFinite(sayfa) && sayfa > 0 ? Math.min(sayfa, 10000) : 1,
  };
}

/** Builds a /musteriler URL from filters, leaving out defaults so links stay short. */
export function leadsHref(f: Partial<LeadFilters>, base = "/musteriler"): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.il) sp.set("il", f.il);
  if (f.durum) sp.set("durum", f.durum);
  if (f.bant) sp.set("bant", f.bant);
  if (f.sektor) sp.set("sektor", f.sektor);
  if (f.sinyal) sp.set("sinyal", f.sinyal);
  if (f.veri) sp.set("veri", f.veri);
  if (f.etiket) sp.set("etiket", f.etiket);
  if (f.liste) sp.set("liste", f.liste);
  if (f.sirala && f.sirala !== "firsat") sp.set("sirala", f.sirala);
  if (f.sayfa && f.sayfa > 1) sp.set("sayfa", String(f.sayfa));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export function activeFilterCount(f: LeadFilters): number {
  return [f.q, f.il, f.durum, f.bant, f.sektor, f.sinyal, f.veri, f.etiket, f.liste].filter(Boolean).length;
}
