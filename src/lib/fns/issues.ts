import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, max } from "drizzle-orm";
import { z } from "zod";
import { DRINK_TYPES } from "~/lib/bac";
import { db } from "~/lib/db";
import { issue as issueTable, sprint as sprintTable, user as userTable } from "~/lib/db/schema";
import {
  carryOverIssues,
  findEvent,
  requireEventAccess,
  requireEventMember,
  requireUser,
  isAdmin,
  loadSprints,
  toIssue,
  toPublicUser,
} from "~/lib/guards.server";
import { boardLockMessage, calcStoryPoints, issueDoneLockMessage, issueMoveLockMessage, runningSprint, sprintPhase } from "~/lib/sprint";
import type { IssueWithUser } from "~/lib/types";

const Drink = {
  /** Null in events without sprints. */
  sprintId: z.string().min(1).nullable().default(null),
  title: z.string().trim().min(1).max(120),
  drinkName: z.string().trim().min(1).max(60),
  drinkType: z.enum(DRINK_TYPES),
  drinkSizeMl: z.number().int().min(10).max(3000),
  alcoholPercent: z.number().min(0).max(96),
};

const Status = z.enum(["todo", "in_progress", "blocked", "review", "done"]);

export const listIssues = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z.object({ eventId: z.string().min(1), userId: z.string().min(1).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const { sprints } = await loadSprints(await findEvent(data.eventId));
    await carryOverIssues(data.eventId, sprints, Date.now());
    const where = data.userId
      ? and(eq(issueTable.eventId, data.eventId), eq(issueTable.userId, data.userId))
      : eq(issueTable.eventId, data.eventId);
    const rows = await db
      .select({ issue: issueTable, user: userTable })
      .from(issueTable)
      .innerJoin(userTable, eq(issueTable.userId, userTable.id))
      .where(where)
      .orderBy(asc(issueTable.position), asc(issueTable.createdAt));
    return rows.map((r): IssueWithUser => ({ ...toIssue(r.issue), user: toPublicUser(r.user) }));
  });

/** Issues can be logged any time before the event ends, also before it starts. */
export const createIssues = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        eventId: z.string().min(1),
        ...Drink,
        quantity: z.number().int().min(1).max(20).default(1),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { user, event } = await requireEventMember(data.eventId);
    if (sprintPhase({ startsAt: event.startsAt.getTime(), endsAt: event.endsAt.getTime() }, Date.now()) === "after") {
      throw new Error("Sprinten er avsluttet.");
    }
    await checkSprint(data.sprintId, data.eventId);
    const storyPoints = calcStoryPoints(data.drinkSizeMl, data.alcoholPercent);
    const [top] = await db
      .select({ max: max(issueTable.position) })
      .from(issueTable)
      .where(
        and(
          eq(issueTable.eventId, data.eventId),
          eq(issueTable.userId, user.id),
          eq(issueTable.status, "todo"),
        ),
      );
    const start = (top?.max ?? -1) + 1;
    const now = Date.now();
    const rows = Array.from({ length: data.quantity }, (_, i) => ({
      id: crypto.randomUUID(),
      eventId: data.eventId,
      userId: user.id,
      sprintId: data.sprintId,
      title: data.title,
      storyPoints,
      drinkName: data.drinkName,
      drinkType: data.drinkType,
      drinkSizeMl: data.drinkSizeMl,
      alcoholPercent: data.alcoholPercent,
      status: "todo",
      position: start + i,
      // 1 ms apart so they keep their order.
      createdAt: new Date(now + i),
    }));
    const created = await db.insert(issueTable).values(rows).returning();
    return created.map(toIssue);
  });

/** A sprint id sent by the client must be one of the event's sprints. */
async function checkSprint(sprintId: string | null, eventId: string) {
  if (!sprintId) return;
  const [row] = await db
    .select({ id: sprintTable.id })
    .from(sprintTable)
    .where(and(eq(sprintTable.id, sprintId), eq(sprintTable.eventId, eventId)));
  if (!row) throw new Error("Ukjent sprint.");
}

async function anyIssue(id: string) {
  const [row] = await db.select().from(issueTable).where(eq(issueTable.id, id));
  if (!row) throw new Error("Fant ikke issuen.");
  return row;
}

async function ownIssue(id: string, userId: string) {
  const [row] = await db.select().from(issueTable).where(eq(issueTable.id, id));
  if (!row) throw new Error("Fant ikke issuen.");
  if (row.userId !== userId) throw new Error("Ikke din issue.");
  return row;
}

/** Your own issues; admins can edit anyone's. Points are recalculated. */
export const updateIssue = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().min(1), ...Drink }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    const [existing] = await db.select().from(issueTable).where(eq(issueTable.id, data.id));
    if (!existing) throw new Error("Fant ikke issuen.");
    if (!isAdmin(u) && existing.userId !== u.id) throw new Error("Ikke din issue.");
    await checkSprint(data.sprintId, existing.eventId);
    const { id, ...fields } = data;
    const [row] = await db
      .update(issueTable)
      .set({ ...fields, storyPoints: calcStoryPoints(data.drinkSizeMl, data.alcoholPercent) })
      .where(eq(issueTable.id, id))
      .returning();
    if (!row) throw new Error("Fant ikke issuen.");
    return toIssue(row);
  });

export const deleteIssue = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    if (isAdmin(u)) {
      await db.delete(issueTable).where(eq(issueTable.id, data.id));
    } else {
      await ownIssue(data.id, u.id);
      await db.delete(issueTable).where(eq(issueTable.id, data.id));
    }
    return { ok: true };
  });

export const moveIssue = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ id: z.string().min(1), status: Status, position: z.number().int().min(0) }).parse(d),
  )
  .handler(async ({ data }) => {
    const u = await requireUser();
    const admin = isAdmin(u);
    // Admins can move anyone's issue, any time; the locks below are for players.
    const existing = admin ? await anyIssue(data.id) : await ownIssue(data.id, u.id);
    const event = await findEvent(existing.eventId);
    const { sprints } = await loadSprints(event);
    const now = Date.now();
    if (!admin) {
      const locked =
        boardLockMessage({ startsAt: event.startsAt.getTime(), endsAt: event.endsAt.getTime() }, now) ||
        issueMoveLockMessage(toIssue(existing), sprints, now) ||
        ((existing.status === "done") !== (data.status === "done")
          ? issueDoneLockMessage(toIssue(existing), sprints, now)
          : "");
      if (locked) throw new Error(locked);
    }
    const completedAt = data.status === "done" ? (existing.completedAt ?? new Date()) : null;
    // Closing an issue pins it to the sprint that's running, so work carried
    // over from an earlier sprint counts where it was done.
    const running = runningSprint(sprints, now);
    const sprintId =
      data.status === "done" && existing.status !== "done" && running && running.id !== "event"
        ? running.id
        : existing.sprintId;
    const [row] = await db
      .update(issueTable)
      .set({ status: data.status, position: data.position, completedAt, sprintId })
      .where(eq(issueTable.id, data.id))
      .returning();
    return toIssue(row!);
  });
