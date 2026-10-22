import { migrate } from "drizzle-orm/postgres-js/migrator";
import { join } from "node:path";
import { db } from "~/lib/db";

/** Applies the SQL files in ./drizzle that haven't run yet. Safe to call on every boot. */
export async function runMigrations(root = process.cwd()) {
  await migrate(db, { migrationsFolder: join(root, "drizzle") });
}
