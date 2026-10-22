import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/lib/db";
import { team as teamTable, teamMember } from "~/lib/db/schema";
import { loadEventData } from "~/lib/event-stats.server";
import {
  isEventMember,
  requireAdmin,
  requireEventAccess,
  requireEventMember,
  requireUser,
} from "~/lib/guards.server";

const TeamName = z.string().trim().min(1).max(40);

async function findTeam(teamId: string) {
  const [row] = await db.select().from(teamTable).where(eq(teamTable.id, teamId));
  if (!row) throw new Error("Fant ikke teamet.");
  return row;
}

async function currentTeam(eventId: string, userId: string) {
  const [row] = await db
    .select()
    .from(teamMember)
    .where(and(eq(teamMember.eventId, eventId), eq(teamMember.userId, userId)));
  return row ?? null;
}

async function insertTeam(eventId: string, name: string, createdBy: string) {
  const id = crypto.randomUUID();
  try {
    await db.insert(teamTable).values({ id, eventId, name, createdBy });
  } catch {
    throw new Error("Det finnes allerede et team med det navnet.");
  }
  return id;
}

export const listTeams = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ eventId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const ev = await loadEventData(data.eventId);
    return { teams: ev.teams, participants: ev.participants };
  });

/** Creates a team and puts you in it. You can only be on one team per event. */
export const createTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ eventId: z.string().min(1), name: TeamName }).parse(d),
  )
  .handler(async ({ data }) => {
    const { user } = await requireEventMember(data.eventId);
    if (await currentTeam(data.eventId, user.id)) {
      throw new Error("Du er allerede på et team. Forlat det først.");
    }
    const teamId = await insertTeam(data.eventId, data.name, user.id);
    await db.insert(teamMember).values({ teamId, eventId: data.eventId, userId: user.id });
    return { teamId };
  });

export const joinTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ teamId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const t = await findTeam(data.teamId);
    const { user } = await requireEventMember(t.eventId);
    if (await currentTeam(t.eventId, user.id)) {
      throw new Error("Du er allerede på et team. Forlat det først.");
    }
    await db.insert(teamMember).values({ teamId: t.id, eventId: t.eventId, userId: user.id });
    return { ok: true };
  });

/* --------------------------------- Admin ---------------------------------- */

export const adminCreateTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ eventId: z.string().min(1), name: TeamName }).parse(d),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin();
    return { teamId: await insertTeam(data.eventId, data.name, admin.id) };
  });

export const adminRenameTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ teamId: z.string().min(1), name: TeamName }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    try {
      await db.update(teamTable).set({ name: data.name }).where(eq(teamTable.id, data.teamId));
    } catch {
      throw new Error("Det finnes allerede et team med det navnet.");
    }
    return { ok: true };
  });

export const adminDeleteTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ teamId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await db.delete(teamTable).where(eq(teamTable.id, data.teamId));
    return { ok: true };
  });

/** Puts someone on a team, moving them off any other team in the event. */
export const adminAddToTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ teamId: z.string().min(1), userId: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const t = await findTeam(data.teamId);
    if (!(await isEventMember(t.eventId, data.userId))) {
      throw new Error("Personen er ikke med på arrangementet.");
    }
    await db.transaction(async (tx) => {
      await tx
        .delete(teamMember)
        .where(and(eq(teamMember.eventId, t.eventId), eq(teamMember.userId, data.userId)));
      await tx.insert(teamMember).values({ teamId: t.id, eventId: t.eventId, userId: data.userId });
    });
    return { ok: true };
  });

export const adminRemoveFromTeam = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ teamId: z.string().min(1), userId: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    await db
      .delete(teamMember)
      .where(and(eq(teamMember.teamId, data.teamId), eq(teamMember.userId, data.userId)));
    return { ok: true };
  });
