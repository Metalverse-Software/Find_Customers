import { locationContains, type LocationRef } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { trMatches, trSearchKey } from "@/lib/tr/normalize";
import { activeGroups, type ContactChannel, type LegalType, type SearchCriteria } from "./criteria";

/**
 * A company as seen by the matcher. Every field is optional: sources return different
 * subsets, and a missing value means "unknown", never "no".
 */
export type CandidateCompany = {
  name: string;
  /** Canonical sector keys, when a source maps them. */
  sectors?: string[] | null;
  /** Free-text categories from the source (e.g. "Nakliye firması"). */
  categories?: string[] | null;
  description?: string | null;
  location?: LocationRef | null;
  website?: string | null;
  phones?: string[] | null;
  emails?: string[] | null;
  address?: string | null;
  employees?: number | null;
  legalType?: LegalType | null;
  audience?: "b2b" | "b2c" | "both" | null;
};

export type GroupResult = "match" | "fail" | "unknown";

export type MatchResult = {
  /** True when the company passes the hard rules and the AND/OR logic. */
  matched: boolean;
  /** Set when a hard rule (location, exclusion) rejected the company. */
  rejectedBy: "location" | "excludedLocation" | "excludedKeyword" | "excludedName" | null;
  groups: Record<string, GroupResult>;
  matchedCount: number;
  unknownCount: number;
};

function searchableText(c: CandidateCompany): string {
  return [c.name, ...(c.categories ?? []), c.description ?? ""].join(" ");
}

/** Phrase match on Turkish search keys: "kargo acentesi" matches "Kargo Acentesi Ltd". */
function containsPhrase(text: string, phrase: string): boolean {
  const t = ` ${trSearchKey(text)} `;
  const p = trSearchKey(phrase);
  return p.length > 0 && t.includes(` ${p}`);
}

function hasContact(c: CandidateCompany, ch: ContactChannel): boolean | null {
  const values = { phone: c.phones, email: c.emails, website: c.website ? [c.website] : null, address: c.address ? [c.address] : null }[ch];
  if (values === null || values === undefined) return null;
  return values.length > 0;
}

function industryGroup(criteria: SearchCriteria, c: CandidateCompany): GroupResult {
  if (c.sectors?.some((s) => criteria.industries.includes(s))) return "match";
  const text = searchableText(c);
  const terms = [
    ...criteria.industries.flatMap((k) => sectorByKey(k)?.keywords ?? []),
    ...criteria.customIndustries,
  ];
  if (terms.some((t) => containsPhrase(text, t) || trMatches(text, t))) return "match";
  // Without sectors, categories or description we cannot tell.
  return c.sectors?.length || c.categories?.length || c.description ? "fail" : "unknown";
}

function rangeGroup(value: number | null | undefined, min: number | null, max: number | null): GroupResult {
  if (value === null || value === undefined) return "unknown";
  if (min !== null && value < min) return "fail";
  if (max !== null && value > max) return "fail";
  return "match";
}

function contactsGroup(criteria: SearchCriteria, c: CandidateCompany): GroupResult {
  const results = criteria.contacts.required.map((ch) => hasContact(c, ch));
  if (criteria.contacts.mode === "all") {
    if (results.some((r) => r === false)) return "fail";
    return results.every((r) => r === true) ? "match" : "unknown";
  }
  if (results.some((r) => r === true)) return "match";
  return results.every((r) => r === false) ? "fail" : "unknown";
}

function evaluateGroup(group: string, criteria: SearchCriteria, c: CandidateCompany): GroupResult {
  const text = searchableText(c);
  switch (group) {
    case "industry":
      return industryGroup(criteria, c);
    case "keywordsAny":
      return criteria.keywords.any.some((k) => containsPhrase(text, k)) ? "match" : "fail";
    case "keywordsAll":
      return criteria.keywords.all.every((k) => containsPhrase(text, k)) ? "match" : "fail";
    case "nameContains":
      return criteria.companyName.contains.some((k) => containsPhrase(c.name, k)) ? "match" : "fail";
    case "website":
      if (c.website === undefined) return "unknown";
      return (criteria.website === "has") === Boolean(c.website) ? "match" : "fail";
    case "employees":
      return rangeGroup(c.employees, criteria.employees.min, criteria.employees.max);
    case "legalType":
      if (!c.legalType) return "unknown";
      return criteria.legalTypes.includes(c.legalType) ? "match" : "fail";
    case "audience":
      if (!c.audience) return "unknown";
      if (criteria.audience === "both") return c.audience === "both" ? "match" : "fail";
      return c.audience === criteria.audience || c.audience === "both" ? "match" : "fail";
    case "contacts":
      return contactsGroup(criteria, c);
    default:
      return "unknown";
  }
}

/**
 * Applies criteria to one company.
 *
 * Hard rules always apply: the company must be inside a selected location (when known) and
 * must not hit any exclusion. Then the criteria groups are combined:
 *  - mode "all": every group must match; an unknown value does not reject the company
 *    (it is kept and flagged so the user can review it), a clear mismatch does.
 *  - mode "any": at least `minGroups` groups must match.
 */
export function matchCompany(criteria: SearchCriteria, company: CandidateCompany): MatchResult {
  const groups: Record<string, GroupResult> = {};
  const result = (matched: boolean, rejectedBy: MatchResult["rejectedBy"]): MatchResult => {
    const values = Object.values(groups);
    return {
      matched,
      rejectedBy,
      groups,
      matchedCount: values.filter((v) => v === "match").length,
      unknownCount: values.filter((v) => v === "unknown").length,
    };
  };

  const loc = company.location;
  if (loc) {
    if (criteria.locations.scope === "selected" && criteria.locations.include.length && !criteria.locations.include.some((inc) => locationContains(inc, loc))) {
      return result(false, "location");
    }
    if (criteria.locations.exclude.some((ex) => locationContains(ex, loc))) return result(false, "excludedLocation");
  }
  const text = searchableText(company);
  if (criteria.keywords.none.some((k) => containsPhrase(text, k))) return result(false, "excludedKeyword");
  if (criteria.companyName.excludes.some((k) => containsPhrase(company.name, k))) return result(false, "excludedName");

  for (const g of activeGroups(criteria)) groups[g] = evaluateGroup(g, criteria, company);
  const values = Object.values(groups);
  if (values.length === 0) return result(true, null);

  if (criteria.match.mode === "all") return result(!values.includes("fail"), null);
  const matchedCount = values.filter((v) => v === "match").length;
  return result(matchedCount >= Math.min(criteria.match.minGroups, values.length), null);
}
