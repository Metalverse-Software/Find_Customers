import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/** Paid requests made outside search runs (live names), per calendar month, whole installation. Counts only. */
export const apiUsage = pgTable(
  "api_usage",
  {
    key: text("key").notNull(),
    /** "2026-12" (UTC) */
    month: text("month").notNull(),
    requests: integer("requests").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.month] })],
);
