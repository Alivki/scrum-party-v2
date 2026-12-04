import { asc, eq } from "drizzle-orm";
import { estimateSessionCurve } from "~/lib/bac";
import { db } from "~/lib/db";
import {
  event as eventTable,
  eventMember,
  issue as issueTable,
  team as teamTable,
  teamMember,
  user as userTable,
} from "~/lib/db/schema";
import { carryOverIssues, loadSprints, toIssue, toPublicUser } from "~/lib/guards.server";
import {
  currentPromille,
  drinksFromIssues,
  toStomach,
  toUserProfile,
  type PromilleProfile,
} from "~/lib/promille";
import { buildBurndown, calcAlcoholUnits, defaultSprint, sprintIssues, teamScore, totalAhead } from "~/lib/sprint";
import type {
  BurndownScope,
  EventStats,
  Issue,
  LeaderboardEntry,
  Participant,
  Team,
  TeamStanding,
} from "~/lib/types";

/** Everything about one event, in one go. Stats are worked out from this. */
export async function loadEventData(eventId: string) {
  const [event] = await db.select().from(eventTable).where(eq(eventTable.id, eventId));
  if (!event) throw new Error("Fant ikke arrangementet.");
  const { sprints } = await loadSprints(event);
  await carryOverIssues(event.id, sprints, Date.now());

  const [members, teams, teamMembers, issues] = await Promise.all([
    db
      .select({ user: userTable, joinedAt: eventMember.joinedAt })
      .from(eventMember)
      .innerJoin(userTable, eq(eventMember.userId, userTable.id))
      .where(eq(eventMember.eventId, eventId))
      .orderBy(asc(eventMember.joinedAt)),
    db.select().from(teamTable).where(eq(teamTable.eventId, eventId)).orderBy(asc(teamTable.createdAt)),
    db.select().from(teamMember).where(eq(teamMember.eventId, eventId)),
    db
      .select()
      .from(issueTable)
      .where(eq(issueTable.eventId, eventId))
      .orderBy(asc(issueTable.position), asc(issueTable.createdAt)),
  ]);

  const teamOf = new Map(teamMembers.map((m) => [m.userId, m.teamId]));
  // Admins can join an event to look around, but they don't play.
  const players = members.filter((m) => m.user.role !== "admin");

  const participants: Participant[] = players.map((m) => ({
    ...toPublicUser(m.user),
    teamId: teamOf.get(m.user.id) ?? null,
    joinedAt: m.joinedAt.getTime(),
  }));

  const teamList: Team[] = teams.map((t) => ({
    id: t.id,
    eventId: t.eventId,
    name: t.name,
    members: participants.filter((p) => p.teamId === t.id),
  }));

  return {
    event,
    window: { startsAt: event.startsAt.getTime(), endsAt: event.endsAt.getTime() },
    sprints,
    participants,
    profiles: new Map<string, PromilleProfile>(players.map((m) => [m.user.id, m.user])),
    teams: teamList,
    issues: issues.map(toIssue),
  };
}

export type EventData = Awaited<ReturnType<typeof loadEventData>>;

function issuesFor(data: EventData, scope: BurndownScope): Issue[] {
  if (scope.kind === "user") return data.issues.filter((i) => i.userId === scope.userId);
  if (scope.kind === "team") {
    const ids = new Set(data.teams.find((t) => t.id === scope.teamId)?.members.map((m) => m.id));
    return data.issues.filter((i) => ids.has(i.userId));
  }
  const players = new Set(data.participants.map((p) => p.id));
  return data.issues.filter((i) => players.has(i.userId));
}

/**
 * The burndown of one sprint. Burndowns are only ever per sprint; "all" (or no
 * choice) means the default one, which in an event without sprints is the
 * whole event.
 */
export function burndownFor(data: EventData, scope: BurndownScope, now: number, sprintId = "all") {
  const issues = issuesFor(data, scope);
  const id = sprintId === "all" ? defaultSprint(data.sprints, now).id : sprintId;
  const sprint = data.sprints.find((s) => s.id === id);
  if (!sprint) throw new Error("Fant ikke sprinten.");
  return buildBurndown(sprintIssues(issues, sprint, data.sprints, now), sprint, now);
}

// Drinks more than 12 hours apart are separate sessions, so on a multi-day
// event the peak of every night counts, not just the last one.
const SESSION_GAP_MS = 12 * 3_600_000;

export function peakPromille(profile: PromilleProfile, issues: Issue[]): number | null {
  const user = toUserProfile(profile);
  if (!user) return null;
  const { drinks, water } = drinksFromIssues(issues);
  drinks.sort((a, b) => a.time.getTime() - b.time.getTime());
  let peak = 0;
  let group: typeof drinks = [];
  const flush = () => {
    if (group.length === 0) return;
    for (const s of estimateSessionCurve(group, user, toStomach(profile.stomach), water)) {
      peak = Math.max(peak, s.bac);
    }
    group = [];
  };
  for (const d of drinks) {
    const last = group.at(-1);
    if (last && d.time.getTime() - last.time.getTime() > SESSION_GAP_MS) flush();
    group.push(d);
  }
  flush();
  return Math.round(peak * 100) / 100;
}

export function computeStats(data: EventData, now: number, withPeak = false) {
  const people: LeaderboardEntry[] = data.participants.map((p) => {
    const mine = data.issues.filter((i) => i.userId === p.id);
    const done = mine.filter((i) => i.status === "done");
    const profile = data.profiles.get(p.id)!;
    return {
      user: { id: p.id, name: p.name, username: p.username, avatar: p.avatar, role: p.role },
      teamId: p.teamId,
      pointsClosed: done.reduce((s, i) => s + i.storyPoints, 0),
      pointsTotal: mine.reduce((s, i) => s + i.storyPoints, 0),
      drinksClosed: done.filter((i) => i.alcoholPercent > 0).length,
      alcoholUnits:
        Math.round(done.reduce((s, i) => s + calcAlcoholUnits(i.drinkSizeMl, i.alcoholPercent), 0) * 10) / 10,
      promille: currentPromille(profile, done, now),
      ahead: totalAhead(mine, data.sprints, now),
      peakPromille: withPeak ? peakPromille(profile, done) : null,
    };
  });
  people.sort(
    (a, b) => b.pointsClosed - a.pointsClosed || b.drinksClosed - a.drinksClosed || b.ahead - a.ahead,
  );

  const teams: TeamStanding[] = data.teams.map((team) => {
    const members = new Set(team.members.map((m) => m.id));
    const mine = people.filter((p) => members.has(p.user.id));
    const pointsClosed = mine.reduce((s, p) => s + p.pointsClosed, 0);
    const ahead = totalAhead(issuesFor(data, { kind: "team", teamId: team.id }), data.sprints, now);
    return {
      team,
      pointsClosed,
      pointsTotal: mine.reduce((s, p) => s + p.pointsTotal, 0),
      ahead,
      score: teamScore(pointsClosed, ahead),
    };
  });
  teams.sort((a, b) => b.score - a.score || b.pointsClosed - a.pointsClosed);

  return { people, teams } satisfies EventStats;
}
