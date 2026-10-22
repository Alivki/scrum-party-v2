import { createServerFn } from "@tanstack/react-start";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/lib/db";
import { issue as issueTable, sprint as sprintTable } from "~/lib/db/schema";
import { findEvent, requireAdmin } from "~/lib/guards.server";
import { issueSprintId } from "~/lib/sprint";

const SprintInput = z
  .object({
    name: z.string().trim().min(1).max(60),
    startsAt: z.number().int(),
    endsAt: z.number().int(),
  })
  .refine((s) => s.endsAt > s.startsAt, { message: "Slutt må være etter start." });

/** Sprints must lie inside their event and must not overlap each other. */
async function checkWindow(eventId: string, startsAt: number, endsAt: number, ignoreId?: string) {
  const event = await findEvent(eventId);
  if (startsAt < event.startsAt.getTime() || endsAt > event.endsAt.getTime()) {
    throw new Error("Sprinten må ligge innenfor arrangementets tider.");
  }
  const others = await db
    .select()
    .from(sprintTable)
    .where(
      ignoreId
        ? and(eq(sprintTable.eventId, eventId), ne(sprintTable.id, ignoreId))
        : eq(sprintTable.eventId, eventId),
    );
  const clash = others.find((o) => startsAt < o.endsAt.getTime() && endsAt > o.startsAt.getTime());
  if (clash) throw new Error(`Overlapper med ${clash.name}.`);
}

export const adminCreateSprint = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.intersection(z.object({ eventId: z.string().min(1) }), SprintInput).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await checkWindow(data.eventId, data.startsAt, data.endsAt);
    const id = crypto.randomUUID();
    await db.insert(sprintTable).values({
      id,
      eventId: data.eventId,
      name: data.name,
      startsAt: new Date(data.startsAt),
      endsAt: new Date(data.endsAt),
    });
    return { sprintId: id };
  });

export const adminUpdateSprint = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.intersection(z.object({ sprintId: z.string().min(1) }), SprintInput).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const [existing] = await db.select().from(sprintTable).where(eq(sprintTable.id, data.sprintId));
    if (!existing) throw new Error("Fant ikke sprinten.");
    await checkWindow(existing.eventId, data.startsAt, data.endsAt, existing.id);
    await db
      .update(sprintTable)
      .set({ name: data.name, startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt) })
      .where(eq(sprintTable.id, data.sprintId));
    return { ok: true };
  });

export const adminDeleteSprint = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ sprintId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    await db.delete(sprintTable).where(eq(sprintTable.id, data.sprintId));
    return { ok: true };
  });

/**
 * Replaces the event's sprints with `count` back-to-back sprints of equal
 * length, optionally with a break between them, and plans the event's issues
 * into them.
 */
export const adminSplitIntoSprints = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        eventId: z.string().min(1),
        count: z.number().int().min(1).max(20),
        breakMinutes: z.number().int().min(0).max(240).default(0),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const event = await findEvent(data.eventId);
    const start = event.startsAt.getTime();
    const breakMs = data.breakMinutes * 60_000;
    const length = (event.endsAt.getTime() - start - breakMs * (data.count - 1)) / data.count;
    if (length < 5 * 60_000) throw new Error("For mange sprinter (eller for lange pauser) for arrangementet.");
    // Whole minutes, so the times read cleanly. Each boundary is rounded once,
    // from the exact value, so back-to-back sprints meet without overlapping.
    const minute = 60_000;
    const round = (t: number) => Math.round(t / minute) * minute;
    const rows = Array.from({ length: data.count }, (_, i) => {
      const s = round(start + i * (length + breakMs));
      const e = i === data.count - 1 ? event.endsAt.getTime() : round(start + i * (length + breakMs) + length);
      return {
        id: crypto.randomUUID(),
        eventId: event.id,
        name: `Sprint ${i + 1}`,
        startsAt: new Date(s),
        endsAt: new Date(e),
      };
    });
    // Existing issues are planned into the new sprints: closed ones into the
    // sprint they were closed in, open ones into the sprint running now (or the
    // next). Otherwise they'd follow the clock and move as sprints end.
    const issues = await db.select().from(issueTable).where(eq(issueTable.eventId, event.id));
    const windows = rows.map((r) => ({
      id: r.id,
      name: r.name,
      startsAt: r.startsAt.getTime(),
      endsAt: r.endsAt.getTime(),
    }));
    const now = Date.now();
    await db.transaction(async (tx) => {
      await tx.delete(sprintTable).where(eq(sprintTable.eventId, event.id));
      await tx.insert(sprintTable).values(rows);
      for (const i of issues) {
        const sprintId = issueSprintId(
          { sprintId: null, completedAt: i.completedAt?.getTime() ?? null },
          windows,
          now,
        );
        await tx.update(issueTable).set({ sprintId }).where(eq(issueTable.id, i.id));
      }
    });
    return { ok: true };
  });
