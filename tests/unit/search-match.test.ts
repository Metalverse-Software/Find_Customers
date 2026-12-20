import { describe, expect, it } from "vitest";
import { emptyCriteria, normalizeCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { matchCompany, type CandidateCompany } from "@/modules/search/match";

const criteria = (over: Partial<SearchCriteria> = {}): SearchCriteria =>
  normalizeCriteria({ ...emptyCriteria(), industries: ["lojistik"], locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] }, ...over });

const company = (over: Partial<CandidateCompany> = {}): CandidateCompany => ({
  name: "Boğaziçi Nakliyat Ltd. Şti.",
  categories: ["Nakliye firması"],
  location: { cityCode: "34", district: "Şişli" },
  website: "https://example.com.tr",
  phones: ["+90 212 000 00 00"],
  emails: [],
  ...over,
});

describe("konum kuralları", () => {
  it("seçili il içindeki ilçe eşleşir", () => {
    expect(matchCompany(criteria(), company()).matched).toBe(true);
  });
  it("seçim dışındaki il reddedilir", () => {
    const r = matchCompany(criteria(), company({ location: { cityCode: "06", district: "Çankaya" } }));
    expect(r).toMatchObject({ matched: false, rejectedBy: "location" });
  });
  it("hariç tutulan ilçe reddedilir", () => {
    const c = criteria({ locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [{ cityCode: "34", district: "Şişli" }] } });
    expect(matchCompany(c, company()).rejectedBy).toBe("excludedLocation");
  });
  it("konumu bilinmeyen firma elenmez", () => {
    expect(matchCompany(criteria(), company({ location: null })).matched).toBe(true);
  });
});

describe("hariç tutma", () => {
  it("hariç kelime (Türkçe duyarsız, kelime öbeği) reddeder", () => {
    const c = criteria({ keywords: { any: [], all: [], none: ["kargo acentesi"] } });
    expect(matchCompany(c, company({ name: "Yıldız KARGO ACENTESİ" })).rejectedBy).toBe("excludedKeyword");
    expect(matchCompany(c, company({ name: "Yıldız Kargo" })).matched).toBe(true);
  });
  it("firma adında geçmemesi gereken ifade", () => {
    const c = criteria({ companyName: { contains: [], excludes: ["şahıs"] } });
    expect(matchCompany(c, company({ name: "Ali Sahis Nakliye" })).rejectedBy).toBe("excludedName");
  });
});

describe("VE / VEYA mantığı", () => {
  it("VE: açık bir uyuşmazlık reddeder, bilinmeyen değer reddetmez", () => {
    const c = criteria({ employees: { min: 10, max: 100 }, website: "has" });
    expect(matchCompany(c, company({ employees: 50 })).matched).toBe(true);
    expect(matchCompany(c, company({ employees: 500 })).matched).toBe(false);
    const unknown = matchCompany(c, company({ employees: null }));
    expect(unknown.matched).toBe(true);
    expect(unknown.groups.employees).toBe("unknown");
    expect(unknown.unknownCount).toBe(1);
  });
  it("VEYA: en az N grup eşleşmeli", () => {
    const c = criteria({ website: "none", employees: { min: 10, max: 100 }, match: { mode: "any", minGroups: 2 } });
    // industry ✓, website ✗ (has site), employees ✓ → 2 of 3
    expect(matchCompany(c, company({ employees: 20 })).matched).toBe(true);
    // industry ✓, website ✗, employees ✗ → 1 of 3
    expect(matchCompany(c, company({ employees: 500 })).matched).toBe(false);
  });
  it("sektör, kanonik anahtar veya Türkçe anahtar kelimeyle eşleşir", () => {
    expect(matchCompany(criteria(), company({ sectors: ["lojistik"], categories: [] })).groups.industry).toBe("match");
    expect(matchCompany(criteria(), company({ categories: ["Taşımacılık"] })).groups.industry).toBe("match");
    expect(matchCompany(criteria(), company({ name: "Deniz Pastanesi", categories: ["Pastane"] })).matched).toBe(false);
    expect(matchCompany(criteria(), company({ name: "Deniz", categories: null, description: null })).groups.industry).toBe("unknown");
  });
  it("anahtar kelimeler: herhangi biri / hepsi", () => {
    const anyC = criteria({ industries: [], keywords: { any: ["soğuk hava", "frigorifik"], all: [], none: [] } });
    expect(matchCompany(anyC, company({ description: "Frigorifik araçlarla taşıma" })).matched).toBe(true);
    const allC = criteria({ industries: [], keywords: { any: [], all: ["soğuk hava", "depo"], none: [] } });
    expect(matchCompany(allC, company({ description: "Soguk hava deposu ve depo kiralama" })).matched).toBe(true);
    expect(matchCompany(allC, company({ description: "Soğuk hava taşımacılığı" })).matched).toBe(false);
  });
  it("iletişim: hepsi / en az biri", () => {
    const all = criteria({ contacts: { required: ["phone", "email"], mode: "all" } });
    expect(matchCompany(all, company({ emails: [] })).matched).toBe(false);
    expect(matchCompany(all, company({ emails: ["info@example.com.tr"] })).matched).toBe(true);
    const any = criteria({ contacts: { required: ["phone", "email"], mode: "any" } });
    expect(matchCompany(any, company({ emails: [] })).matched).toBe(true);
    expect(matchCompany(any, company({ phones: [], emails: [] })).matched).toBe(false);
  });
  it("B2B/B2C: 'her ikisi' olan firma B2B aramasına uyar", () => {
    const c = criteria({ audience: "b2b" });
    expect(matchCompany(c, company({ audience: "both" })).groups.audience).toBe("match");
    expect(matchCompany(c, company({ audience: "b2c" })).matched).toBe(false);
  });
});
