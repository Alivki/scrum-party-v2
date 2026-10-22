import { queryOptions } from "@tanstack/react-query";
import { getEvent, listMyEvents } from "~/lib/fns/events";
import { listIssues } from "~/lib/fns/issues";
import { getBurndown, getEventStats, getPromille, getTeamBurndowns } from "~/lib/fns/stats";
import { listTeams } from "~/lib/fns/teams";
import type { BurndownScope } from "~/lib/types";

// "Real-time" is polling, as in v1.
const LIVE = 10_000;

export const q = {
  myEvents: () =>
    queryOptions({ queryKey: ["events"], queryFn: () => listMyEvents() }),
  event: (eventId: string) =>
    queryOptions({
      queryKey: ["event", eventId],
      queryFn: () => getEvent({ data: { eventId } }),
      refetchInterval: 30_000,
    }),
  issues: (eventId: string, userId?: string) =>
    queryOptions({
      queryKey: ["issues", eventId, userId ?? "all"],
      queryFn: () => listIssues({ data: { eventId, userId } }),
      refetchInterval: 8_000,
    }),
  stats: (eventId: string) =>
    queryOptions({
      queryKey: ["stats", eventId],
      queryFn: () => getEventStats({ data: { eventId } }),
      refetchInterval: LIVE,
    }),
  teams: (eventId: string) =>
    queryOptions({
      queryKey: ["teams", eventId],
      queryFn: () => listTeams({ data: { eventId } }),
      refetchInterval: 15_000,
    }),
  /** `sprintId` is a sprint's id, or "all" for the whole event. */
  burndown: (eventId: string, scope: BurndownScope, sprintId = "all") =>
    queryOptions({
      queryKey: ["burndown", eventId, scope, sprintId],
      queryFn: () => getBurndown({ data: { eventId, scope, sprintId } }),
      refetchInterval: LIVE,
    }),
  teamBurndowns: (eventId: string, sprintId = "all") =>
    queryOptions({
      queryKey: ["burndown", eventId, "teams", sprintId],
      queryFn: () => getTeamBurndowns({ data: { eventId, sprintId } }),
      refetchInterval: LIVE,
    }),
  promille: (eventId: string, userId: string) =>
    queryOptions({
      queryKey: ["promille", eventId, userId],
      queryFn: () => getPromille({ data: { eventId, userId } }),
      refetchInterval: 30_000,
    }),
};

/** Query keys to refresh after anything on the board changes. */
export const BOARD_KEYS = [["issues"], ["stats"], ["burndown"], ["promille"]] as const;
