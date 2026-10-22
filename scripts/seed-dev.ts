/**
 * Local demo data. Refuses to run in production.
 *
 *   bun run db:seed:dev
 *
 * Creates admin/admin123 and user/user123 (plus kari and ola, also user123),
 * and an event that started at 09:00 today and ends at 23:00 tonight (Oslo
 * time), split into three sprints, with a team and issues, some of them
 * already closed. Safe to run
 * again: users are reused and the demo event is rebuilt.
 */
import { eq } from "drizzle-orm";
import { auth } from "~/lib/auth.server";
import { db } from "~/lib/db";
import { runMigrations } from "~/lib/db/migrate";
import {
  event as eventTable,
  eventMember,
  issue as issueTable,
  sprint as sprintTable,
  team as teamTable,
  teamMember,
  user as userTable,
} from "~/lib/db/schema";
import { calcStoryPoints } from "~/lib/sprint";
import { osloToday } from "~/lib/time";

if (process.env.NODE_ENV === "production" || process.env.RAILWAY_ENVIRONMENT) {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

await runMigrations();

type Profile = { gender: "male" | "female"; weightKg: number; heightCm: number };

async function ensureUser(username: string, password: string, name: string, role: "user" | "admin", profile?: Profile) {
  let [row] = await db.select().from(userTable).where(eq(userTable.username, username));
  if (!row) {
    await auth.api.signUpEmail({
      body: { email: `${username}@scrum-party2.0.local`, password, name: username, username },
    });
    [row] = await db.select().from(userTable).where(eq(userTable.username, username));
  }
  await db
    .update(userTable)
    .set({ role, name, displayUsername: name, ...(profile ?? {}) })
    .where(eq(userTable.id, row!.id));
  return row!.id;
}

const adminId = await ensureUser("admin", "admin123", "Admin", "admin");
const userId = await ensureUser("user", "user123", "Demo-bruker", "user", { gender: "male", weightKg: 80, heightCm: 182 });
const kariId = await ensureUser("kari", "user123", "Kari", "user", { gender: "female", weightKg: 62, heightCm: 168 });
const olaId = await ensureUser("ola", "user123", "Ola", "user", { gender: "male", weightKg: 90, heightCm: 188 });

const DEMO_CODE = "DEMO42";
await db.delete(eventTable).where(eq(eventTable.inviteCode, DEMO_CODE));

const startsAt = osloToday(9);
const endsAt = osloToday(23);
const eventId = crypto.randomUUID();
await db.insert(eventTable).values({
  id: eventId,
  name: "Semesterslutt-sprint",
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  inviteCode: DEMO_CODE,
  createdBy: adminId,
});
await db.insert(eventMember).values([userId, kariId, olaId].map((id) => ({ eventId, userId: id })));

// Three sprints: 09–13, 13–18 and 18–23.
const sprintIds = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
const sprintHours = [
  [0, 4],
  [4, 9],
  [9, 14],
] as const;
await db.insert(sprintTable).values(
  sprintIds.map((id, i) => ({
    id,
    eventId,
    name: `Sprint ${i + 1}`,
    startsAt: new Date(startsAt + sprintHours[i]![0] * 3_600_000),
    endsAt: new Date(startsAt + sprintHours[i]![1] * 3_600_000),
  })),
);
const sprintFor = (hoursAfterStart: number) =>
  sprintIds[sprintHours.findIndex(([, end]) => hoursAfterStart < end)] ?? sprintIds[2]!;

const teamId = crypto.randomUUID();
await db.insert(teamTable).values({ id: teamId, eventId, name: "Team Backlog", createdBy: userId });
await db.insert(teamMember).values([userId, kariId].map((id) => ({ teamId, eventId, userId: id })));

const H = 3_600_000;
const now = Date.now();
// Only closed if that time has passed, so the seed works whenever it's run.
const closedAt = (hoursAfterStart: number) => {
  const t = startsAt + hoursAfterStart * H;
  return t < now ? new Date(t) : null;
};

type Seed = {
  userId: string;
  title: string;
  drinkName: string;
  drinkType: string;
  size: number;
  abv: number;
  createdHoursAfterStart: number;
  closedHoursAfterStart?: number;
  status?: string;
};

const seeds: Seed[] = [
  { userId, title: "Sett opp CI-pipeline", drinkName: "Pils 0.5L", drinkType: "beer", size: 500, abv: 4.7, createdHoursAfterStart: -1, closedHoursAfterStart: 1 },
  { userId, title: "Fiks flaky tester", drinkName: "Pils 0.5L", drinkType: "beer", size: 500, abv: 4.7, createdHoursAfterStart: -1, closedHoursAfterStart: 3 },
  { userId, title: "Hydrering", drinkName: "Vann", drinkType: "beer", size: 500, abv: 0, createdHoursAfterStart: 2, closedHoursAfterStart: 3.2 },
  { userId, title: "Code review", drinkName: "Vin", drinkType: "wine", size: 175, abv: 12, createdHoursAfterStart: 3, status: "in_progress" },
  { userId, title: "Deploy til prod", drinkName: "Shot", drinkType: "shot", size: 40, abv: 40, createdHoursAfterStart: 4 },
  { userId: kariId, title: "Skriv README", drinkName: "Cider", drinkType: "cider_or_seltzer", size: 330, abv: 4.5, createdHoursAfterStart: -2, closedHoursAfterStart: 0.5 },
  { userId: kariId, title: "Refaktorer auth", drinkName: "G&T", drinkType: "cocktail", size: 330, abv: 8, createdHoursAfterStart: 0, closedHoursAfterStart: 2.5 },
  { userId: kariId, title: "Oppdater avhengigheter", drinkName: "Vin", drinkType: "wine", size: 175, abv: 12, createdHoursAfterStart: 1, closedHoursAfterStart: 4 },
  { userId: kariId, title: "Retro", drinkName: "Vin", drinkType: "wine", size: 175, abv: 12, createdHoursAfterStart: 5, status: "review" },
  { userId: olaId, title: "Migrer databasen", drinkName: "Pils 0.5L", drinkType: "beer", size: 500, abv: 4.7, createdHoursAfterStart: -1, closedHoursAfterStart: 2 },
  { userId: olaId, title: "Skaler opp", drinkName: "Energi + vodka", drinkType: "cocktail", size: 250, abv: 12, createdHoursAfterStart: 1 },
  { userId: olaId, title: "Rydd i Jira", drinkName: "Pils 0.33L", drinkType: "beer", size: 330, abv: 4.7, createdHoursAfterStart: 2, status: "blocked" },
];

const positions = new Map<string, number>();
await db.insert(issueTable).values(
  seeds.map((s) => {
    const completed = s.closedHoursAfterStart !== undefined ? closedAt(s.closedHoursAfterStart) : null;
    const status = completed ? "done" : (s.status ?? "todo");
    const key = `${s.userId}:${status}`;
    const position = positions.get(key) ?? 0;
    positions.set(key, position + 1);
    return {
      id: crypto.randomUUID(),
      eventId,
      userId: s.userId,
      // Planned for the sprint it was (or will be) closed in, else the one it was added in.
      sprintId: sprintFor(s.closedHoursAfterStart ?? Math.max(0, s.createdHoursAfterStart)),
      title: s.title,
      drinkName: s.drinkName,
      drinkType: s.drinkType,
      drinkSizeMl: s.size,
      alcoholPercent: s.abv,
      storyPoints: calcStoryPoints(s.size, s.abv),
      status,
      position,
      completedAt: completed,
      createdAt: new Date(Math.min(now, startsAt + s.createdHoursAfterStart * H)),
    };
  }),
);

console.log(`Seeded. Log in as admin/admin123 or user/user123. Invite code: ${DEMO_CODE}`);
process.exit(0);
