import { describe, expect, it } from "vitest";
import { autoMapping, decodeCsv, detectDelimiter, parseCsv } from "@/modules/csv/parse";
import { rowToCompany } from "@/modules/csv/rows";

describe("decodeCsv", () => {
  it("UTF-8 BOM'u atar", () => {
    const bytes = new TextEncoder().encode("\uFEFFFirma;İl\nŞahin;Muğla");
    expect(decodeCsv(bytes)).toEqual({ text: "Firma;İl\nŞahin;Muğla", encoding: "utf-8" });
  });
  it("UTF-8 olmayan dosyayı Windows-1254 (Türkçe) olarak okur", () => {
    // "Şahin Gıda" in Windows-1254: Ş=0xDE, ı=0xFD
    const bytes = new Uint8Array([0xde, 0x61, 0x68, 0x69, 0x6e, 0x20, 0x47, 0xfd, 0x64, 0x61]);
    expect(decodeCsv(bytes)).toEqual({ text: "Şahin Gıda", encoding: "windows-1254" });
  });
});

describe("detectDelimiter / parseCsv", () => {
  it("ayırıcıyı bulur", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe(",");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    // Commas inside a ;-separated file do not confuse it
    expect(detectDelimiter("Firma;Adres\nA;Atatürk Cad. No: 5, Kat 2\nB;İnönü Sok., No 3")).toBe(";");
  });
  it("tırnaklı alanları, çift tırnakları ve alan içi satır sonlarını okur; boş satırları atlar", () => {
    const rows = parseCsv('Firma;Not\r\n"Öz ""Usta"" Ltd.";"iki\nsatır"\r\n\r\nB;\r\n', ";");
    expect(rows).toEqual([
      ["Firma", "Not"],
      ['Öz "Usta" Ltd.', "iki\nsatır"],
      ["B", ""],
    ]);
  });
});

describe("autoMapping", () => {
  it("Türkçe ve İngilizce başlıkları alanlara eşler (aksansız ve numaralı başlıklar dahil)", () => {
    expect(autoMapping(["Firma Ünvanı", "Web Sitesi", "Telefon 1", "Telefon 2", "E-posta 1", "E-Posta 2", "Şehir", "İlçe", "Açık Adres", "Sektör", "Bilinmeyen"])).toEqual([
      "name",
      "website",
      "phone",
      "phone",
      "email",
      "email",
      "city",
      "district",
      "address",
      "category",
      "",
    ]);
    expect(autoMapping(["Company Name", "Email", "City"])).toEqual(["name", "email", "city"]);
  });
  it("tekil alanları bir kez eşler", () => {
    expect(autoMapping(["Firma", "Firma Adı"])).toEqual(["name", ""]);
  });
});

describe("rowToCompany", () => {
  const map = autoMapping(["Firma", "Web", "Telefon", "E-posta", "İl", "İlçe", "Adres", "Sektör", "Çalışan"]);

  it("satırı normalleştirir; kişisel e-postaları KVKK gereği almaz", () => {
    const r = rowToCompany(
      ["  Kuzey Lojistik A.Ş. ", "kuzeylojistik.com.tr", "0212 555 12 34 / 0 (532) 111 22 33", "info@kuzeylojistik.com.tr, ahmet.yilmaz@kuzeylojistik.com.tr", "istanbul", "KADIKÖY", "Moda Cad. 1", "Lojistik; Depolama", "45 kişi"],
      map,
    );
    expect("company" in r).toBe(true);
    if (!("company" in r)) return;
    expect(r.company).toMatchObject({
      name: "Kuzey Lojistik A.Ş.",
      website: "https://kuzeylojistik.com.tr",
      emails: ["info@kuzeylojistik.com.tr"],
      location: { cityCode: "34", district: "Kadıköy" },
      categories: ["Lojistik", "Depolama"],
      employees: 45,
    });
    expect(r.company.phones).toHaveLength(2);
    expect(r.droppedEmails).toBe(1);
  });

  it("il kodunu ve adresteki il adını tanır", () => {
    const byCode = rowToCompany(["A", "", "", "", "35", "", "", "", ""], map);
    expect("company" in byCode && byCode.company.location).toEqual({ cityCode: "35" });
    const byAddress = rowToCompany(["B", "", "", "", "", "", "Kızılay Mah. Çankaya Ankara", "", ""], map);
    expect("company" in byAddress && byAddress.company.location).toEqual({ cityCode: "06", district: "Çankaya" });
  });

  it("adı olmayan satırı atlar, geçersiz değerleri boş bırakır", () => {
    expect(rowToCompany(["", "x.com", "", "", "", "", "", "", ""], map)).toEqual({ skip: "no_name" });
    const r = rowToCompany(["C", "yok", "123", "e-posta yok", "Atlantis", "", "", "", "çok"], map);
    expect("company" in r && r.company).toMatchObject({ website: null, phones: [], emails: [], location: null, employees: null });
  });
});
