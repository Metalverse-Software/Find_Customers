import { z } from "zod";
import { isValidDistrict, locationContains, provinceByCode, sameLocation, type LocationRef } from "@/data/locations";
import { sectorByKey } from "@/data/sectors";
import { trSearchKey } from "@/lib/tr/normalize";

/**
 * Canonical search criteria (version 1). Stored as JSON on a search profile and handed to
 * every data source adapter. Keep it provider-neutral: adapters translate what they support
 * and report what they cannot filter on.
 */

export const CRITERIA_VERSION = 1;

export const CONTACT_CHANNELS = ["phone", "email", "website", "address"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const SOURCE_IDS = ["demo", "google_places", "websites", "csv"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

export const LEGAL_TYPES = ["as", "ltd", "sahis", "kooperatif", "diger"] as const;
export type LegalType = (typeof LEGAL_TYPES)[number];

const term = z.string().trim().min(1).max(60);
const terms = z.array(term).max(30).default([]);

const locationRef = z.object({
  cityCode: z.string().regex(/^\d{2}$/),
  district: z.string().trim().min(1).max(60).optional(),
});

export const criteriaSchema = z.object({
  version: z.literal(CRITERIA_VERSION).default(CRITERIA_VERSION),
  industries: z.array(z.string().max(40)).max(40).default([]),
  customIndustries: terms,
  audience: z.enum(["any", "b2b", "b2c", "both"]).default("any"),
  legalTypes: z.array(z.enum(LEGAL_TYPES)).max(LEGAL_TYPES.length).default([]),
  locations: z
    .object({
      scope: z.enum(["country", "selected"]).default("selected"),
      include: z.array(locationRef).max(100).default([]),
      exclude: z.array(locationRef).max(100).default([]),
    })
    .default({ scope: "selected", include: [], exclude: [] }),
  employees: z
    .object({
      min: z.number().int().min(0).max(1_000_000).nullable().default(null),
      max: z.number().int().min(0).max(1_000_000).nullable().default(null),
    })
    .default({ min: null, max: null }),
  keywords: z
    .object({
      /** Business keywords: at least one must appear (name, categories or description). */
      any: terms,
      /** Every one of these must appear. */
      all: terms,
      /** None of these may appear. */
      none: terms,
    })
    .default({ any: [], all: [], none: [] }),
  companyName: z.object({ contains: terms, excludes: terms }).default({ contains: [], excludes: [] }),
  website: z.enum(["any", "has", "none"]).default("any"),
  contacts: z
    .object({
      required: z.array(z.enum(CONTACT_CHANNELS)).max(CONTACT_CHANNELS.length).default([]),
      mode: z.enum(["all", "any"]).default("any"),
    })
    .default({ required: [], mode: "any" }),
  match: z
    .object({
      mode: z.enum(["all", "any"]).default("all"),
      /** With mode "any": how many of the chosen criteria groups must match at least. */
      minGroups: z.number().int().min(1).max(20).default(1),
    })
    .default({ mode: "all", minGroups: 1 }),
  sources: z.array(z.enum(SOURCE_IDS)).max(SOURCE_IDS.length).default([]),
  // Range is enforced by validateCriteria so the form can show a clear message while typing.
  maxResults: z.number().int().min(0).max(100_000).default(200),
});

export type SearchCriteria = z.infer<typeof criteriaSchema>;

export function emptyCriteria(): SearchCriteria {
  return criteriaSchema.parse({});
}

/** Removes duplicates (Turkish- and case-insensitive) and empty entries from a term list. */
export function cleanTerms(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = raw.trim().replace(/\s+/g, " ");
    const key = trSearchKey(t);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** Normalises user input: trims and dedupes terms, drops unknown sectors and duplicate places. */
export function normalizeCriteria(input: SearchCriteria): SearchCriteria {
  const dedupeLoc = (list: LocationRef[]) =>
    list.filter((l, i) => list.findIndex((o) => sameLocation(o, l)) === i).map((l) => (l.district ? l : { cityCode: l.cityCode }));
  return {
    ...input,
    industries: [...new Set(input.industries)].filter((k) => sectorByKey(k)),
    customIndustries: cleanTerms(input.customIndustries),
    legalTypes: [...new Set(input.legalTypes)],
    locations: {
      scope: input.locations.scope,
      include: input.locations.scope === "country" ? [] : dedupeLoc(input.locations.include),
      exclude: dedupeLoc(input.locations.exclude),
    },
    keywords: { any: cleanTerms(input.keywords.any), all: cleanTerms(input.keywords.all), none: cleanTerms(input.keywords.none) },
    companyName: { contains: cleanTerms(input.companyName.contains), excludes: cleanTerms(input.companyName.excludes) },
    contacts: { required: [...new Set(input.contacts.required)], mode: input.contacts.mode },
    sources: [...new Set(input.sources)],
  };
}

/** Wizard steps; validation issues point at the step that fixes them. */
export const STEPS = [
  { id: "sektor", label: "Sektör ve işletme türü" },
  { id: "konum", label: "Konum" },
  { id: "profil", label: "Firma büyüklüğü ve profil" },
  { id: "kelimeler", label: "Anahtar kelimeler ve hariç tutulanlar" },
  { id: "iletisim", label: "İletişim bilgileri" },
  { id: "kaynaklar", label: "Veri kaynakları" },
  { id: "incele", label: "İncele ve kaydet" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export type CriteriaIssue = { step: StepId; severity: "error" | "warning"; message: string };

/** Criteria groups that take part in AND/OR matching (see match.ts). */
export function activeGroups(c: SearchCriteria): string[] {
  const groups: string[] = [];
  if (c.industries.length || c.customIndustries.length) groups.push("industry");
  if (c.keywords.any.length) groups.push("keywordsAny");
  if (c.keywords.all.length) groups.push("keywordsAll");
  if (c.companyName.contains.length) groups.push("nameContains");
  if (c.website !== "any") groups.push("website");
  if (c.employees.min !== null || c.employees.max !== null) groups.push("employees");
  if (c.legalTypes.length) groups.push("legalType");
  if (c.audience !== "any") groups.push("audience");
  if (c.contacts.required.length) groups.push("contacts");
  return groups;
}

/**
 * Checks for incomplete or contradictory criteria. Errors block saving; warnings explain
 * limitations (for example filters most sources cannot apply) without blocking.
 */
export function validateCriteria(c: SearchCriteria): CriteriaIssue[] {
  const issues: CriteriaIssue[] = [];
  const err = (step: StepId, message: string) => issues.push({ step, severity: "error", message });
  const warn = (step: StepId, message: string) => issues.push({ step, severity: "warning", message });

  // Target
  // Searching only your own uploaded lists can filter by location alone; open sources need a target.
  const ownListsOnly = c.sources.length > 0 && c.sources.every((s) => s === "csv" || s === "websites");
  if (!ownListsOnly && !c.industries.length && !c.customIndustries.length && !c.keywords.any.length && !c.keywords.all.length) {
    err("sektor", "En az bir sektör ya da iş anahtar kelimesi seçin. Aksi hâlde arama neyi bulacağını bilemez.");
  }
  for (const key of c.industries) if (!sectorByKey(key)) err("sektor", `Bilinmeyen sektör: ${key}`);

  // Locations
  if (c.locations.scope === "selected" && c.locations.include.length === 0) {
    err("konum", "En az bir il veya ilçe seçin ya da “Tüm Türkiye” seçeneğini işaretleyin.");
  }
  for (const loc of [...c.locations.include, ...c.locations.exclude]) {
    if (!provinceByCode(loc.cityCode)) err("konum", `Geçersiz il kodu: ${loc.cityCode}`);
    else if (loc.district && !isValidDistrict(loc.cityCode, loc.district)) err("konum", `${loc.district} bu ile ait bir ilçe değil.`);
  }
  for (const ex of c.locations.exclude) {
    if (c.locations.include.some((inc) => locationContains(ex, inc))) {
      err("konum", "Hariç tutulan bir konum, seçtiğiniz bir konumu tamamen kapsıyor. Ya seçimden ya da hariç tutulanlardan çıkarın.");
      break;
    }
  }
  if (c.locations.scope === "selected" && c.locations.exclude.length) {
    const useful = c.locations.exclude.some((ex) => c.locations.include.some((inc) => locationContains(inc, ex)));
    if (!useful) warn("konum", "Hariç tutulan konumlar seçtiğiniz bölgelerin dışında olduğu için etkisiz.");
  }

  // Profile
  const { min, max } = c.employees;
  if (min !== null && max !== null && min > max) err("profil", "Çalışan sayısında en az değer, en fazla değerden büyük olamaz.");
  if (min !== null || max !== null) {
    warn("profil", "Çalışan sayısı çoğu kaynakta yoktur. Bu bilgisi bulunmayan firmalar “bilinmiyor” olarak işaretlenir, gizlenmez.");
  }
  if (c.legalTypes.length || c.audience !== "any") {
    warn("profil", "Şirket türü ve B2B/B2C bilgisi kaynaklarda nadiren bulunur; çoğu firma için “bilinmiyor” görünecek.");
  }

  // Keywords
  const overlap = (a: string[], b: string[]) => a.filter((x) => b.some((y) => trSearchKey(x) === trSearchKey(y)));
  const both = overlap([...c.keywords.any, ...c.keywords.all], c.keywords.none);
  if (both.length) err("kelimeler", `Aynı kelime hem aranıyor hem hariç tutuluyor: ${both.join(", ")}`);
  const nameBoth = overlap(c.companyName.contains, c.companyName.excludes);
  if (nameBoth.length) err("kelimeler", `Firma adında hem geçmesi hem geçmemesi istenen ifade: ${nameBoth.join(", ")}`);

  // Contacts
  if (c.website === "none" && c.contacts.required.includes("website")) {
    err("iletisim", "“Web sitesi olmayan firmalar” seçiliyken web sitesi zorunlu tutulamaz.");
  }

  // Match logic
  const groups = activeGroups(c);
  if (c.match.mode === "any" && c.match.minGroups > Math.max(groups.length, 1)) {
    err("incele", `En az ${c.match.minGroups} kriter grubunun eşleşmesi istendi, ancak yalnızca ${groups.length} grup seçili.`);
  }

  // Sources
  if (c.maxResults < 10 || c.maxResults > 2000) err("kaynaklar", "En fazla sonuç sayısı 10 ile 2.000 arasında olmalı.");
  if (!c.sources.length) warn("kaynaklar", "Henüz veri kaynağı seçilmedi. Profili kaydedebilirsiniz; aramayı başlatmak için en az bir kaynak gerekir.");

  return issues;
}

export function hasErrors(issues: CriteriaIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}

/** Parses untrusted input (form JSON, stored JSON) into normalised criteria. */
export function parseCriteria(input: unknown): { ok: true; criteria: SearchCriteria } | { ok: false; message: string } {
  const parsed = criteriaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Kriterler okunamadı. Sayfayı yenileyip tekrar deneyin." };
  return { ok: true, criteria: normalizeCriteria(parsed.data) };
}
