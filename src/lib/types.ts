import type { Burndown } from "~/lib/sprint";
import type { PromilleSeries } from "~/lib/promille";

export type IssueStatus = "todo" | "in_progress" | "blocked" | "review" | "done";

export const ISSUE_STATUSES: IssueStatus[] = [
  "todo",
  "in_progress",
  "blocked",
  "review",
  "done",
];

export const STATUS_LABEL: Record<IssueStatus, string> = {
  todo: "Backlog",
  in_progress: "Pågår",
  blocked: "Blokkert",
  review: "Review",
  done: "Ferdig",
};

export type Gender = "male" | "female";
export type Stomach = "empty" | "moderate" | "full";

export const GENDER_LABEL: Record<Gender, string> = {
  male: "Mann",
  female: "Kvinne",
};

export const STOMACH_LABEL: Record<Stomach, string> = {
  empty: "Tom mage",
  moderate: "Litt mat",
  full: "Full mage",
};

/** What everyone can see about a person. */
export interface PublicUser {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  role: "user" | "admin";
}

/** The signed-in user, with their own profile. */
export interface CurrentUser extends PublicUser {
  gender: Gender | null;
  weightKg: number | null;
  heightCm: number | null;
  stomach: Stomach;
  profileComplete: boolean;
}

export interface EventInfo {
  id: string;
  name: string;
  startsAt: number;
  endsAt: number;
  memberCount: number;
  /** Only sent to admins. */
  inviteCode: string | null;
}

export interface SprintInfo {
  /** "event" for the implicit single sprint of an event without sprints. */
  id: string;
  name: string;
  startsAt: number;
  endsAt: number;
}

export interface EventView {
  event: EventInfo;
  /** In order. Always at least one: an event without sprints is one sprint. */
  sprints: SprintInfo[];
  /** Whether the admin has set up sprints, rather than the implicit one. */
  hasSprints: boolean;
  isAdmin: boolean;
  isMember: boolean;
  myTeamId: string | null;
}

export interface Team {
  id: string;
  eventId: string;
  name: string;
  members: PublicUser[];
}

export interface Participant extends PublicUser {
  teamId: string | null;
  joinedAt: number;
}

export interface Issue {
  id: string;
  eventId: string;
  userId: string;
  /** The sprint it's planned for; null when the event has no sprints. */
  sprintId: string | null;
  title: string;
  storyPoints: number;
  drinkName: string;
  drinkType: string;
  drinkSizeMl: number;
  alcoholPercent: number;
  status: IssueStatus;
  position: number;
  completedAt: number | null;
  createdAt: number;
}

export interface IssueWithUser extends Issue {
  user: PublicUser;
}

export interface LeaderboardEntry {
  user: PublicUser;
  teamId: string | null;
  pointsClosed: number;
  pointsTotal: number;
  drinksClosed: number;
  alcoholUnits: number;
  /** Null when the person hasn't filled in their profile. */
  promille: number | null;
  /** Highest estimate during the event; only worked out once it's over. */
  peakPromille: number | null;
  ahead: number;
}

export interface TeamStanding {
  team: Team;
  pointsClosed: number;
  pointsTotal: number;
  ahead: number;
  score: number;
}

export interface EventStats {
  people: LeaderboardEntry[];
  teams: TeamStanding[];
}

export type BurndownScope =
  | { kind: "all" }
  | { kind: "team"; teamId: string }
  | { kind: "user"; userId: string };

export type { Burndown, PromilleSeries };
