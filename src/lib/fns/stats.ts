import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { burndownFor, computeStats, loadEventData } from "~/lib/event-stats.server";
import { requireEventAccess } from "~/lib/guards.server";
import { promilleSeries } from "~/lib/promille";
import { sprintPhase } from "~/lib/sprint";
import type { BurndownScope } from "~/lib/types";

const EventId = z.object({ eventId: z.string().min(1) });

const Scope: z.ZodType<BurndownScope> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("team"), teamId: z.string().min(1) }),
  z.object({ kind: z.literal("user"), userId: z.string().min(1) }),
]);

/** Person and team leaderboards. Once the event is over they're the final results. */
export const getEventStats = createServerFn({ method: "GET" })
  .validator((d: unknown) => EventId.parse(d))
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const ev = await loadEventData(data.eventId);
    const now = Date.now();
    // The peak takes longer to work out and only means something afterwards.
    const finished = sprintPhase(ev.window, now) === "after";
    return computeStats(ev, now, finished);
  });

/** `sprintId` is a sprint's id, or "all" for the whole event. */
export const getBurndown = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    EventId.extend({ scope: Scope, sprintId: z.string().min(1).default("all") }).parse(d),
  )
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const ev = await loadEventData(data.eventId);
    return burndownFor(ev, data.scope, Date.now(), data.sprintId);
  });

/** Every team's burndown at once, for the admin's projector view. */
export const getTeamBurndowns = createServerFn({ method: "GET" })
  .validator((d: unknown) => EventId.extend({ sprintId: z.string().min(1).default("all") }).parse(d))
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const ev = await loadEventData(data.eventId);
    const now = Date.now();
    return ev.teams.map((team) => ({
      team: { id: team.id, name: team.name },
      burndown: burndownFor(ev, { kind: "team", teamId: team.id }, now, data.sprintId),
    }));
  });

export const getPromille = createServerFn({ method: "GET" })
  .validator((d: unknown) => EventId.extend({ userId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    await requireEventAccess(data.eventId);
    const ev = await loadEventData(data.eventId);
    const profile = ev.profiles.get(data.userId);
    if (!profile) throw new Error("Personen er ikke med på arrangementet.");
    const done = ev.issues.filter((i) => i.userId === data.userId && i.status === "done");
    return promilleSeries(profile, done, Date.now());
  });
