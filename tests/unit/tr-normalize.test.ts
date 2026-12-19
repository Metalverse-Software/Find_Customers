import { describe, expect, it } from "vitest";
import {
  normalizeCompanyName,
  trCompare,
  trFold,
  trLower,
  trMatches,
  trSearchKey,
  trUpper,
} from "@/lib/tr/normalize";
import { formatDate, formatNumber } from "@/lib/tr/format";

describe("Turkish case mapping", () => {
  it("lowercases dotted and dotless I correctly", () => {
    expect(trLower("İSTANBUL")).toBe("istanbul");
    expect(trLower("ISPARTA")).toBe("ısparta");
    expect(trLower("IĞDIR")).toBe("ığdır");
  });
  it("uppercases i and ı correctly", () => {
    expect(trUpper("istanbul")).toBe("İSTANBUL");
    expect(trUpper("ılıca")).toBe("ILICA");
  });
});

describe("trFold / trSearchKey", () => {
  it("folds Turkish letters to ASCII", () => {
    expect(trFold("Çağrı Şişli Gümüşhane Ödemiş")).toBe("cagri sisli gumushane odemis");
  });
  it("makes İstanbul and istanbul and ISTANBUL equal", () => {
    expect(trSearchKey("İstanbul")).toBe("istanbul");
    expect(trSearchKey("ISTANBUL")).toBe("istanbul");
    expect(trSearchKey("istanbul")).toBe("istanbul");
  });
  it("turns punctuation into single spaces", () => {
    expect(trSearchKey("  Şişli / İSTANBUL -- Merkez ")).toBe("sisli istanbul merkez");
  });
  it("handles decomposed input (NFD)", () => {
    expect(trSearchKey("S\u0327is\u0327li")).toBe("sisli");
  });
  it("returns empty string for empty input", () => {
    expect(trSearchKey(null)).toBe("");
    expect(trSearchKey(undefined)).toBe("");
  });
});

describe("trMatches", () => {
  it("matches without Turkish characters", () => {
    expect(trMatches("Çayırova Antrepo A.Ş.", "cayirova")).toBe(true);
    expect(trMatches("Şirket Lojistik", "sirket loj")).toBe(true);
  });
  it("requires every query word", () => {
    expect(trMatches("Gebze Depo", "gebze izmit")).toBe(false);
  });
  it("matches everything for an empty query", () => {
    expect(trMatches("x", "  ")).toBe(true);
  });
});

describe("normalizeCompanyName", () => {
  it("removes legal suffixes", () => {
    expect(normalizeCompanyName("Gebze Depo ve Dağıtım San. ve Tic. A.Ş.")).toBe("gebze depo ve dagitim");
    expect(normalizeCompanyName("Marmara Hat Lojistik Ltd. Şti.")).toBe("marmara hat lojistik");
    expect(normalizeCompanyName("ABC LİMİTED ŞİRKETİ")).toBe("abc");
  });
  it("treats spelling variants as equal", () => {
    expect(normalizeCompanyName("Çayırova Antrepo Anonim Şirketi")).toBe(normalizeCompanyName("CAYIROVA ANTREPO A.Ş."));
  });
  it("does not strip a name down to nothing", () => {
    expect(normalizeCompanyName("AS")).toBe("as");
  });
});

describe("trCompare", () => {
  it("sorts by the Turkish alphabet", () => {
    const sorted = ["Şile", "Sarıyer", "Çorlu", "Cide", "İzmit", "Isparta", "Üsküdar", "Uşak"].sort(trCompare);
    expect(sorted).toEqual(["Cide", "Çorlu", "Isparta", "İzmit", "Sarıyer", "Şile", "Uşak", "Üsküdar"]);
  });
});

describe("Turkish formats", () => {
  it("formats dates and numbers", () => {
    expect(formatDate(new Date("2026-12-19T12:00:00Z"))).toBe("19.12.2026");
    expect(formatNumber(1250)).toBe("1.250");
  });
});
