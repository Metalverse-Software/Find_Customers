import { describe, expect, it } from "vitest";
import { canonicalFrom, mergeCompany, websiteDomain } from "@/modules/leads/import";

describe("web sitesi alan adı", () => {
  it("alan adını sadeleştirir", () => {
    expect(websiteDomain("https://www.Ornek.com.tr/iletisim")).toBe("ornek.com.tr");
    expect(websiteDomain("ornek.com.tr")).toBe("ornek.com.tr");
    expect(websiteDomain("http://sub.ornek.example:8080/a")).toBe("sub.ornek.example");
    expect(websiteDomain("")).toBeNull();
    expect(websiteDomain(null)).toBeNull();
    expect(websiteDomain("http://")).toBeNull();
  });
});

describe("firma birleştirme", () => {
  const base = {
    ...canonicalFrom({
      name: "Çağrı Nakliyat Ltd. Şti.",
      website: "https://cagri.example",
      location: { cityCode: "34", district: "Kadıköy" },
      phones: ["0212 000 00 01"],
      emails: ["info@cagri.example"],
    }),
    conflicts: [] as string[],
  };

  it("boş alanları doldurur, listeleri tekrarsız birleştirir", () => {
    const { values, conflicts } = mergeCompany(
      base,
      canonicalFrom({ name: "ÇAĞRI NAKLİYAT LTD ŞTİ", address: "Moda Cad. 5", phones: ["+90 212 000 00 01", "+90 216 000 00 02"], emails: ["INFO@cagri.example", "satis@cagri.example"] }),
    );
    expect(values.address).toBe("Moda Cad. 5");
    expect(values.phones).toEqual(["0212 000 00 01", "+90 216 000 00 02"]);
    expect(values.emails).toEqual(["info@cagri.example", "satis@cagri.example"]);
    expect(conflicts).toEqual([]);
  });

  it("farklı tek değerli alanı üzerine yazmaz, çakışma olarak işaretler", () => {
    const { values, conflicts } = mergeCompany(
      base,
      canonicalFrom({ name: "Çağrı Taşımacılık", website: "https://baska.example", location: { cityCode: "06", district: "Çankaya" } }),
    );
    expect(values.website).toBeUndefined();
    expect(values.cityCode).toBeUndefined();
    expect(conflicts.sort()).toEqual(["location", "name", "website"]);
  });

  it("aynı alan adının farklı yazımı çakışma sayılmaz", () => {
    const { conflicts } = mergeCompany(base, canonicalFrom({ name: base.name, website: "http://www.cagri.example/hakkimizda" }));
    expect(conflicts).toEqual([]);
  });

  it("ilçe boşsa tamamlar", () => {
    const noDistrict = { ...base, district: null };
    const { values } = mergeCompany(noDistrict, canonicalFrom({ name: base.name, location: { cityCode: "34", district: "Kadıköy" } }));
    expect(values.district).toBe("Kadıköy");
  });
});
