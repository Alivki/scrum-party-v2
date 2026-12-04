import { getRequest } from "@tanstack/react-start/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { auth } from "~/lib/auth.server";
import { db } from "~/lib/db";
import {
  event as eventTable,
  eventMember,
  issue as issueTable,
  sprint as sprintTable,
  user as userTable,
} from "~/lib/db/schema";
import { effectiveSprints, nextSprint, runningSprint, type SprintWindow } from "~/lib/sprint";
import type {
  CurrentUser,
  EventInfo,
  Gender,
  Issue,
  IssueStatus,
  PublicUser,
  Stomach,
} from "~/lib/types";

export async function getSessionUser() {
  const req = getRequest();
  if (!req) return null;
  const session = await auth.api.getSession({ headers: req.headers });
  return session?.user ?? null;
}

export async function requireUser() {
  const u = await getSessionUser();
  if (!u) throw new Error("Ikke pålogget.");
  return u as typeof u & { role?: string | null };
}

export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") throw new Error("Kun for admin.");
  return u;
}

export const isAdmin = (u: { role?: string | null }) => u.role === "admin";

export async function findEvent(eventId: string) {
  const [row] = await db
    .select()
    .from(eventTable)
    .where(eq(eventTable.id, eventId))
    .limit(1);
  if (!row) throw new Error("Fant ikke arrangementet.");
  return row;
}

export async function isEventMember(eventId: string, userId: string) {
  const [row] = await db
    .select({ userId: eventMember.userId })
    .from(eventMember)
    .where(and(eq(eventMember.eventId, eventId), eq(eventMember.userId, userId)))
    .limit(1);
  return !!row;
}

/** Admins can see every event; everyone else only the ones they've joined. */
export async function requireEventAccess(eventId: string) {
  const user = await requireUser();
  const event = await findEvent(eventId);
  const admin = isAdmin(user);
  const member = await isEventMember(eventId, user.id);
  if (!admin && !member) throw new Error("Du er ikke med på dette arrangementet.");
  return { user, event, admin, member };
}

export async function requireEventMember(eventId: string) {
  const access = await requireEventAccess(eventId);
  if (!access.member) throw new Error("Du er ikke med på dette arrangementet.");
  return access;
}

export function toPublicUser(r: typeof userTable.$inferSelect): PublicUser {
  return {
    id: r.id,
    name: r.displayUsername || r.name,
    username: r.username ?? null,
    avatar: r.avatar ?? null,
    role: r.role === "admin" ? "admin" : "user",
  };
}

export function toCurrentUser(r: typeof userTable.$inferSelect): CurrentUser {
  const gender = r.gender === "male" || r.gender === "female" ? (r.gender as Gender) : null;
  return {
    ...toPublicUser(r),
    gender,
    weightKg: r.weightKg ?? null,
    heightCm: r.heightCm ?? null,
    stomach: (["empty", "moderate", "full"].includes(r.stomach)
      ? r.stomach
      : "moderate") as Stomach,
    profileComplete: gender !== null && !!r.weightKg,
  };
}

export function toEventInfo(
  r: typeof eventTable.$inferSelect,
  memberCount: number,
  withCode: boolean,
): EventInfo {
  return {
    id: r.id,
    name: r.name,
    startsAt: r.startsAt.getTime(),
    endsAt: r.endsAt.getTime(),
    memberCount,
    inviteCode: withCode ? r.inviteCode : null,
  };
}

export async function loadSprints(event: typeof eventTable.$inferSelect) {
  const rows = await db.select().from(sprintTable).where(eq(sprintTable.eventId, event.id));
  const explicit = rows.map((r) => ({
    id: r.id,
    name: r.name,
    startsAt: r.startsAt.getTime(),
    endsAt: r.endsAt.getTime(),
  }));
  return {
    sprints: effectiveSprints(
      { name: event.name, startsAt: event.startsAt.getTime(), endsAt: event.endsAt.getTime() },
      explicit,
    ),
    hasSprints: explicit.length > 0,
  };
}

/**
 * Moves open issues out of sprints that are over and into the one running
 * (or the next, in a break), so the stored sprint matches where they count.
 * Cheap enough to run on every read: it only touches rows that need it.
 */
export async function carryOverIssues(eventId: string, sprints: SprintWindow[], now: number) {
  const target = runningSprint(sprints, now) ?? nextSprint(sprints, now);
  if (!target || target.id === "event") return;
  const ended = sprints.filter((s) => s.endsAt < now && s.id !== "event").map((s) => s.id);
  if (ended.length === 0) return;
  await db
    .update(issueTable)
    .set({ sprintId: target.id })
    .where(
      and(eq(issueTable.eventId, eventId), ne(issueTable.status, "done"), inArray(issueTable.sprintId, ended)),
    );
}

export function toIssue(r: typeof issueTable.$inferSelect): Issue {
  return {
    id: r.id,
    eventId: r.eventId,
    userId: r.userId,
    sprintId: r.sprintId ?? null,
    title: r.title,
    storyPoints: r.storyPoints,
    drinkName: r.drinkName,
    drinkType: r.drinkType,
    drinkSizeMl: r.drinkSizeMl,
    alcoholPercent: r.alcoholPercent,
    status: r.status as IssueStatus,
    position: r.position,
    completedAt: r.completedAt?.getTime() ?? null,
    createdAt: r.createdAt.getTime(),
  };
}

// No 0/O or 1/I/L, so codes survive being read off a projector.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function normalizeInviteCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
