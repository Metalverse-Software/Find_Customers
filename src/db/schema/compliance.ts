import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organization, user } from "./auth";
import { leadLists } from "./companies";

/** Every download of lead data: who, when, what (filters/list), how many rows, which format. */
export const exportsLog = pgTable(
  "exports",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    /** csv | xlsx */
    format: text("format").notNull(),
    filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
    listId: uuid("list_id").references(() => leadLists.id, { onDelete: "set null" }),
    listName: text("list_name"),
    rowCount: integer("row_count").notNull(),
    includesDemo: boolean("includes_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("exports_workspace_idx").on(t.workspaceId, t.createdAt)],
);

/**
 * Suppression list (KVKK objection / deletion requests, "do not contact").
 * Values are stored as normalised keys only; matching companies are never added again and
 * never exported.
 */
export const suppressions = pgTable(
  "suppressions",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** domain | email | phone | name_city */
    kind: text("kind").notNull(),
    valueKey: text("value_key").notNull(),
    /** objection | deletion | do_not_contact | other */
    reason: text("reason").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("suppressions_workspace_kind_value_uidx").on(t.workspaceId, t.kind, t.valueKey)],
);

/** An uploaded CSV list. Its rows are a source ("CSV içe aktarma") for searches. */
export const csvImports = pgTable(
  "csv_imports",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    rowCount: integer("row_count").notNull(),
    skippedCount: integer("skipped_count").notNull().default(0),
    mapping: jsonb("mapping").$type<Record<string, string>>().notNull(),
    /** active | archived (archived lists are not searched) */
    status: text("status").notNull().default("active"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("csv_imports_workspace_idx").on(t.workspaceId, t.createdAt)],
);

export const csvImportRows = pgTable(
  "csv_import_rows",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    importId: uuid("import_id")
      .notNull()
      .references(() => csvImports.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    /** Normalised CandidateCompany built from the mapped columns. */
    company: jsonb("company").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index("csv_import_rows_import_idx").on(t.importId, t.rowNumber), index("csv_import_rows_workspace_idx").on(t.workspaceId)],
);

/** Per-workspace data retention (days). Applied by the worker's daily cleanup. */
export const workspaceSettings = pgTable("workspace_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  rejectedRecordDays: integer("rejected_record_days").notNull().default(90),
  runEventDays: integer("run_event_days").notNull().default(180),
  exportLogDays: integer("export_log_days").notNull().default(730),
  csvImportDays: integer("csv_import_days").notNull().default(365),
  updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
