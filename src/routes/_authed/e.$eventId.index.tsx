import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, createFileRoute, redirect } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { AppShell } from "~/components/app-shell";
import { BacChart } from "~/components/charts/bac-chart";
import { BurndownChart } from "~/components/charts/burndown-chart";
import { useNow } from "~/components/event-status";
import { KanbanBoard, doneLockReason } from "~/components/kanban-board";
import {
  Masthead,
  PageTop,
  PhaseLine,
  Section,
  pointsStat,
  promilleStat,
  rankValue,
} from "~/components/layout";
import { UserAvatar } from "~/components/user-avatar";
import { PeopleLeaderboard, Promille, SCORE_EXPLAINER, TeamLeaderboard } from "~/components/leaderboards";
import { NewIssueButton } from "~/components/new-issue-button";
import { SprintPicker, useSprintChoice } from "~/components/sprint-picker";
import { Badge } from "~/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { bacZoneFor, formatPromille } from "~/lib/bac-zones";
import { q } from "~/lib/queries";
import { formatTime } from "~/lib/time";
import { useCurrentUser } from "~/lib/session";
import { issueSprintId, sprintPhase } from "~/lib/sprint";
import type { BurndownScope, CurrentUser, EventStats, EventView } from "~/lib/types";
import { errorMessage } from "~/lib/utils";

export const Route = createFileRoute("/_authed/e/$eventId/")({
  // Admins follow the event from the projector view.
  beforeLoad: ({ context, params }) => {
    if (context.user.role === "admin") {
      throw redirect({ to: "/e/$eventId/felles", params: { eventId: params.eventId } });
    }
  },
  component: EventPage,
});

function EventPage() {
  const { eventId } = Route.useParams();
  const { data: me } = useCurrentUser();
  const view = useQuery(q.event(eventId));
  const stats = useQuery(q.stats(eventId));
  const now = useNow(5_000);

  if (view.error) {
    return (
      <AppShell>
        <p className="text-sm text-destructive">{errorMessage(view.error)}</p>
      </AppShell>
    );
  }
  if (!view.data || !me) return <AppShell>Laster…</AppShell>;

  const { event, isAdmin, isMember, myTeamId } = view.data;
  const phase = now === null ? null : sprintPhase(event, now);
  // Picking a team is part of joining; nobody plays without one.
  if (isMember && !myTeamId && sprintPhase(event, Date.now()) !== "after") {
    return <Navigate to="/e/$eventId/team" params={{ eventId }} />;
  }

  return (
    <AppShell bleed>
      <PageTop event={event} isAdmin={isAdmin} />

      {isMember && <MyMasthead me={me} view={view.data} stats={stats.data} />}

      <div className="mx-auto max-w-7xl">
        {phase === "after" && stats.data && <Results stats={stats.data} myId={me.id} myTeamId={myTeamId} />}

        <div className={isMember ? "grid lg:grid-cols-2" : ""}>
          <BurndownSection eventId={eventId} view={view.data} meId={me.id} />
          {isMember && <PromilleSection eventId={eventId} userId={me.id} />}
        </div>

        <div className="grid lg:grid-cols-2">
          <Section title={phase === "after" ? "Team · sluttresultat" : "Team"}>
            <div className="space-y-3">
              <TeamLeaderboard eventId={eventId} teams={stats.data?.teams ?? []} highlightTeamId={myTeamId} />
              <p className="text-xs text-muted-foreground">{SCORE_EXPLAINER}</p>
            </div>
          </Section>
          <Section className="lg:border-l" title={phase === "after" ? "Personer · sluttresultat" : "Personer"}>
            <PeopleLeaderboard
              eventId={eventId}
              people={stats.data?.people ?? []}
              teams={stats.data?.teams.map((t) => t.team) ?? []}
              highlightUserId={me.id}
              showPeak={phase === "after"}
              compact
            />
          </Section>
        </div>

        {/* Admins look at boards through the person and team pages. */}
        {isMember && (
          <BoardSection eventId={eventId} view={view.data} meId={me.id} canAdd={phase !== "after"} />
        )}
      </div>
    </AppShell>
  );
}

