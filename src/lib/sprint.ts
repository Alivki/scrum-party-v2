/**
 * Pure sprint maths: story points, the burndown over an event's window, and
 * how far ahead or behind the ideal line someone (or a team) is.
 *
 * Kept free of the database and React so it runs the same on the server, in
 * the browser and in `bun test`.
 */

export function calcAlcoholUnits(sizeMl: number, percent: number) {
  // grams of pure alcohol / 10 (Norwegian "alkoholenheter")
  return Math.round(((sizeMl * (percent / 100) * 0.789) / 10) * 10) / 10;
}

/** 2.7 points per alcohol unit, clamped to [0, 15]. Water is 0. */
export function calcStoryPoints(sizeMl: number, percent: number) {
  if (!Number.isFinite(sizeMl) || !Number.isFinite(percent)) return 0;
  if (sizeMl <= 0 || percent <= 0) return 0;
  const units = calcAlcoholUnits(sizeMl, percent);
  return Math.max(0, Math.min(15, Math.round(units * 2.7)));
}

export type SprintPhase = "before" | "running" | "after";

export interface TimeWindow {
  startsAt: number;
  endsAt: number;
}

export function sprintPhase(window: TimeWindow, now: number): SprintPhase {
  if (now < window.startsAt) return "before";
  if (now > window.endsAt) return "after";
  return "running";
}

export interface SprintWindow extends TimeWindow {
  /** "event" for the implicit single sprint of an event without sprints. */
  id: string;
  name: string;
}

/** The event's sprints in order; an event without any is one sprint. */
export function effectiveSprints(
  event: TimeWindow & { name: string },
  sprints: SprintWindow[],
): SprintWindow[] {
  if (sprints.length === 0) {
    return [{ id: "event", name: event.name, startsAt: event.startsAt, endsAt: event.endsAt }];
  }
  return [...sprints].sort((a, b) => a.startsAt - b.startsAt);
}

export function runningSprint(sprints: SprintWindow[], now: number) {
  return sprints.find((s) => sprintPhase(s, now) === "running") ?? null;
}

export function nextSprint(sprints: SprintWindow[], now: number) {
  return sprints.find((s) => s.startsAt > now) ?? null;
}

/** The sprint to show by default: the one running, else the next, else the last. */
export function defaultSprint(sprints: SprintWindow[], now: number) {
  return runningSprint(sprints, now) ?? nextSprint(sprints, now) ?? sprints.at(-1)!;
}

/** Issues can only be closed (or re-opened) while a sprint is running. */
export function canChangeDone(sprints: SprintWindow[], now: number) {
  return runningSprint(sprints, now) !== null;
}

/** Why Ferdig is locked at `now`, or null while a sprint is running. */
export function doneLockMessage(sprints: SprintWindow[], now: number): string {
  if (runningSprint(sprints, now)) return "";
  const next = nextSprint(sprints, now);
  if (!next) return "Arrangementet er ferdig. Ferdig-kolonnen er låst.";
  if (next === sprints[0]) return "Sprinten har ikke startet. Issues kan ikke lukkes ennå.";
  return `Pause mellom sprinter. Issues kan lukkes igjen når ${next.name} starter.`;
}

/** Why nothing on the board can move at `now`, or "" if it can: before the start it's locked. */
export function boardLockMessage(event: TimeWindow, now: number): string {
  return now < event.startsAt ? "Arrangementet har ikke startet. Brettet er låst til da." : "";
}

type SprintedIssue = { sprintId: string | null; completedAt: number | null };

/**
 * Why this issue can't be closed or re-opened at `now`, or "" if it can. On
 * top of Ferdig being locked between sprints, only issues in the running
 * sprint can be closed: work planned for a later sprint waits for it.
 */
export function issueDoneLockMessage(issue: SprintedIssue, sprints: SprintWindow[], now: number): string {
  const locked = doneLockMessage(sprints, now);
  if (locked) return locked;
  const running = runningSprint(sprints, now)!;
  const id = issueSprintId(issue, sprints, now);
  if (id === running.id) return "";
  const name = sprints.find((s) => s.id === id)?.name ?? "en annen sprint";
  return `Issuen er planlagt for ${name}. Den kan lukkes når ${name} starter.`;
}

/**
 * Why this issue can't be moved at all at `now`, or "" if it can: an issue
 * planned for a sprint that hasn't started stays put until that sprint starts.
 */
export function issueMoveLockMessage(issue: SprintedIssue, sprints: SprintWindow[], now: number): string {
  const id = issueSprintId(issue, sprints, now);
  const sprint = sprints.find((s) => s.id === id);
  if (!sprint || sprint.startsAt <= now) return "";
  return `Issuen er planlagt for ${sprint.name}. Den kan flyttes når ${sprint.name} starter.`;
}

/**
 * The sprint an issue counts in. Usually the one it's planned for, but an
 * open issue whose sprint is over carries over to the one running now (or the
 * next, in a break). Issues without a sprint (from before the event had
 * sprints, or whose sprint was deleted) go by time: closed ones to the sprint
 * they were closed in, open ones to the sprint running now, else the next,
 * else the last.
 */
