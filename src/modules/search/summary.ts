import { locationLabel, type LocationRef } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { formatNumber } from "@/lib/tr/format";
import { SIGNALS } from "./signals";
import { activeGroups, chosenSignals, type ContactChannel, type LegalType, type SearchCriteria, type SourceId } from "./criteria";

export const CONTACT_LABELS: Record<ContactChannel, string> = {
  phone: "telefon",
  email: "e-posta",
  website: "web sitesi",
  address: "açık adres",
};

export const LEGAL_TYPE_LABELS: Record<LegalType, string> = {
  as: "Anonim şirket (A.Ş.)",
  ltd: "Limited şirket (Ltd. Şti.)",
  sahis: "Şahıs şirketi",
  kooperatif: "Kooperatif",
  diger: "Diğer",
};

export const SOURCE_LABELS: Record<SourceId, string> = {
  demo: "DEMO kaynak (örnek veri)",
  google_places: "Google Places",
  websites: "Firma web siteleri",
  csv: "CSV içe aktarma",
};

const BACK_VOWELS = "aıou";
const FRONT_VOWELS = "eiöü";
const HARD_CONSONANTS = "fstkçşhp";

/**
 * Turkish locative suffix for a proper noun, with apostrophe: İstanbul'da, Kocaeli'de, Muş'ta, Kadıköy'de.
 * Follows the last vowel (harmony) and the final letter (consonant hardening).
 */
export function trLocativeName(name: string): string {
  const lower = name.toLocaleLowerCase("tr-TR");
  let vowel = "e";
  for (let i = lower.length - 1; i >= 0; i--) {
    if (BACK_VOWELS.includes(lower[i])) {
      vowel = "a";
      break;
    }
    if (FRONT_VOWELS.includes(lower[i])) {
      vowel = "e";
      break;
    }
  }
  const last = lower.at(-1) ?? "";
  const consonant = HARD_CONSONANTS.includes(last) ? "t" : "d";
  return `${name}'${consonant}${vowel}`;
}

