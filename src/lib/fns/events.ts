import { createServerFn } from "@tanstack/react-start";
import { and, count, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/lib/db";
import {
  event as eventTable,
  eventMember,
  issue as issueTable,
  sprint as sprintTable,
  teamMember,
} from "~/lib/db/schema";
import { computeStats, loadEventData } from "~/lib/event-stats.server";
import {
  newInviteCode,
  normalizeInviteCode,
  requireAdmin,
  requireEventAccess,
  requireUser,
  isAdmin,
  loadSprints,
  toEventInfo,
} from "~/lib/guards.server";
import type { EventInfo, EventView } from "~/lib/types";

const EventId = z.object({ eventId: z.string().min(1) });

const EventInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    startsAt: z.number().int(),
    endsAt: z.number().int(),
  })
  .refine((e) => e.endsAt > e.startsAt, { message: "Slutt må være etter start." });

async function memberCounts(eventIds: string[]) {
  if (eventIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ eventId: eventMember.eventId, n: count() })
    .from(eventMember)
    .where(inArray(eventMember.eventId, eventIds))
    .groupBy(eventMember.eventId);
  return new Map(rows.map((r) => [r.eventId, r.n]));
}

/** The events you've joined; for admins, every event. */
export const listMyEvents = createServerFn({ method: "GET" }).handler(async () => {
  const u = await requireUser();
  const admin = isAdmin(u);
  const rows = admin
    ? await db.select().from(eventTable).orderBy(desc(eventTable.startsAt))
    : (
        await db
          .select({ event: eventTable })
          .from(eventMember)
          .innerJoin(eventTable, eq(eventMember.eventId, eventTable.id))
          .where(eq(eventMember.userId, u.id))
          .orderBy(desc(eventTable.startsAt))
      ).map((r) => r.event);
  const counts = await memberCounts(rows.map((r) => r.id));
  return rows.map((r): EventInfo => toEventInfo(r, counts.get(r.id) ?? 0, admin));
});

export const getEvent = createServerFn({ method: "GET" })
  .validator((d: unknown) => EventId.parse(d))
  .handler(async ({ data }): Promise<EventView> => {
    const { user, event, admin, member } = await requireEventAccess(data.eventId);
    const counts = await memberCounts([event.id]);
    const [myTeam] = await db
      .select({ teamId: teamMember.teamId })
      .from(teamMember)
      .where(and(eq(teamMember.eventId, event.id), eq(teamMember.userId, user.id)));
    const { sprints, hasSprints } = await loadSprints(event);
    return {
      event: toEventInfo(event, counts.get(event.id) ?? 0, admin),
      sprints,
      hasSprints,
      isAdmin: admin,
      isMember: member,
      myTeamId: myTeam?.teamId ?? null,
    };
  });

export const joinEvent = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ code: z.string().min(1).max(40) }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    const code = normalizeInviteCode(data.code);
    const [event] = await db.select().from(eventTable).where(eq(eventTable.inviteCode, code));
    if (!event) throw new Error("Ukjent invitasjonskode.");
    await db.insert(eventMember).values({ eventId: event.id, userId: u.id }).onConflictDoNothing();
    return { eventId: event.id };
  });

export const adminCreateEvent = createServerFn({ method: "POST" })
  .validator((d: unknown) => EventInput.parse(d))
  .handler(async ({ data }) => {
    const admin = await requireAdmin();
    const id = crypto.randomUUID();
    await db.insert(eventTable).values({
      id,
      name: data.name,
      startsAt: new Date(data.startsAt),
      endsAt: new Date(data.endsAt),
      inviteCode: newInviteCode(),
      createdBy: admin.id,
    });
    return { eventId: id };
  });

export const adminUpdateEvent = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.intersection(EventId, EventInput).parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const outside = await db
      .select({ id: sprintTable.id })
      .from(sprintTable)
      .where(
        and(
          eq(sprintTable.eventId, data.eventId),
          or(lt(sprintTable.startsAt, new Date(data.startsAt)), gt(sprintTable.endsAt, new Date(data.endsAt))),
        ),
      );
    if (outside.length > 0) throw new Error("Noen sprinter ligger utenfor de nye tidene. Flytt eller slett dem først.");
    await db
      .update(eventTable)
      .set({ name: data.name, startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt) })
      .where(eq(eventTable.id, data.eventId));
    return { ok: true };
  });

export const adminNewInviteCode = createServerFn({ method: "POST" })
  .validator((d: unknown) => EventId.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const inviteCode = newInviteCode();
    await db.update(eventTable).set({ inviteCode }).where(eq(eventTable.id, data.eventId));
    return { inviteCode };
  });

export const adminDeleteEvent = createServerFn({ method: "POST" })
  .validator((d: unknown) => EventId.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await db.delete(eventTable).where(eq(eventTable.id, data.eventId));
    return { ok: true };
  });

/** Takes someone out of the event, with their team place and their issues. */
export const adminRemoveFromEvent = createServerFn({ method: "POST" })
  .validator((d: unknown) => EventId.extend({ userId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await db.transaction(async (tx) => {
      await tx
        .delete(teamMember)
        .where(and(eq(teamMember.eventId, data.eventId), eq(teamMember.userId, data.userId)));
      await tx
        .delete(issueTable)
        .where(and(eq(issueTable.eventId, data.eventId), eq(issueTable.userId, data.userId)));
      await tx
        .delete(eventMember)
        .where(and(eq(eventMember.eventId, data.eventId), eq(eventMember.userId, data.userId)));
    });
    return { ok: true };
  });

/**
 * Everything about an event as one JSON document: the raw rows plus the
 * computed standings, so results can be looked at (or recalculated) later.
 */
export const adminExportEvent = createServerFn({ method: "GET" })
  .validator((d: unknown) => EventId.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const ev = await loadEventData(data.eventId);
    const now = Date.now();
    const stats = computeStats(ev, now, true);
    return {
      exportedAt: new Date(now).toISOString(),
      event: {
        id: ev.event.id,
        name: ev.event.name,
        startsAt: ev.event.startsAt.toISOString(),
        endsAt: ev.event.endsAt.toISOString(),
      },
      participants: ev.participants.map((p) => ({
        id: p.id,
        name: p.name,
        username: p.username,
        teamId: p.teamId,
        joinedAt: new Date(p.joinedAt).toISOString(),
      })),
      sprints: ev.sprints.map((sp) => ({
        id: sp.id,
        name: sp.name,
        startsAt: new Date(sp.startsAt).toISOString(),
        endsAt: new Date(sp.endsAt).toISOString(),
      })),
      teams: ev.teams.map((t) => ({ id: t.id, name: t.name, memberIds: t.members.map((m) => m.id) })),
      issues: ev.issues.map((i) => ({
        ...i,
        createdAt: new Date(i.createdAt).toISOString(),
        completedAt: i.completedAt ? new Date(i.completedAt).toISOString() : null,
      })),
      standings: {
        people: stats.people.map((p, i) => ({
          rank: i + 1,
          userId: p.user.id,
          name: p.user.name,
          teamId: p.teamId,
          pointsClosed: p.pointsClosed,
          pointsTotal: p.pointsTotal,
          drinksClosed: p.drinksClosed,
          alcoholUnits: p.alcoholUnits,
          ahead: p.ahead,
          peakPromille: p.peakPromille,
        })),
        teams: stats.teams.map((t, i) => ({
          rank: i + 1,
          teamId: t.team.id,
          name: t.team.name,
          pointsClosed: t.pointsClosed,
          pointsTotal: t.pointsTotal,
          ahead: t.ahead,
          score: t.score,
        })),
      },
    };
  });
