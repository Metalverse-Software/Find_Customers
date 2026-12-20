// Converts one mapped CSV row into a CandidateCompany. Pure; unit-tested.
import { PROVINCES } from "@/data/locations";
import { trSearchKey } from "@/lib/tr/normalize";
import { isRoleEmail, locationFromText, normalizeTrPhone } from "@/modules/providers/website/extract";
import type { CandidateCompany } from "@/modules/search/match";
import type { CsvField } from "./parse";

function provinceFrom(value: string): string | null {
  const v = value.trim();
  if (/^\d{1,2}$/.test(v)) {
    const code = v.padStart(2, "0");
    return PROVINCES.some((p) => p.code === code) ? code : null;
  }
  const key = trSearchKey(v);
  return PROVINCES.find((p) => trSearchKey(p.name) === key)?.code ?? null;
}

export type RowResult = { company: CandidateCompany; droppedEmails: number } | { skip: "no_name" };

/** Builds a company from one CSV row using the column → field mapping. Missing values stay empty. */
export function rowToCompany(cells: string[], mapping: (CsvField | "")[]): RowResult {
  const get = (f: CsvField) => mapping.flatMap((m, i) => (m === f ? [(cells[i] ?? "").trim()] : [])).filter(Boolean);
  const name = get("name")[0]?.slice(0, 200);
  if (!name) return { skip: "no_name" };

  const phones = [...new Set(get("phone").flatMap((v) => v.split(/[,/|]| - /)).map((p) => normalizeTrPhone(p)).filter((p): p is string => Boolean(p)))].slice(0, 5);
  const allEmails = [...new Set(get("email").flatMap((v) => v.split(/[,;\s]+/)).map((e) => e.toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e)))];
  // KVKK: only role addresses (info@, satis@ …) are kept; person-like addresses are dropped.
  const emails = allEmails.filter(isRoleEmail).slice(0, 5);
  let website: string | null = get("website")[0] ?? null;
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website) {
    try {
      const u = new URL(website);
      website = u.hostname.includes(".") ? `${u.protocol}//${u.hostname}${u.pathname === "/" ? "" : u.pathname}` : null;
    } catch {
      website = null;
    }
  }
  const address = get("address")[0]?.slice(0, 400) ?? null;
  let cityCode = get("city")[0] ? provinceFrom(get("city")[0]) : null;
  let district: string | undefined;
  const districtRaw = get("district")[0];
  if (cityCode && districtRaw) {
    district = PROVINCES.find((p) => p.code === cityCode)?.districts.find((d) => trSearchKey(d) === trSearchKey(districtRaw));
  }
  if (!cityCode && address) {
    const loc = locationFromText(address);
    if (loc) {
      cityCode = loc.cityCode;
      district = loc.district;
    }
  }
  const employeesRaw = get("employees")[0]?.replace(/\D/g, "");
  const employees = employeesRaw ? Number.parseInt(employeesRaw, 10) : null;
  return {
    company: {
      name,
      website,
      phones,
      emails,
      address,
      location: cityCode ? { cityCode, ...(district ? { district } : {}) } : null,
      categories: get("category").flatMap((c) => c.split(/[,;|]/)).map((c) => c.trim()).filter(Boolean).slice(0, 10),
      description: get("description")[0]?.slice(0, 1000) ?? null,
      employees: employees && employees > 0 && employees < 1_000_000 ? employees : null,
    },
    droppedEmails: allEmails.length - emails.length,
  };
}
