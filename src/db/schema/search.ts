import { sql, type SQL } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { SearchCriteria } from "@/modules/search/criteria";
import { organization, user } from "./auth";

/**
 * Saved search profiles (reusable criteria). `criteria` follows the versioned schema in
 * src/modules/search/criteria.ts. `name_key` is the Turkish search key of the name, so
 * "Şişli Lojistik" and "sisli lojistik" count as the same name within a workspace.
 */
export const searchProfiles = pgTable(
  "search_profiles",
  {
    id: uuid("id").default(sql`gen_random_uuid()`).primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key")
      .notNull()
      .generatedAlwaysAs((): SQL => sql`tr_normalize(name)`),
    criteria: jsonb("criteria").$type<SearchCriteria>().notNull(),
    criteriaVersion: integer("criteria_version").notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("search_profiles_workspace_name_key_uidx").on(t.workspaceId, t.nameKey),
    index("search_profiles_workspace_updated_idx").on(t.workspaceId, t.updatedAt),
  ],
);
