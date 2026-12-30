// Pure labels and helpers for companies. Safe to import from client components.

export const COMPANY_STATUSES = ["new", "reviewing", "qualified", "contacted", "not_fit", "excluded"] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const STATUS_LABELS: Record<CompanyStatus, string> = {
  new: "Yeni",
  reviewing: "İnceleniyor",
  qualified: "Uygun",
  contacted: "İletişime geçildi",
  not_fit: "Uygun değil",
  excluded: "Hariç tutuldu",
};

export const STATUS_TONES: Record<CompanyStatus, string> = {
  new: "bg-[#eff8ff] text-[#175cd3]",
  reviewing: "bg-[#fffaeb] text-[#b54708]",
  qualified: "bg-brand-100 text-brand-800",
  contacted: "bg-[#f4ebff] text-[#53389e]",
  not_fit: "bg-[#f2f4f7] text-[#475467]",
  excluded: "bg-[#fef3f2] text-[#b42318]",
};

export function isCompanyStatus(v: unknown): v is CompanyStatus {
  return typeof v === "string" && (COMPANY_STATUSES as readonly string[]).includes(v);
}

/** Name of a company we may not store the real name of (Google's terms), identified by its place id. */
export const SITELESS_NAME = "Web sitesi olmayan işletme";

export const CONFLICT_LABELS: Record<string, string> = {
  name: "Firma adı",
  website: "Web sitesi",
  description: "Açıklama",
  address: "Adres",
  location: "İl / ilçe",
  employees: "Çalışan sayısı",
  legalType: "Şirket türü",
  audience: "Hedef kitle",
};

export const MATCH_RULE_LABELS: Record<string, string> = {
  new: "Yeni firma olarak eklendi",
  domain: "Aynı web sitesi alan adı",
  name_city: "Aynı ad ve il",
  source_record: "Aynı kaynak kaydı",
};

/** Share of the core fields that are filled, 0–100. Used for the "Veri durumu" column. */
export function completeness(c: { address: string | null; cityCode: string | null; website: string | null; phones: string[]; emails: string[]; categories: string[] }): number {
  const checks = [Boolean(c.address), Boolean(c.cityCode), Boolean(c.website), c.phones.length > 0, c.emails.length > 0, c.categories.length > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}
