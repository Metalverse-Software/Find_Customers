import { describe, expect, it } from "vitest";
import { sanitizeRetention, RETENTION_DEFAULTS } from "@/modules/compliance/labels";
import { companyKeys, isSuppressed, suppressionKey } from "@/modules/compliance/suppression";

describe("suppressionKey", () => {
  it("değerleri karşılaştırılabilir anahtara çevirir", () => {
    expect(suppressionKey("domain", "https://www.Ornek.com.tr/iletisim")).toBe("ornek.com.tr");
    expect(suppressionKey("email", " Info@Ornek.com.tr ")).toBe("info@ornek.com.tr");
    expect(suppressionKey("phone", "+90 (212) 555 00 11")).toBe("2125550011");
    expect(suppressionKey("phone", "0212 555 00 11")).toBe("2125550011");
    expect(suppressionKey("name_city", "ÇAĞRI Lojistik A.Ş.", "34")).toBe(suppressionKey("name_city", "Cagri Lojistik", "34"));
  });
  it("kullanılamayan değerler için null döner", () => {
    expect(suppressionKey("email", "değil")).toBeNull();
    expect(suppressionKey("phone", "123")).toBeNull();
    expect(suppressionKey("name_city", "Firma", null)).toBeNull();
    expect(suppressionKey("domain", "  ")).toBeNull();
    expect(suppressionKey("domain", "satis@ornek.com.tr")).toBeNull();
  });
});

describe("isSuppressed", () => {
  const company = { name: "Kuzey Lojistik Ltd. Şti.", website: "https://kuzey.com.tr", emails: ["satis@kuzey.com.tr"], phones: ["+90 216 555 10 20"], cityCode: "34" };
  it("firmanın her iletişim noktası için anahtar üretir", () => {
    expect(companyKeys(company).map((k) => k.kind)).toEqual(["domain", "email", "phone", "name_city"]);
  });
  it("herhangi bir anahtar listedeyse engellenir", () => {
    expect(isSuppressed(new Set(), company)).toBe(false);
    expect(isSuppressed(new Set(["phone:2165551020"]), company)).toBe(true);
    expect(isSuppressed(new Set(["domain:kuzey.com.tr"]), { ...company, website: "http://www.kuzey.com.tr/" })).toBe(true);
    expect(isSuppressed(new Set(["domain:baska.com"]), company)).toBe(false);
  });
});

describe("sanitizeRetention", () => {
  it("değerleri izin verilen aralığa çeker, geçersizlerde varsayılanı kullanır", () => {
    expect(sanitizeRetention({ rejectedRecordDays: "1", runEventDays: "99999", exportLogDays: "abc", csvImportDays: "60" })).toEqual({
      rejectedRecordDays: 7,
      runEventDays: 1825,
      exportLogDays: RETENTION_DEFAULTS.exportLogDays,
      csvImportDays: 60,
    });
  });
});
