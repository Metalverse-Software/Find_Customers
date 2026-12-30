import type { SearchCriteria } from "@/modules/search/criteria";
import type { CandidateCompany } from "@/modules/search/match";

/** Fields a source may return. Used to show coverage and to record provenance per field. */
export const COMPANY_FIELDS = ["name", "categories", "description", "address", "location", "website", "phones", "emails", "employees", "legalType", "audience"] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];

export const FIELD_LABELS: Record<CompanyField, string> = {
  name: "Firma adı",
  categories: "Kategori",
  description: "Tanıtım",
  address: "Adres",
  location: "İl / ilçe",
  website: "Web sitesi",
  phones: "Telefon",
  emails: "E-posta",
  employees: "Çalışan sayısı",
  legalType: "Şirket türü",
  audience: "B2B / B2C",
};

/** How sure we are about one field value. Documented in docs/PROVIDERS.md. */
export type Confidence = "high" | "medium" | "low";

export type FieldProvenance = {
  sourceUrl: string | null;
  confidence: Confidence;
  /** True only when the value was confirmed by a second, independent check. */
  verified: boolean;
};

/** Review facts used while filtering. Never stored: Google's terms do not allow it. */
export type ReviewFacts = {
  count: number;
  rating: number | null;
  /** Publish times (ISO) of the few reviews the source shows. */
  dates: string[];
};

/** What the company's own public pages show. null = could not be told. */
export type SiteAudit = {
  mobile: boolean;
  form: boolean | null;
  price: boolean | null;
  quickContact: boolean | null;
  social: boolean | null;
  https: boolean;
  /** Time to load the home page, one measurement. */
  responseMs: number;
  copyrightYear: number | null;
};

export type SiteCheck = { status: "ok"; audit: SiteAudit } | { status: "unread"; reason: string };

/** One company as returned by a source, normalised, with provenance for each present field. */
export type SourceItem = {
  providerRecordId: string;
  sourceUrl: string | null;
  company: CandidateCompany;
  fields: Partial<Record<CompanyField, FieldProvenance>>;
  /** For opportunity signals, when the source knows them. */
  reviews?: ReviewFacts | null;
  site?: SiteCheck | null;
};

/**
 * What of an item may be kept in the database. Sources whose terms forbid storing their
 * content return only what is allowed (plus what the company publishes on its own site).
 * A matched item whose stored company has no name is not added to the leads.
 */
export type StoredItem = {
  company: Partial<CandidateCompany>;
  fields: Partial<Record<CompanyField, FieldProvenance>>;
  /** Why some data could not be kept, shown in the run log. */
  note?: string | null;
  /** Result of reading the company's own website. */
  site?: SiteCheck | null;
};

export type SourcePage = {
  items: SourceItem[];
  /** Opaque cursor for the next page; null when the source has no more results. */
  nextCursor: string | null;
  requests: number;
  estimatedCostUsd?: number;
};

export type SourceCapabilities = {
  countries: string[];
  /** Criteria the source can apply itself; everything else is filtered after collection. */
  nativeFilters: string[];
  fields: CompanyField[];
  limits: string;
  cost: string;
  terms: string;
};

export type ProviderAvailability =
  | { state: "ready" }
  | { state: "not_configured"; reason: string }
  | { state: "not_implemented"; phase: number };

export type HealthResult = { ok: boolean; message: string; latencyMs: number };

export type PageContext = {
  maxResults: number;
  /** 1 for the first try of this page, 2+ for retries. */
  attempt: number;
  /** Workspace of the run (sources that read workspace data, such as CSV uploads, need it). */
  workspaceId?: string;
};

/** Error a source raises; `transient` errors are retried with backoff, others are not. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/**
 * Contract every data source implements. Provider request/response formats stay inside the
 * adapter; the rest of the app only sees SearchCriteria in and SourceItem pages out.
 */
export interface LeadSourceAdapter {
  key: string;
  displayName: string;
  description: string;
  /** Demo sources produce sample data; every record and screen shows a DEMO marker. */
  demo: boolean;
  availability(): ProviderAvailability;
  capabilities(): SourceCapabilities;
  /** Fetches one page. The runner owns paging, retries, cancellation and limits. */
  fetchPage(criteria: SearchCriteria, cursor: string | null, ctx: PageContext): Promise<SourcePage>;
  /** Optional: paid requests allowed per calendar month across the whole installation. */
  monthlyRequestLimit?(): number | null;
  /** Optional: reduces an item to what may be stored. Default: the whole item is stored. */
  storable?(item: SourceItem, opts: { accepted: boolean; criteria?: SearchCriteria }): Promise<StoredItem>;
  healthCheck(): Promise<HealthResult>;
}
