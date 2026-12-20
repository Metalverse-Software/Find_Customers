// CSV reading for user uploads: encoding and delimiter detection, RFC 4180 quoting,
// automatic column mapping from Turkish/English headers, and row → company conversion.
// Pure functions, no I/O, safe in the browser (the upload form previews headers). Row → company: rows.ts.
import { trSearchKey } from "@/lib/tr/normalize";

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 20_000;

/** Decodes uploaded bytes: UTF-8 (with or without BOM), falling back to Windows-1254 (Turkish Excel). */
export function decodeCsv(bytes: Uint8Array): { text: string; encoding: "utf-8" | "windows-1254" } {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { text: text.replace(/^\uFEFF/, ""), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1254").decode(bytes), encoding: "windows-1254" };
  }
}

/** Picks the delimiter that splits the first lines most consistently. */
export function detectDelimiter(text: string): ";" | "," | "\t" {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best: ";" | "," | "\t" = ";";
  let bestScore = -1;
  for (const d of [";", ",", "\t"] as const) {
    const counts = lines.map((l) => splitLine(l, d).length);
    if (!counts.length || counts[0] < 2) continue;
    const consistent = counts.filter((c) => c === counts[0]).length;
    const score = consistent * 100 + counts[0];
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

function splitLine(line: string, d: string): string[] {
  return parseCsv(line, d)[0] ?? [];
}

/** RFC 4180 parser: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export const CSV_FIELDS = {
  name: "Firma adı",
  website: "Web sitesi",
  phone: "Telefon",
  email: "E-posta",
  address: "Adres",
  city: "İl",
  district: "İlçe",
  category: "Sektör / kategori",
  description: "Açıklama",
  employees: "Çalışan sayısı",
} as const;
export type CsvField = keyof typeof CSV_FIELDS;
export const isCsvField = (v: string): v is CsvField => v in CSV_FIELDS;

const SYNONYMS: Record<CsvField, string[]> = {
  name: ["firma", "firma adi", "firma unvani", "unvan", "sirket", "sirket adi", "isletme", "isletme adi", "company", "company name", "name", "ad"],
  website: ["web", "web sitesi", "website", "site", "internet sitesi", "url", "web adresi", "alan adi", "domain"],
  phone: ["telefon", "tel", "telefon 1", "telefon 2", "telefon no", "gsm", "phone", "telefon numarasi", "sabit telefon"],
  email: ["e posta", "eposta", "email", "e mail", "mail", "e posta 1", "e posta 2", "e posta 3", "e posta adresi"],
  address: ["adres", "acik adres", "address", "adres 1"],
  city: ["il", "sehir", "city", "province", "il adi"],
  district: ["ilce", "district", "semt", "ilce adi"],
  category: ["sektor", "kategori", "faaliyet", "faaliyet alani", "category", "industry", "sector", "is kolu"],
  description: ["aciklama", "tanitim", "hakkinda", "description", "not", "notlar"],
  employees: ["calisan", "calisan sayisi", "personel", "personel sayisi", "employees", "employee count"],
};

/** Suggested field for each column, from its header ("E-posta 2" → email). */
export function autoMapping(headers: string[]): (CsvField | "")[] {
  const used = new Set<CsvField>();
  return headers.map((h) => {
    const key = trSearchKey(h).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    for (const [field, words] of Object.entries(SYNONYMS) as [CsvField, string[]][]) {
      const multi = field === "phone" || field === "email";
      if (!multi && used.has(field)) continue;
      if (words.includes(key) || words.includes(key.replace(/ \d+$/, ""))) {
        used.add(field);
        return field;
      }
    }
    return "";
  });
}
