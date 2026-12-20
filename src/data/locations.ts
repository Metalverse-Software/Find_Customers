import raw from "./tr-locations.json";

/** Turkish provinces (il) with their districts (ilçe). See NOTICE.md for the source. */
export type Province = { code: string; name: string; districts: string[] };

export const PROVINCES: Province[] = raw as Province[];

const BY_CODE = new Map(PROVINCES.map((p) => [p.code, p]));

export function provinceByCode(code: string): Province | undefined {
  return BY_CODE.get(code);
}

export function isValidDistrict(code: string, district: string): boolean {
  return provinceByCode(code)?.districts.includes(district) ?? false;
}

/** A location in criteria: a whole province, or one district of it. */
export type LocationRef = { cityCode: string; district?: string };

export function locationLabel(ref: LocationRef): string {
  const p = provinceByCode(ref.cityCode);
  if (!p) return ref.district ?? ref.cityCode;
  return ref.district ? `${p.name} / ${ref.district}` : p.name;
}

export function sameLocation(a: LocationRef, b: LocationRef): boolean {
  return a.cityCode === b.cityCode && (a.district ?? null) === (b.district ?? null);
}

/** True when `inner` lies inside `outer` (same place, or a district of that province). */
export function locationContains(outer: LocationRef, inner: LocationRef): boolean {
  if (outer.cityCode !== inner.cityCode) return false;
  return !outer.district || outer.district === inner.district;
}
