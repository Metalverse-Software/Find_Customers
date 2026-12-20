import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { SearchCriteria } from "@/modules/search/criteria";
import { organization, user } from "./auth";
import { searchProfiles } from "./search";

/**
 * One execution of a search ("arama işi"). `criteria` is a snapshot taken at launch, so later
 * edits to the profile never change what an old run searched for.
 * Status: queued → running → completed | completed_with_warnings | failed | cancelled.
 */
export const searchRuns = pgTable(
  "search_runs",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").references(() => searchProfiles.id, { onDelete: "set null" }),
    profileName: text("profile_name").notNull(),
    criteria: jsonb("criteria").$type<SearchCriteria>().notNull(),
    sources: jsonb("sources").$type<string[]>().notNull(),
    status: text("status").notNull().default("queued"),
    cancelRequested: boolean("cancel_requested").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    startedBy: uuid("started_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    discovered: integer("discovered").notNull().default(0),
    accepted: integer("accepted").notNull().default(0),
    rejected: integer("rejected").notNull().default(0),
    duplicates: integer("duplicates").notNull().default(0),
    warnings: integer("warnings").notNull().default(0),
    errors: integer("errors").notNull().default(0),
    /** Phase 4: companies created / updated from this run's accepted records, and skipped as excluded. */
    newCompanies: integer("new_companies").notNull().default(0),
    updatedCompanies: integer("updated_companies").notNull().default(0),
    excludedCompanies: integer("excluded_companies").notNull().default(0),
    /** Provider usage (requests made, estimated cost) where the provider reports it. */
    usage: jsonb("usage").$type<Record<string, { requests: number; estimatedCostUsd?: number }>>().notNull().default({}),
  },
  (t) => [index("search_runs_workspace_created_idx").on(t.workspaceId, t.createdAt), index("search_runs_status_idx").on(t.status)],
);

/** Human-readable log of a run (Turkish messages), including warnings and errors. Never holds secrets. */
export const searchRunEvents = pgTable(
  "search_run_events",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => searchRuns.id, { onDelete: "cascade" }),
    level: text("level").notNull(),
    providerKey: text("provider_key"),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("search_run_events_run_idx").on(t.runId, t.createdAt)],
);

/**
 * Every company record a source returned, exactly as normalised from that source, with
 * field-level provenance in `data.fields`. Phase 4 builds deduplicated companies from these.
 */
export const sourceRecords = pgTable(
  "source_records",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => searchRuns.id, { onDelete: "cascade" }),
    providerKey: text("provider_key").notNull(),
    providerRecordId: text("provider_record_id").notNull(),
    sourceUrl: text("source_url"),
    isDemo: boolean("is_demo").notNull().default(false),
    collectedAt: timestamp("collected_at", { withTimezone: true }).defaultNow().notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    /** accepted | rejected */
    status: text("status").notNull(),
    rejectReason: text("reject_reason"),
    match: jsonb("match").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    uniqueIndex("source_records_run_provider_record_uidx").on(t.runId, t.providerKey, t.providerRecordId),
    index("source_records_workspace_idx").on(t.workspaceId, t.collectedAt),
  ],
);

/** Per-workspace switch and last connection check for each data source. Secrets live in env, not here. */
export const providerSettings = pgTable(
  "provider_settings",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    providerKey: text("provider_key").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    lastCheckAt: timestamp("last_check_at", { withTimezone: true }),
    lastCheckOk: boolean("last_check_ok"),
    lastCheckMessage: text("last_check_message"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.providerKey] })],
);
