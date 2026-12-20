import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { safeText, toCsv, toXlsx } from "@/modules/exports/format";

describe("safeText (CSV/formül enjeksiyonu)", () => {
  it("formül gibi başlayan hücrelerin başına kesme işareti koyar", () => {
    expect(safeText("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(safeText("+90 212 555 00 00")).toBe("'+90 212 555 00 00");
    expect(safeText("-5")).toBe("'-5");
    expect(safeText("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(safeText("Çağrı Lojistik")).toBe("Çağrı Lojistik");
  });
});

describe("toCsv", () => {
  const csv = (rows: (string | number | null)[][]) => new TextDecoder().decode(toCsv({ headers: ["Firma", "Puan", "Adres"], rows }));

  it("UTF-8 BOM, noktalı virgül ve CRLF kullanır; Türkçe karakterleri korur", () => {
    const bytes = toCsv({ headers: ["Firma", "İl"], rows: [["Şeker Gıda", "İzmir"]] });
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe("\uFEFFFirma;İl\r\nŞeker Gıda;İzmir\r\n");
  });

  it("ayırıcı, tırnak ve satır sonu içeren hücreleri tırnaklar; ondalıkta virgül kullanır", () => {
    const out = csv([['Öz "Usta"; Ltd.', 7.5, "Atatürk Cad.\nNo: 5"]]);
    expect(out).toContain('"Öz ""Usta""; Ltd.";7,5;"Atatürk Cad.\nNo: 5"');
  });

  it("boş değerleri boş bırakır", () => {
    expect(csv([["A", null, null]])).toContain("\r\nA;;\r\n");
  });
});

describe("toXlsx", () => {
  it("açılabilir bir Excel paketi üretir (başlık, satırlar, filtre)", () => {
    const bytes = toXlsx({ headers: ["Firma", "Puan"], rows: [["Çağrı & Ortakları <A.Ş.>", 82], ["=kötü", null]] });
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml"]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("Çağrı &amp; Ortakları &lt;A.Ş.&gt;");
    expect(sheet).toContain("<v>82</v>");
    expect(sheet).toContain("'=kötü");
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>');
    expect(sheet).toContain('state="frozen"');
  });
});
