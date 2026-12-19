/** Turkish display formats: 19.12.2026, 1.250, ₺12.500,00. */

const dateFmt = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});
const numberFmt = new Intl.NumberFormat("tr-TR");
const tryFmt = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });

export const formatDate = (d: Date | string | number) => dateFmt.format(new Date(d));
export const formatDateTime = (d: Date | string | number) => dateTimeFmt.format(new Date(d));
export const formatNumber = (n: number) => numberFmt.format(n);
export const formatTRY = (n: number) => tryFmt.format(n);

/**
 * Turkish locative suffix after a number, with the apostrophe: 1'de, 3'te, 6'da, 10'da, 40'ta.
 * Vowel harmony and consonant hardening follow how the number is read aloud.
 */
export function withLocative(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  let suffix: string;
  if (abs === 0) suffix = "da"; // sıfır
  else if (abs % 10 !== 0) suffix = ["de", "de", "te", "te", "te", "da", "de", "de", "da"][(abs % 10) - 1];
  else if (abs % 100 !== 0) suffix = { 10: "da", 20: "de", 30: "da", 40: "ta", 50: "de", 60: "ta", 70: "te", 80: "de", 90: "da" }[abs % 100]!;
  else if (abs % 1000 !== 0) suffix = "de"; // yüz
  else suffix = abs % 1_000_000 === 0 ? "da" : "de"; // milyon / bin
  return `${n}'${suffix}`;
}
