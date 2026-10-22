import { runMigrations } from "~/lib/db/migrate";

await runMigrations();
console.log("Migrations applied.");
process.exit(0);
