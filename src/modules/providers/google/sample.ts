// Sample Google Places responses, used only when no API key is set and sample mode is on.
// Every value is obviously fake: names start with "Örnek", websites use the reserved
// .example domain, phones use the unassigned +90 000 prefix. Records are stored as DEMO.
import { PROVINCES, provinceByCode } from "@/data/locations";
import { SECTORS } from "@/data/sectors";
import { hash, rng } from "../demo";
import type { PlacesResponse, PlaceResult } from "./types";

const SUFFIX = ["Ltd. Şti.", "A.Ş.", "", "San. Tic. Ltd. Şti."];
const PER_QUERY = 45; // 3 pages: 20 + 20 + 5, like a real Text Search that stops early

export type SampleSpec = { n: number; sector: number; cityCode: string; district: number };

/** Host name that carries everything the sample website needs to stay consistent with the place. */
export function sampleHost(s: SampleSpec): string {
  return `ornek-${String(s.n).padStart(3, "0")}-s${s.sector}-il${s.cityCode}-d${s.district}.example`;
}

export function parseSampleHost(host: string): SampleSpec | null {
  const m = /^ornek-(\d+)-s(\d+)-il(\d+)-d(\d+)\.example$/.exec(host);
  return m ? { n: Number(m[1]), sector: Number(m[2]), cityCode: m[3], district: Number(m[4]) } : null;
}

export function sampleName(s: SampleSpec): string {
  const sector = SECTORS[s.sector] ?? SECTORS[0];
  const word = sector.keywords[s.n % sector.keywords.length];
  return `Örnek ${word.charAt(0).toLocaleUpperCase("tr-TR")}${word.slice(1)} ${String(s.n).padStart(3, "0")} ${SUFFIX[s.n % SUFFIX.length]}`.trim();
}

/** Picks the sector index for a text query (falls back to a stable hash). */
function sectorFor(query: string): number {
  const q = query.toLocaleLowerCase("tr-TR");
  const i = SECTORS.findIndex((s) => s.keywords.some((k) => q.includes(k)) || q.includes(s.label.toLocaleLowerCase("tr-TR")));
  return i >= 0 ? i : hash(query) % SECTORS.length;
}

/** Province (and district) named in the query; otherwise a stable random province. */
function locationFor(query: string, r: () => number): { cityCode: string; district: number } {
  const q = query.toLocaleLowerCase("tr-TR");
  const p = PROVINCES.find((x) => q.includes(x.name.toLocaleLowerCase("tr-TR"))) ?? PROVINCES[Math.floor(r() * PROVINCES.length)];
  const named = p.districts.findIndex((d) => q.includes(d.toLocaleLowerCase("tr-TR")) && d !== p.name);
  return { cityCode: p.code, district: named >= 0 ? named : Math.floor(r() * p.districts.length) };
}

export function samplePlace(query: string, index: number): PlaceResult {
  const r = rng(hash(query) + index * 7919);
  const loc = locationFor(query, r);
  // Every 8th result is in another province, so location filtering can be seen working.
  if (index % 8 === 7) Object.assign(loc, { cityCode: "65", district: 0 });
  const spec: SampleSpec = { n: (hash(query) % 500) + index + 1, sector: index % 10 === 9 ? SECTORS.findIndex((s) => s.key === "restoran-kafe") : sectorFor(query), ...loc };
  const province = provinceByCode(spec.cityCode)!;
  const district = province.districts[spec.district] ?? province.districts[0];
  const n = String(spec.n).padStart(3, "0");
  const hasSite = index % 5 !== 4;
  return {
    // Carries the spec, so the live lookup can answer for this id like Google does.
    id: `ornek_place_${hash(query).toString(36)}_${index}_n${spec.n}_s${spec.sector}_il${spec.cityCode}_d${spec.district}`,
    displayName: { text: sampleName(spec), languageCode: "tr" },
    formattedAddress: `Örnek Mah. Deneme Sk. No:${(spec.n % 90) + 1}, ${district}/${province.name}`,
    addressComponents: [
      { longText: district, shortText: district, types: ["administrative_area_level_2", "political"] },
      { longText: province.name, shortText: province.name, types: ["administrative_area_level_1", "political"] },
      { longText: "Türkiye", shortText: "TR", types: ["country", "political"] },
    ],
    primaryTypeDisplayName: { text: `${(SECTORS[spec.sector] ?? SECTORS[0]).label} (örnek)`, languageCode: "tr" },
    types: ["point_of_interest", "establishment"],
    businessStatus: index % 13 === 12 ? "CLOSED_PERMANENTLY" : "OPERATIONAL",
    // Every 6th sample site has no secure connection.
    websiteUri: hasSite ? `${spec.n % 6 === 0 ? "http" : "https"}://${sampleHost(spec)}/` : undefined,
    ...sampleReviews(spec.n),
    nationalPhoneNumber: r() > 0.2 ? `0000 000 ${n.slice(0, 2)} ${n.slice(1)}` : undefined,
  };
}

/** Sample answer of a Place Details request. */
export function samplePlaceById(id: string): PlaceResult | null {
  const m = /_n(\d+)_s(\d+)_il(\d+)_d(\d+)$/.exec(id);
  const province = m && provinceByCode(m[3]);
  if (!m || !province) return null;
  const spec: SampleSpec = { n: Number(m[1]), sector: Number(m[2]), cityCode: m[3], district: Number(m[4]) };
  return { id, displayName: { text: sampleName(spec) }, formattedAddress: `Örnek Mah. Deneme Sk. No:${(spec.n % 90) + 1}, ${province.districts[spec.district] ?? province.districts[0]}/${province.name}` };
}

/** Mixed review profiles: recent, old and none, few and many. */
function sampleReviews(n: number): Pick<PlaceResult, "rating" | "userRatingCount" | "reviews"> {
  const count = [0, 3, 18, 64, 150, 900][n % 6];
  if (!count) return {};
  const newestDaysAgo = n % 5 === 0 ? 400 : 20 + (n % 90);
  return {
    rating: 3 + (n % 20) / 10,
    userRatingCount: count,
    reviews: Array.from({ length: Math.min(count, 5) }, (_, i) => ({ publishTime: new Date(Date.now() - (newestDaysAgo + i * 45) * 86_400_000).toISOString() })),
  };
}

/** A sample Text Search page for `query`. Page tokens are "sample:<offset>". */
export function samplePlacesResponse(query: string, pageToken: string | null, pageSize = 20): PlacesResponse {
  const offset = pageToken ? Number(pageToken.split(":")[1]) || 0 : 0;
  const end = Math.min(offset + pageSize, PER_QUERY);
  const places = Array.from({ length: Math.max(0, end - offset) }, (_, i) => samplePlace(query, offset + i));
  return { places, nextPageToken: end < PER_QUERY ? `sample:${end}` : undefined };
}