/** "a", "a ve b", "a, b ve c" */
export function trJoin(items: string[], conjunction = "ve"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${items.at(-1)}`;
}

const quote = (t: string) => `“${t}”`;

function placesPhrase(list: LocationRef[]): string {
  const labels = list.map(locationLabel);
  const last = labels.pop()!;
  return trJoin([...labels, trLocativeName(last)]);
}

export function industryLabels(c: SearchCriteria): string[] {
  return [...c.industries.map((k) => sectorByKey(k)?.label ?? k), ...c.customIndustries];
}

export function employeesPhrase(c: SearchCriteria): string | null {
  const { min, max } = c.employees;
  if (min !== null && max !== null) return `${formatNumber(min)}–${formatNumber(max)} çalışanlı`;
  if (min !== null) return `en az ${formatNumber(min)} çalışanlı`;
  if (max !== null) return `en fazla ${formatNumber(max)} çalışanlı`;
  return null;
}

/**
 * Plain-language Turkish summary of the criteria, shown before saving or starting a search.
 * Every sentence is derived from the criteria; nothing is assumed.
 */
export function summarizeCriteria(c: SearchCriteria): string[] {
  const sentences: string[] = [];

  // Built-in sector names are common nouns: lowercase inside the sentence. User-typed ones stay as written.
  const industries = [...c.industries.map((k) => (sectorByKey(k)?.label ?? k).toLocaleLowerCase("tr-TR")), ...c.customIndustries];
  const where =
    c.locations.scope === "country" ? "Türkiye genelinde" : c.locations.include.length ? placesPhrase(c.locations.include) : "henüz konum seçilmemiş bölgede";
  const qualifiers = [
    employeesPhrase(c),
    c.website === "has" ? "web sitesi olan" : c.website === "none" ? "web sitesi olmayan" : null,
  ].filter(Boolean);
  const subject = industries.length ? `${trJoin(industries, "veya")} alanındaki` : "";
  sentences.push(
    `${where} faaliyet gösteren${qualifiers.length ? ", " + qualifiers.join(", ") : ""} ${subject} firmaları bul.`.replace(/\s+/g, " ").replace(/^./, (s) => s.toLocaleUpperCase("tr-TR")),
  );

  if (c.keywords.any.length) sentences.push(`Adında, kategorisinde veya tanıtımında ${trJoin(c.keywords.any.map(quote), "veya")} geçsin.`);
  if (c.keywords.all.length) sentences.push(`Şu ifadelerin hepsi geçsin: ${trJoin(c.keywords.all.map(quote))}.`);
  if (c.companyName.contains.length) sentences.push(`Firma adında ${trJoin(c.companyName.contains.map(quote), "veya")} geçsin.`);

  if (c.contacts.required.length) {
    const labels = c.contacts.required.map((ch) => CONTACT_LABELS[ch]);
    sentences.push(
      c.contacts.mode === "all" || labels.length === 1
        ? `Herkese açık ${trJoin(labels)} bilgisi bulunsun.`
        : `Herkese açık ${trJoin(labels, "veya")} bilgilerinden en az biri bulunsun.`,
    );
  }

  const signals = chosenSignals(c);
  if (signals.length) {
    const { minCount, maxCount, minRating, maxRating } = c.opportunity.reviews;
    const range = (min: number | null, max: number | null, unit: string) =>
      min !== null && max !== null ? `${formatNumber(min)}–${formatNumber(max)} ${unit}` : min !== null ? `en az ${formatNumber(min)} ${unit}` : max !== null ? `en fazla ${formatNumber(max)} ${unit}` : null;
    const label = (k: (typeof signals)[number]["key"]) =>
      k === "reviewRange" ? `yorumlar (${[range(minCount, maxCount, "yorum"), range(minRating, maxRating, "puan")].filter(Boolean).join(", ")})` : SIGNALS[k].label.replace(/^(?!WhatsApp)./, (s) => s.toLocaleLowerCase("tr-TR"));
    const required = signals.filter((s) => s.mode === "required").map((s) => label(s.key));
    const scored = signals.filter((s) => s.mode === "score").map((s) => label(s.key));
    if (required.length) sentences.push(`Zorunlu fırsat kriterleri: ${trJoin(required)}.`);
    if (scored.length) sentences.push(`Fırsat puanına katkı: ${trJoin(scored)}.`);
  }

  const profile: string[] = [];
  if (c.legalTypes.length) profile.push(`şirket türü: ${trJoin(c.legalTypes.map((t) => LEGAL_TYPE_LABELS[t]), "veya")}`);
  if (c.audience === "b2b") profile.push("işletmelere satış yapan (B2B)");
  if (c.audience === "b2c") profile.push("tüketicilere satış yapan (B2C)");
  if (c.audience === "both") profile.push("hem işletmelere hem tüketicilere satış yapan");
  if (profile.length) sentences.push(`Tercih: ${profile.join("; ")}.`);

  const excludes: string[] = [];
  if (c.locations.exclude.length) excludes.push(`${trJoin(c.locations.exclude.map(locationLabel))} konumundaki firmalar`);
  if (c.keywords.none.length) excludes.push(`${trJoin(c.keywords.none.map(quote), "veya")} geçen firmalar`);
  if (c.companyName.excludes.length) excludes.push(`adında ${trJoin(c.companyName.excludes.map(quote), "veya")} geçen firmalar`);
  if (excludes.length) sentences.push(`Hariç tut: ${excludes.join("; ")}.`);

  const groups = activeGroups(c).length;
  if (groups > 1) {
    sentences.push(
      c.match.mode === "all"
        ? "Seçilen kriterlerin hepsi sağlanmalı."
        : `Seçilen ${groups} kriter grubundan en az ${c.match.minGroups} tanesi sağlanmalı. Konum ve hariç tutma kuralları her zaman uygulanır.`,
    );
  }

  if (c.sources.length) sentences.push(`Kaynaklar: ${trJoin(c.sources.map((k) => SOURCE_LABELS[k]))}.`);

  return sentences;
}