export function issueSprintId(issue: SprintedIssue, sprints: SprintWindow[], now: number): string {
  const planned = issue.sprintId ? sprints.find((s) => s.id === issue.sprintId) : undefined;
  if (planned) {
    if (issue.completedAt !== null || planned.endsAt >= now) return planned.id;
    return (runningSprint(sprints, now) ?? nextSprint(sprints, now) ?? planned).id;
  }
  if (issue.completedAt !== null) {
    const at = issue.completedAt;
    return (sprints.findLast((s) => s.startsAt <= at) ?? sprints[0]!).id;
  }
  return defaultSprint(sprints, now).id;
}

/** The issues that count in a sprint. */
export function sprintIssues<T extends SprintedIssue>(
  issues: T[],
  sprint: SprintWindow,
  sprints: SprintWindow[],
  now: number,
): T[] {
  return issues.filter((i) => issueSprintId(i, sprints, now) === sprint.id);
}

/**
 * Tempo over the whole event: for every sprint that has started, how far ahead
 * of its ideal line it ended (or is now, for the one running). With one sprint
 * this is just that sprint's tempo.
 */
export function totalAhead(
  issues: (SprintedIssue & { storyPoints: number })[],
  sprints: SprintWindow[],
  now: number,
) {
  let sum = 0;
  for (const sprint of sprints) {
    if (sprint.startsAt > now) continue;
    sum += buildBurndown(sprintIssues(issues, sprint, sprints, now), sprint, now).ahead;
  }
  return Math.round(sum * 10) / 10;
}

export interface BurndownIssue {
  storyPoints: number;
  /** Only set for issues that are done. */
  completedAt: number | null;
}

export interface BurndownSample {
  t: number;
  /** Straight line from all the points in scope at the start down to zero at the end. */
  ideal: number;
  /** Points not yet closed. Null for samples after now. */
  remaining: number | null;
}

export interface Burndown {
  startsAt: number;
  endsAt: number;
  now: number;
  samples: BurndownSample[];
  /** Positive when ahead of the ideal line, negative when behind. At now, clamped to the window. */
  ahead: number;
  scope: number;
  remaining: number;
  /** How many issues are in scope, and how many of them are closed. */
  issues: number;
  issuesClosed: number;
}

// Sample spacing, picked so a window gets at most ~32 samples. Few enough
// that the smoothed line reads as a curve rather than a staircase.
const STEP_MINUTES = [5, 10, 15, 20, 30, 60, 120, 180, 360, 720];
const MAX_SAMPLES = 32;

function stepFor(spanMs: number) {
  for (const minutes of STEP_MINUTES) {
    if (spanMs / (minutes * 60_000) <= MAX_SAMPLES) return minutes * 60_000;
  }
  return STEP_MINUTES.at(-1)! * 60_000;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A classic burndown: the scope is every issue in the event now, the ideal
 * line runs straight from it to zero across the window, and the remaining
 * line drops as issues are closed. Logging a drink lifts both lines, so the
 * chart's history shifts up with it.
 *
 * `ahead` at now is the same as comparing against the scope at that moment:
 * adding an issue raises remaining by its points and the ideal by its points
 * times the share of time left, so you only fall behind for the part of the
 * sprint that's already gone — not for logging it.
 */
export function buildBurndown(
  issues: BurndownIssue[],
  window: TimeWindow,
  now: number,
): Burndown {
  const { startsAt, endsAt } = window;
  const span = Math.max(1, endsAt - startsAt);
  const clamp = (t: number) => Math.min(Math.max(t, startsAt), endsAt);

  const scope = issues.reduce((sum, i) => sum + i.storyPoints, 0);
  // Closing is blocked outside the window, so this clamp only matters for
  // data from before an admin moved the event's times.
  const closed = issues
    .filter((i) => i.completedAt !== null)
    .map((i) => ({ at: clamp(i.completedAt!), points: i.storyPoints }))
    .sort((a, b) => a.at - b.at);

  const remainingAt = (t: number) => {
    let burned = 0;
    for (const c of closed) {
      if (c.at > t) break;
      burned += c.points;
    }
    return scope - burned;
  };
  // Not rounded: rounding each sample to 0.1 made the straight line wobble on small scopes.
  const idealAt = (t: number) => scope * (1 - (clamp(t) - startsAt) / span);

  const times = new Set<number>([startsAt, endsAt]);
  const step = stepFor(span);
  for (let t = startsAt; t < endsAt; t += step) times.add(t);
  if (now > startsAt && now < endsAt) times.add(now);

  const samples = [...times]
    .sort((a, b) => a - b)
    .map((t) => ({ t, ideal: idealAt(t), remaining: t <= now ? remainingAt(t) : null }));

  const nowInWindow = clamp(now);
  const remaining = remainingAt(nowInWindow);
  return {
    startsAt,
    endsAt,
    now,
    samples,
    ahead: now < startsAt ? 0 : round1(idealAt(nowInWindow) - remaining),
    scope,
    remaining,
    issues: issues.length,
    issuesClosed: closed.length,
  };
}

/**
 * A team's score: the points its members have closed, plus how far ahead of
 * its burndown's ideal line it is (minus when behind). At the end of the event
 * the ideal is zero, so every unfinished point counts against the team.
 */
export function teamScore(pointsClosed: number, ahead: number) {
  return pointsClosed + Math.round(ahead);
}
