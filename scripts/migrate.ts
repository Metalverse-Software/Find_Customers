// Applies pending SQL migrations from ./drizzle. Used by `pnpm db:migrate`, tests and the Docker image.
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

config({ path: process.env.DOTENV_PATH ?? ".env" });

export async function runMigrations(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL tanımlı değil");
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts") || process.argv[1]?.endsWith("migrate.mjs")) {
  runMigrations()
    .then(() => console.log("Migration'lar uygulandı."))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
