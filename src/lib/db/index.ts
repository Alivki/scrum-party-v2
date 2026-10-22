import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "DATABASE_URL not set. Try: postgresql://scrum_party:scrum_party@localhost:5433/scrum_party",
  );
}

// One pool per process. The dev server re-runs this module on every reload,
// and a fresh pool each time soon uses up Postgres' connection limit.
const globalForDb = globalThis as typeof globalThis & { __scrumPartyPg?: ReturnType<typeof postgres> };
const client = (globalForDb.__scrumPartyPg ??= postgres(url, {
  max: 10,
  prepare: false,
  onnotice: () => {},
}));

export const db = drizzle(client, { schema });
export { schema };
