import { describe, expect, it } from "vitest";
import { activeFilterCount, leadsHref, parseLeadFilters } from "@/modules/leads/filters";
import { completeness } from "@/modules/leads/status";

describe("Potansiyel Müşteriler filtreleri", () => {
  it("geçerli değerleri alır, geçersizleri yok sayar", () => {
    const f = parseLeadFilters({ q: "  Çağrı ", il: "34", durum: "qualified", bant: "strong", sektor: "lojistik", veri: "demo", sirala: "ad", sayfa: "3" });
    expect(f).toMatchObject({ q: "Çağrı", il: "34", durum: "qualified", bant: "strong", sektor: "lojistik", veri: "demo", sirala: "ad", sayfa: 3 });
    const bad = parseLeadFilters({ il: "99", durum: "silindi", bant: "x", sektor: "yok", sinyal: "x", veri: "hepsi", sirala: "drop table", sayfa: "-2", etiket: "1; DROP", liste: "abc" });
    expect(bad).toMatchObject({ il: null, durum: null, bant: null, sektor: null, veri: null, sinyal: null, sirala: "firsat", sayfa: 1, etiket: null, liste: null });
  });

  it("dizi gelen parametrede ilk değeri kullanır ve aramayı 100 karakterle sınırlar", () => {
    const f = parseLeadFilters({ il: ["06", "34"], q: "a".repeat(300) });
    expect(f.il).toBe("06");
    expect(f.q).toHaveLength(100);
  });

  it("varsayılanları bağlantıya yazmaz", () => {
    expect(leadsHref(parseLeadFilters({}))).toBe("/musteriler");
    expect(leadsHref({ ...parseLeadFilters({ q: "kargo" }), sayfa: 2 })).toBe("/musteriler?q=kargo&sayfa=2");
    expect(activeFilterCount(parseLeadFilters({ q: "x", il: "34", sirala: "ad" }))).toBe(2);
  });

  it("veri bütünlüğü oranını hesaplar", () => {
    expect(completeness({ address: null, cityCode: null, website: null, phones: [], emails: [], categories: [] })).toBe(0);
    expect(completeness({ address: "a", cityCode: "34", website: "w", phones: ["1"], emails: ["e"], categories: ["c"] })).toBe(100);
    expect(completeness({ address: "a", cityCode: "34", website: null, phones: [], emails: [], categories: ["c"] })).toBe(50);
  });
});