function MyMasthead({ me, view, stats }: { me: CurrentUser; view: EventView; stats: EventStats | undefined }) {
  const eventId = view.event.id;
  const people = stats?.people ?? [];
  const index = people.findIndex((p) => p.user.id === me.id);
  const entry = people[index];
  const team = stats?.teams.find((t) => t.team.id === view.myTeamId)?.team;
  return (
    <Masthead
      identity={
        <>
          <UserAvatar user={me} className="size-16 text-lg md:size-20" />
          <div className="min-w-0">
            <h1 className="truncate text-3xl font-semibold md:text-4xl">{me.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{view.event.name}</span>
              <PhaseLine event={view.event} />
              {team && (
                <Badge variant="outline" asChild>
                  <Link to="/e/$eventId/t/$teamId" params={{ eventId, teamId: team.id }}>
                    {team.name}
                  </Link>
                </Badge>
              )}
            </div>
          </div>
        </>
      }
      stats={[
        { label: "Plassering", value: rankValue(index >= 0 ? index + 1 : null, people.length) },
        pointsStat({ closed: entry?.pointsClosed ?? 0, total: entry?.pointsTotal ?? 0 }),
        { label: "Enheter", value: (entry?.alcoholUnits ?? 0).toFixed(1) },
        promilleStat(entry?.promille ?? null),
      ]}
    />
  );
}

function BurndownSection({ eventId, view, meId }: { eventId: string; view: EventView; meId: string }) {
  const options: { id: string; label: string; scope: BurndownScope }[] = [
    ...(view.isMember ? [{ id: "me", label: "Meg", scope: { kind: "user" as const, userId: meId } }] : []),
    ...(view.myTeamId
      ? [{ id: "team", label: "Mitt team", scope: { kind: "team" as const, teamId: view.myTeamId } }]
      : []),
    { id: "all", label: "Alle", scope: { kind: "all" } },
  ];
  const [selected, setSelected] = useState(options[0]!.id);
  const current = options.find((o) => o.id === selected) ?? options[0]!;
  const [sprintId, setSprintId] = useSprintChoice(view);
  const burndown = useQuery(q.burndown(eventId, current.scope, sprintId));
  return (
    <Section
      title={
        <>
          Burndown{" "}
          {!!burndown.data?.scope && (
            <span className="text-sm font-normal text-muted-foreground">
              · {burndown.data.remaining} av {burndown.data.scope} poeng igjen
            </span>
          )}
        </>
      }
      right={
        <div className="flex flex-wrap items-center gap-2">
          <SprintPicker view={view} value={sprintId} onChange={setSprintId} />
          {options.length > 1 && (
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={current.id}
              onValueChange={(v) => v && setSelected(v)}
            >
              {options.map((o) => (
                <ToggleGroupItem key={o.id} value={o.id}>
                  {o.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </div>
      }
    >
      {burndown.data ? <BurndownChart burndown={burndown.data} height={280} /> : <div className="h-[300px]" />}
    </Section>
  );
}

function PromilleSection({ eventId, userId }: { eventId: string; userId: string }) {
  const promille = useQuery(q.promille(eventId, userId));
  const p = promille.data;
  return (
    <Section
      className="lg:border-l"
      title={
        <>
          Promille{" "}
          {p?.curve.length ? (
            <span className="text-sm font-normal text-muted-foreground">
              · nå {formatPromille(p.current.bac)} ({bacZoneFor(p.current.bac).label.toLowerCase()}), edru ca. kl.{" "}
              {formatTime(p.curve.at(-1)!.t)}
            </span>
          ) : null}
        </>
      }
    >
      {p ? <BacChart series={p} height={280} /> : <div className="h-[300px]" />}
    </Section>
  );
}

function BoardSection({
  eventId,
  view,
  meId,
  canAdd,
}: {
  eventId: string;
  view: EventView;
  meId: string;
  canAdd: boolean;
}) {
  const [filter, setFilter] = useState<"mine" | "team" | "all">("mine");
  const [sprintFilter, setSprintFilter] = useState("all");
  const issues = useQuery(q.issues(eventId));
  const teams = useQuery(q.teams(eventId));
  const now = useNow(5_000);
  const teamIds = new Set(teams.data?.teams.find((t) => t.id === view.myTeamId)?.members.map((m) => m.id));
  const shown = (issues.data ?? []).filter(
    (i) =>
      (filter === "all" ? true : filter === "team" ? teamIds.has(i.userId) : i.userId === meId) &&
      (sprintFilter === "all" || issueSprintId(i, view.sprints, Date.now()) === sprintFilter),
  );
  return (
    <Section
      title="Board"
      right={
        <div className="flex flex-wrap items-center gap-2">
          {view.hasSprints && (
            <Select value={sprintFilter} onValueChange={setSprintFilter}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle sprinter</SelectItem>
                {view.sprints.map((sp) => (
                  <SelectItem key={sp.id} value={sp.id}>
                    {sp.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={filter}
            onValueChange={(v) => v && setFilter(v as typeof filter)}
          >
            <ToggleGroupItem value="mine">Mine</ToggleGroupItem>
            {view.myTeamId && <ToggleGroupItem value="team">Team</ToggleGroupItem>}
            <ToggleGroupItem value="all">Alle</ToggleGroupItem>
          </ToggleGroup>
          {canAdd && <NewIssueButton eventId={eventId} />}
        </div>
      }
    >
      <KanbanBoard
        eventId={eventId}
        issues={shown}
        currentUserId={meId}
        showOwner={filter !== "mine"}
        doneLockedReason={doneLockReason(view.sprints, now)}
      />
    </Section>
  );
}

function Results({ stats, myId, myTeamId }: { stats: EventStats; myId: string; myTeamId: string | null }) {
  const bestTeam = stats.teams[0];
  const bestPerson = stats.people[0];
  const myRank = stats.people.findIndex((p) => p.user.id === myId);
  const myTeamRank = stats.teams.findIndex((t) => t.team.id === myTeamId);
  const peak = [...stats.people].sort((a, b) => (b.peakPromille ?? 0) - (a.peakPromille ?? 0))[0];
  const closed = stats.people.reduce((s, p) => s + p.pointsClosed, 0);
  const total = stats.people.reduce((s, p) => s + p.pointsTotal, 0);
  return (
    <Section title="Resultater">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Result label="Vinnerteam" value={bestTeam?.team.name ?? "–"} note={bestTeam && `${bestTeam.score} poeng`} />
        <Result
          label="Mest levert"
          value={bestPerson?.user.name ?? "–"}
          note={bestPerson && `${bestPerson.pointsClosed} poeng lukket`}
        />
        <Result
          label="Høyeste promille"
          value={peak?.peakPromille ? peak.user.name : "–"}
          note={peak?.peakPromille ? <Promille value={peak.peakPromille} /> : undefined}
        />
        <Result
          label="Din plassering"
          value={myRank >= 0 ? `#${myRank + 1} av ${stats.people.length}` : "–"}
          note={
            myTeamRank >= 0
              ? `Teamet ditt: #${myTeamRank + 1} av ${stats.teams.length}`
              : `${closed} av ${total} poeng lukket totalt`
          }
        />
      </dl>
    </Section>
  );
}

function Result({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">{value}</dd>
      {note && <dd className="mt-1 text-sm text-muted-foreground">{note}</dd>}
    </div>
  );
}
