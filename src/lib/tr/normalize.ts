/**
 * Turkish-aware text helpers.
 *
 * JavaScript's default toLowerCase() maps "I" to "i" and "İ" to "i̇" (i + combining dot),
 * both wrong for Turkish. These helpers always use the tr-TR locale, and provide an
 * accent-folded form so users can search without Turkish characters ("sisli" → "Şişli").
 *
 * The SQL function tr_normalize() in drizzle/0001_turkish_search.sql must produce exactly
 * the same output as trSearchKey(); tests/integration/tr-normalize.test.ts checks this.
 */

const FOLD_MAP: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

/** Lowercase using Turkish rules: İ→i, I→ı. */
export function trLower(value: string): string {
  return value.toLocaleLowerCase("tr-TR");
}

/** Uppercase using Turkish rules: i→İ, ı→I. */
export function trUpper(value: string): string {
  return value.toLocaleUpperCase("tr-TR");
}

/** Lowercase, then fold Turkish and circumflex letters to ASCII. */
export function trFold(value: string): string {
  return trLower(value.normalize("NFC")).replace(/[çğıöşüâîû]/g, (ch) => FOLD_MAP[ch] ?? ch);
}

/**
 * Search key: folded, punctuation turned into spaces, whitespace collapsed.
 * "Şişli / İSTANBUL" → "sisli istanbul"
 */
export function trSearchKey(value: string | null | undefined): string {
  if (!value) return "";
  return trFold(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** True when every word of the query appears (as a prefix of a word) in the text. */
export function trMatches(text: string | null | undefined, query: string): boolean {
  const q = trSearchKey(query);
  if (!q) return true;
  const words = trSearchKey(text).split(" ");
  return q.split(" ").every((part) => words.some((w) => w.startsWith(part)));
}

// Legal-form suffixes removed before comparing company names (dedupe, matching).
// Order matters: longer phrases first.
const LEGAL_SUFFIXES = [
  "sanayi ve ticaret anonim sirketi",
  "sanayi ve ticaret limited sirketi",
  "sanayi ve ticaret ltd sti",
  "sanayi ve ticaret as",
  "san ve tic ltd sti",
  "san ve tic as",
  "san tic ltd sti",
  "san tic as",
  "anonim sirketi",
  "limited sirketi",
  "ltd sti",
  "ltd",
  "as",
  "sti",
  "ve ticaret",
  "ticaret",
  "sanayi",
  "san",
  "tic",
  "ve",
];

/**
 * Normalized company name for duplicate detection.
 * "Gebze Depo ve Dağıtım San. ve Tic. A.Ş." → "gebze depo ve dagitim"
 */
export function normalizeCompanyName(name: string | null | undefined): string {
  // Join dotted abbreviations first so "A.Ş." becomes "as", not "a s".
  let key = trSearchKey((name ?? "").replace(/\.(?=\S)/g, ""));
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of LEGAL_SUFFIXES) {
      if (key === suffix) continue;
      if (key.endsWith(" " + suffix)) {
        key = key.slice(0, -(suffix.length + 1)).trim();
        changed = true;
      }
    }
  }
  return key;
}

const collator = new Intl.Collator("tr-TR", { sensitivity: "base", numeric: true });

/** Compare function that sorts by the Turkish alphabet (Ç after C, İ after I, Ş after S...). */
export function trCompare(a: string, b: string): number {
  return collator.compare(a, b);
}
