import { describe, expect, it } from "vitest";
import { PROVINCES } from "@/data/locations";
import { SECTORS } from "@/data/sectors";
import { criteriaSchema, emptyCriteria, hasErrors, normalizeCriteria, parseCriteria, validateCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { summarizeCriteria, trJoin, trLocativeName } from "@/modules/search/summary";

const IST = "34";
const KOCAELI = "41";
const base = (over: Partial<SearchCriteria> = {}): SearchCriteria =>
  normalizeCriteria({ ...emptyCriteria(), industries: ["lojistik"], locations: { scope: "selected", include: [{ cityCode: IST }], exclude: [] }, ...over });
const errors = (c: SearchCriteria) => validateCriteria(c).filter((i) => i.severity === "error").map((i) => i.message);

describe("referans veriler", () => {
  it("81 il ve 973 ilçe", () => {
    expect(PROVINCES).toHaveLength(81);
    expect(PROVINCES.reduce((n, p) => n + p.districts.length, 0)).toBe(973);
    expect(PROVINCES.find((p) => p.code === "34")?.districts).toContain("Şişli");
  });
  it("sektörler Türkçe alfabetik sırada ve anahtarları tekil", () => {
    const labels = SECTORS.map((s) => s.label);
    expect([...labels].sort((a, b) => a.localeCompare(b, "tr-TR"))).toEqual(labels);
    expect(new Set(SECTORS.map((s) => s.key)).size).toBe(SECTORS.length);
  });
});

describe("kriter doğrulama", () => {
  it("geçerli temel kriterlerde hata yok", () => {
    expect(errors(base())).toEqual([]);
  });
  it("sektör veya anahtar kelime olmadan hata", () => {
    expect(hasErrors(validateCriteria(base({ industries: [] })))).toBe(true);
    expect(errors(base({ industries: [], keywords: { any: ["frigorifik"], all: [], none: [] } }))).toEqual([]);
  });
  it("yalnızca kendi listelerinizde (CSV / web siteleri) ararken sektör zorunlu değil", () => {
    expect(errors(base({ industries: [], sources: ["csv"] }))).toEqual([]);
    expect(errors(base({ industries: [], sources: ["csv", "websites"] }))).toEqual([]);
    expect(hasErrors(validateCriteria(base({ industries: [], sources: ["csv", "demo"] })))).toBe(true);
  });
  it("seçili bölge modunda konum zorunlu; Tüm Türkiye'de değil", () => {
    expect(errors(base({ locations: { scope: "selected", include: [], exclude: [] } }))).toHaveLength(1);
    expect(errors(base({ locations: { scope: "country", include: [], exclude: [] } }))).toEqual([]);
  });
  it("ile ait olmayan ilçe reddedilir", () => {
    expect(errors(base({ locations: { scope: "selected", include: [{ cityCode: "06", district: "Şişli" }], exclude: [] } }))[0]).toMatch(/Şişli/);
  });
  it("seçimi tamamen kapsayan hariç tutma hatadır, ilçe hariç tutma değildir", () => {
    expect(errors(base({ locations: { scope: "selected", include: [{ cityCode: IST, district: "Kadıköy" }], exclude: [{ cityCode: IST }] } }))).toHaveLength(1);
    expect(errors(base({ locations: { scope: "selected", include: [{ cityCode: IST }], exclude: [{ cityCode: IST, district: "Adalar" }] } }))).toEqual([]);
  });
  it("çalışan sayısı aralığı ters olamaz", () => {
    expect(errors(base({ employees: { min: 100, max: 10 } }))).toHaveLength(1);
  });
  it("aynı kelime hem aranıp hem hariç tutulamaz (Türkçe duyarsız)", () => {
    expect(errors(base({ keywords: { any: ["Gıda"], all: [], none: ["gida"] } }))).toHaveLength(1);
  });
  it("web sitesi olmayan firma + web sitesi zorunlu çelişkisi", () => {
    expect(errors(base({ website: "none", contacts: { required: ["website"], mode: "any" } }))).toHaveLength(1);
  });
  it("VEYA modunda istenen grup sayısı seçili gruplardan fazla olamaz", () => {
    expect(errors(base({ match: { mode: "any", minGroups: 3 } }))).toHaveLength(1);
  });
  it("en fazla sonuç sayısı 10–2.000 aralığında olmalı", () => {
    expect(errors(base({ maxResults: 5 }))).toHaveLength(1);
    expect(errors(base({ maxResults: 2500 }))).toHaveLength(1);
    expect(errors(base({ maxResults: 60 }))).toEqual([]);
  });
  it("kaynak seçilmezse yalnızca uyarı verir", () => {
    const issues = validateCriteria(base());
    expect(issues.some((i) => i.step === "kaynaklar" && i.severity === "warning")).toBe(true);
  });
});

describe("normalleştirme ve ayrıştırma", () => {
  it("tekrarlı terimleri ve konumları temizler", () => {
    const c = base({
      keywords: { any: [" Gıda ", "gida", "GIDA", ""], all: [], none: [] },
      locations: { scope: "selected", include: [{ cityCode: IST }, { cityCode: IST }], exclude: [] },
    });
    expect(c.keywords.any).toEqual(["Gıda"]);
    expect(c.locations.include).toHaveLength(1);
  });
  it("bozuk girdiyi reddeder, eksik alanları varsayılanla doldurur", () => {
    expect(parseCriteria({ maxResults: "çok" }).ok).toBe(false);
    const ok = parseCriteria({ industries: ["lojistik"] });
    expect(ok.ok && ok.criteria.website).toBe("any");
    expect(criteriaSchema.parse({}).version).toBe(1);
  });
});

describe("Türkçe özet", () => {
  it("bulunma eki ünlü uyumuna ve sertleşmeye uyar", () => {
    expect(["İstanbul", "Kocaeli", "Muş", "Kadıköy", "Ankara", "Iğdır", "Eskişehir", "Sinop"].map(trLocativeName)).toEqual([
      "İstanbul'da",
      "Kocaeli'de",
      "Muş'ta",
      "Kadıköy'de",
      "Ankara'da",
      "Iğdır'da",
      "Eskişehir'de",
      "Sinop'ta",
    ]);
  });
  it("listeleri Türkçe bağlaçla birleştirir", () => {
    expect(trJoin(["a"])).toBe("a");
    expect(trJoin(["a", "b", "c"])).toBe("a, b ve c");
    expect(trJoin(["a", "b"], "veya")).toBe("a veya b");
  });
  it("kriterlerden okunabilir özet üretir", () => {
    const c = base({
      locations: { scope: "selected", include: [{ cityCode: IST }, { cityCode: KOCAELI }], exclude: [] },
      employees: { min: 10, max: 100 },
      website: "has",
      contacts: { required: ["phone", "email"], mode: "any" },
      keywords: { any: [], all: [], none: ["komisyoncu"] },
    });
    const [first, ...rest] = summarizeCriteria(c);
    expect(first).toBe("İstanbul ve Kocaeli'de faaliyet gösteren, 10–100 çalışanlı, web sitesi olan lojistik ve taşımacılık alanındaki firmaları bul.");
    expect(rest.join(" ")).toContain("telefon veya e-posta bilgilerinden en az biri");
    expect(rest.join(" ")).toContain("Hariç tut: “komisyoncu” geçen firmalar.");
  });
  it("Tüm Türkiye seçiliyse bunu söyler", () => {
    expect(summarizeCriteria(base({ locations: { scope: "country", include: [], exclude: [] } }))[0]).toMatch(/^Türkiye genelinde/);
  });
});
