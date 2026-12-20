import { describe, expect, it } from "vitest";
import type { FieldProvenance } from "@/modules/providers/types";
import { bandFor, DEFAULT_RULES, sanitizeRules, scoreCompany } from "@/modules/leads/scoring";
import { emptyCriteria, normalizeCriteria } from "@/modules/search/criteria";
import { matchCompany, type CandidateCompany } from "@/modules/search/match";

const criteria = normalizeCriteria({
  ...emptyCriteria(),
  industries: ["lojistik"],
  locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] },
});

const full: CandidateCompany = {
  name: "Boğaziçi Lojistik A.Ş.",
  categories: ["Nakliye"],
  sectors: ["lojistik"],
  location: { cityCode: "34", district: "Şişli" },
  address: "Esentepe Mah. Büyükdere Cad. No:1",
  website: "https://bogazici.example",
  phones: ["+90 212 000 00 00"],
  emails: ["info@bogazici.example"],
};
const high: FieldProvenance = { sourceUrl: "https://kaynak.example", confidence: "high", verified: false };

function score(company: CandidateCompany, fields: Record<string, FieldProvenance> = { name: high }, rules = DEFAULT_RULES) {
  return scoreCompany({ company, criteria, match: matchCompany(criteria, company), fields }, rules);
}

describe("puanlama", () => {
  it("tam uyumlu ve eksiksiz firma 100 alır, her puanın açıklaması vardır", () => {
    const r = score(full);
    expect(r.score).toBe(100);
    expect(r.details.map((d) => d.dimension)).toEqual(["industry", "location", "website", "contact", "completeness", "reliability"]);
    expect(r.details.every((d) => d.note.length > 0)).toBe(true);
    // Uygulanmayan boyutlar (büyüklük, anahtar kelime) çıkarılır, ağırlıklar 100'e ölçeklenir.
    expect(Math.round(r.details.reduce((s, d) => s + d.weight, 0))).toBe(100);
  });

  it("eksik bilgi puan kazandırmaz", () => {
    const bare: CandidateCompany = { name: "Boğaziçi Lojistik", sectors: ["lojistik"], location: { cityCode: "34" } };
    const r = score(bare);
    expect(r.details.find((d) => d.dimension === "website")?.points).toBe(0);
    expect(r.details.find((d) => d.dimension === "contact")?.points).toBe(0);
    expect(r.score).toBeLessThan(score(full).score);
  });

  it("aynı girdi her zaman aynı puanı verir", () => {
    expect(score(full)).toEqual(score(full));
  });

  it("düşük güvenli kaynak, güvenilirlik puanını düşürür", () => {
    const low: FieldProvenance = { ...high, confidence: "low" };
    expect(score(full, { name: low }).score).toBeLessThan(score(full).score);
  });

  it("ağırlığı sıfır olan boyut hesaba katılmaz", () => {
    const rules = sanitizeRules({ weights: { ...DEFAULT_RULES.weights, website: 0 }, bands: DEFAULT_RULES.bands });
    const r = score({ ...full, website: null }, { name: high }, rules);
    expect(r.details.some((d) => d.dimension === "website")).toBe(false);
  });

  it("kuralları güvenli hâle getirir", () => {
    const r = sanitizeRules({ weights: { industry: -5, location: "abc", size: 250 }, bands: { strong: 50, good: 70, possible: 90 } });
    expect(r.weights.industry).toBe(0);
    expect(r.weights.location).toBe(20);
    expect(r.weights.size).toBe(100);
    expect(r.bands).toEqual({ strong: 50, good: 50, possible: 50 });
    const zero = sanitizeRules({ weights: Object.fromEntries(Object.keys(DEFAULT_RULES.weights).map((k) => [k, 0])), bands: {} });
    expect(zero.weights).toEqual(DEFAULT_RULES.weights);
  });

  it("puan bandını bulur", () => {
    expect(bandFor(85, DEFAULT_RULES.bands)).toBe("strong");
    expect(bandFor(60, DEFAULT_RULES.bands)).toBe("good");
    expect(bandFor(41, DEFAULT_RULES.bands)).toBe("possible");
    expect(bandFor(10, DEFAULT_RULES.bands)).toBe("weak");
    expect(bandFor(null, DEFAULT_RULES.bands)).toBeNull();
  });
});
