import { sql, type SQL } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { SignalResult } from "@/modules/search/signals";
import { organization, user } from "./auth";
import { searchRuns, sourceRecords } from "./runs";

export type ScoreDetail = { dimension: string; label: string; weight: number; points: number; note: string };

/**
 * Deduplicated company ("potansiyel müşteri") of one workspace. Canonical values come from
 * linked source records (company_sources); missing values stay null, never invented.
 */
export const companies = pgTable(
  "companies",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** normalizeCompanyName(): legal suffixes removed, Turkish-folded. Used for dedupe. */
    nameNorm: text("name_norm").notNull(),
    domain: text("domain"),
    website: text("website"),
    description: text("description"),
    sectors: jsonb("sectors").$type<string[]>().notNull().default([]),
    categories: jsonb("categories").$type<string[]>().notNull().default([]),
    cityCode: text("city_code"),
    district: text("district"),
    address: text("address"),
    phones: jsonb("phones").$type<string[]>().notNull().default([]),
    emails: jsonb("emails").$type<string[]>().notNull().default([]),
    employees: integer("employees"),
    legalType: text("legal_type"),
    audience: text("audience"),
    isDemo: boolean("is_demo").notNull().default(false),
    /** new | reviewing | qualified | contacted | not_fit | excluded */
    status: text("status").notNull().default("new"),
    score: integer("score"),
    scoreVersion: integer("score_version"),
    scoreDetails: jsonb("score_details").$type<ScoreDetail[]>(),
    /** Result of each opportunity criterion of the last search that used them, and the 0–100 score. */
    opportunity: jsonb("opportunity").$type<SignalResult[]>(),
    opportunityScore: integer("opportunity_score"),
    /** Fields where sources disagree; the first value is kept until a person reviews it. */
    conflicts: jsonb("conflicts").$type<string[]>().notNull().default([]),
    lastRunId: uuid("last_run_id").references(() => searchRuns.id, { onDelete: "set null" }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    /** Turkish search key over name, address and contacts, for accent-insensitive search. */
    searchKey: text("search_key")
      .notNull()
      .generatedAlwaysAs(
        (): SQL => sql`tr_normalize(coalesce(name, '') || ' ' || coalesce(address, '') || ' ' || coalesce(district, '') || ' ' || coalesce(domain, '') || ' ' || coalesce(emails::text, '') || ' ' || coalesce(categories::text, ''))`,
      ),
  },
  (t) => [
    uniqueIndex("companies_workspace_domain_uidx").on(t.workspaceId, t.isDemo, t.domain).where(sql`${t.domain} IS NOT NULL`),
    index("companies_workspace_name_city_idx").on(t.workspaceId, t.nameNorm, t.cityCode),
    index("companies_workspace_score_idx").on(t.workspaceId, t.score),
    index("companies_workspace_opportunity_idx").on(t.workspaceId, t.opportunityScore),
    index("companies_search_trgm_idx").using("gin", sql`${t.searchKey} gin_trgm_ops`),
  ],
);

/** Which source records a company was built from, and by which dedupe rule. */
export const companySources = pgTable(
  "company_sources",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    sourceRecordId: uuid("source_record_id")
      .notNull()
      .references(() => sourceRecords.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => searchRuns.id, { onDelete: "cascade" }),
    /** new | domain | name_city | source_record */
    matchRule: text("match_rule").notNull(),
    linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sourceRecordId] }), index("company_sources_company_idx").on(t.companyId)],
);

export const companyStatusHistory = pgTable(
  "company_status_history",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("company_status_history_company_idx").on(t.companyId, t.createdAt)],
);

export const companyNotes = pgTable(
  "company_notes",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("company_notes_company_idx").on(t.companyId, t.createdAt)],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key")
      .notNull()
      .generatedAlwaysAs((): SQL => sql`tr_normalize(name)`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("tags_workspace_name_key_uidx").on(t.workspaceId, t.nameKey)],
);

export const companyTags = pgTable(
  "company_tags",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.tagId] }), index("company_tags_tag_idx").on(t.tagId)],
);

export const leadLists = pgTable(
  "lead_lists",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key")
      .notNull()
      .generatedAlwaysAs((): SQL => sql`tr_normalize(name)`),
    description: text("description"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("lead_lists_workspace_name_key_uidx").on(t.workspaceId, t.nameKey)],
);

export const leadListItems = pgTable(
  "lead_list_items",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => leadLists.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    addedBy: uuid("added_by").references(() => user.id, { onDelete: "set null" }),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.companyId] }), index("lead_list_items_company_idx").on(t.companyId)],
);

/** Per-workspace scoring rules. `version` increases on every change and is stored with each score. */
export const scoringSettings = pgTable("scoring_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  weights: jsonb("weights").$type<Record<string, number>>().notNull(),
  bands: jsonb("bands").$type<{ strong: number; good: number; possible: number }>().notNull(),
  version: integer("version").notNull().default(1),
  updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
