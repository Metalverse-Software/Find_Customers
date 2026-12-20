import { runMigrations } from "../scripts/migrate";

export default async function globalSetup() {
  await runMigrations(process.env.E2E_DATABASE_URL ?? "postgres://lead:lead@localhost:5432/lead_e2e");
}
