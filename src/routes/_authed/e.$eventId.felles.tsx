import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { ArrowLeft, Maximize2, Minimize2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BacChart } from "~/components/charts/bac-chart";
import { BurndownChart } from "~/components/charts/burndown-chart";
import { Countdown, useEventPhase, useNow } from "~/components/event-status";
import { KanbanBoard } from "~/components/kanban-board";
import { PeopleLeaderboard, Promille, TeamLeaderboard } from "~/components/leaderboards";
import { SprintPicker, useSprintChoice } from "~/components/sprint-picker";
import { UserAvatar } from "~/components/user-avatar";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { q } from "~/lib/queries";
import { nextSprint, runningSprint } from "~/lib/sprint";
import type { BurndownScope, EventStats, SprintInfo } from "~/lib/types";

// The projector view: one screen, no scrolling the page. The burndown (for
// everyone, one team, or all teams side by side) next to both leaderboards.
// Clicking a team or a person shows their details in place, since leaving the
// page would drop out of fullscreen.
export const Route = createFileRoute("/_authed/e/$eventId/felles")({
  beforeLoad: ({ context, params }) => {
    if (context.user.role !== "admin") {
      throw redirect({ to: "/e/$eventId", params: { eventId: params.eventId } });
    }
  },
  component: FellesPage,
});

type Focus = { kind: "team"; id: string } | { kind: "user"; id: string } | null;

/**
 * Height of an element, kept up to date, so charts can fill the space they're
 * given. A callback ref, because the element only appears once data has loaded.
 */
function useHeight() {
  const [height, setHeight] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(([entry]) => setHeight(entry!.contentRect.height));
    observer.current.observe(el);
  }, []);
  return { ref, height };
}

function FellesPage() {
  const { eventId } = Route.useParams();
  const rootRef = useRef<HTMLDivElement>(null);
  const [isFull, setIsFull] = useState(false);
  const [selected, setSelected] = useState("all");
  const [focus, setFocus] = useState<Focus>(null);
  const chartBox = useHeight();

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const view = useQuery(q.event(eventId));
  const stats = useQuery(q.stats(eventId));
  const teams = useQuery(q.teams(eventId));
  const [sprintId, setSprintId] = useSprintChoice(view.data);
  const teamBurndowns = useQuery(q.teamBurndowns(eventId, sprintId));
  const scope: BurndownScope =
    selected === "all" || selected === "grid" ? { kind: "all" } : { kind: "team", teamId: selected };
  const burndown = useQuery(q.burndown(eventId, scope, sprintId));
  const now = useNow();
  const event = view.data?.event;
  const phase = useEventPhase(event ?? { startsAt: 0, endsAt: 0 });

  if (!event) return <div className="grid h-screen place-items-center text-sm text-muted-foreground">Laster…</div>;

  const teamList = teams.data?.teams ?? [];
  // Room for the legend under the chart.
  const chartHeight = Math.max(200, chartBox.height - 32);
  const finished = phase === "after";

  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await rootRef.current?.requestFullscreen();
  }

  return (
    <div ref={rootRef} className="flex h-screen w-screen flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2">
        <h1 className="text-xl font-semibold">{event.name}</h1>
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <span className="inline-block size-1.5 animate-pulse rounded-full" style={{ background: "var(--bac-high)" }} />
          live
        </span>
        <span className="text-sm text-muted-foreground">{teams.data?.participants.length ?? 0} deltakere</span>
        <div className="ml-auto flex items-center gap-3">
          <SprintClock sprints={view.data!.sprints} hasSprints={view.data!.hasSprints} now={now} />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleFullscreen}
            aria-label={isFull ? "Avslutt fullskjerm" : "Fullskjerm"}
          >
            {isFull ? <Minimize2 /> : <Maximize2 />}
          </Button>
          {!isFull && (
            <Button variant="ghost" size="icon" asChild>
              <Link to="/admin/e/$eventId" params={{ eventId }} aria-label="Lukk">
                <X />
              </Link>
            </Button>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_34rem]">
        {focus ? (
          <FocusView
            eventId={eventId}
            sprintId={sprintId}
            focus={focus}
            stats={stats.data}
            finished={finished}
            onFocus={setFocus}
          />
        ) : (
          <section className="flex min-h-0 min-w-0 flex-col border-b lg:border-r lg:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-1">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold">Burndown</h2>
                <SprintPicker view={view.data!} value={sprintId} onChange={setSprintId} container={rootRef.current} />
                <Select value={selected} onValueChange={setSelected}>
                  <SelectTrigger size="sm" className="w-52">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent container={rootRef.current}>
                    <SelectItem value="all">Felles (alle)</SelectItem>
                    {teamList.length > 1 && <SelectItem value="grid">Alle team side om side</SelectItem>}
                    {teamList.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {selected !== "grid" && !!burndown.data?.scope && (
                <span className="text-sm text-muted-foreground">
                  {burndown.data.remaining} av {burndown.data.scope} poeng igjen ·{" "}
                  {burndown.data.ahead >= 0 ? `${burndown.data.ahead} foran` : `${-burndown.data.ahead} bak`}
                </span>
              )}
            </div>
            <div ref={chartBox.ref} className="min-h-0 flex-1 px-3 pb-3">
              {selected === "grid" ? (
                <div className="grid h-full auto-rows-min grid-cols-2 gap-4 overflow-auto">
                  {(teamBurndowns.data ?? []).map(({ team, burndown: b }) => (
                    <div key={team.id} className="min-w-0">
                      <p className="text-sm font-medium">
                        {team.name}{" "}
                        <span className="font-normal text-muted-foreground">
                          · {b.ahead >= 0 ? `${b.ahead} foran` : `${-b.ahead} bak`}
                        </span>
                      </p>
                      <BurndownChart burndown={b} height={Math.max(160, chartHeight / 2 - 40)} label={team.name} />
                    </div>
                  ))}
                </div>
              ) : (
                burndown.data &&
                chartBox.height > 0 && <BurndownChart burndown={burndown.data} height={chartHeight} />
              )}
            </div>
          </section>
        )}

        <aside className="min-h-0 overflow-y-auto">
          <div className="border-b px-2 pb-3">
            <h2 className="px-2 pt-3 pb-1 text-lg font-semibold">Team</h2>
            <TeamLeaderboard
              eventId={eventId}
              teams={stats.data?.teams ?? []}
              highlightTeamId={focus?.kind === "team" ? focus.id : null}
              onSelect={(id) => setFocus({ kind: "team", id })}
            />
          </div>
          <div className="px-2 pb-3">
            <h2 className="px-2 pt-3 pb-1 text-lg font-semibold">Personer</h2>
            <PeopleLeaderboard
              eventId={eventId}
              people={stats.data?.people ?? []}
              teams={teamList}
              highlightUserId={focus?.kind === "user" ? focus.id : undefined}
              showPeak={finished}
              compact
              onSelect={(id) => setFocus({ kind: "user", id })}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** One team or person, shown in place of the main burndown. */
function FocusView({
  eventId,
  sprintId,
  focus,
  stats,
  finished,
  onFocus,
}: {
  eventId: string;
  sprintId: string;
  focus: NonNullable<Focus>;
  stats: EventStats | undefined;
  finished: boolean;
  onFocus: (f: Focus) => void;
}) {
  const scope: BurndownScope =
    focus.kind === "team" ? { kind: "team", teamId: focus.id } : { kind: "user", userId: focus.id };
  const burndown = useQuery(q.burndown(eventId, scope, sprintId));
  const promille = useQuery({ ...q.promille(eventId, focus.id), enabled: focus.kind === "user" });
  const issues = useQuery(q.issues(eventId));

  const standing = focus.kind === "team" ? stats?.teams.find((t) => t.team.id === focus.id) : undefined;
  const person = focus.kind === "user" ? stats?.people.find((p) => p.user.id === focus.id) : undefined;
  const memberIds = new Set(standing ? standing.team.members.map((m) => m.id) : [focus.id]);
  const shownIssues = (issues.data ?? []).filter((i) => memberIds.has(i.userId));
  const members = standing ? (stats?.people ?? []).filter((p) => memberIds.has(p.user.id)) : [];
  const rank =
    focus.kind === "team"
      ? (stats?.teams.findIndex((t) => t.team.id === focus.id) ?? -1) + 1
      : (stats?.people.findIndex((p) => p.user.id === focus.id) ?? -1) + 1;

  return (
    <section className="min-h-0 min-w-0 overflow-y-auto border-b lg:border-r lg:border-b-0">
      <div className="flex flex-wrap items-center gap-4 border-b px-4 py-3">
        <Button variant="outline" size="sm" onClick={() => onFocus(null)}>
          <ArrowLeft />
          Tilbake
        </Button>
        {person && <UserAvatar user={person.user} className="size-10" />}
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-semibold">{standing?.team.name ?? person?.user.name}</h2>
          <p className="text-sm text-muted-foreground">
            #{rank}
            {standing && ` · score ${standing.score} · ${standing.pointsClosed}/${standing.pointsTotal} poeng lukket`}
            {person && ` · ${person.pointsClosed}/${person.pointsTotal} poeng lukket · ${person.drinksClosed} drinker`}
          </p>
        </div>
        {person && (
          <div className="ml-auto text-right">
            <p className="text-xs text-muted-foreground">{finished ? "Høyeste promille" : "Promille nå"}</p>
            <p className="text-2xl font-semibold tabular-nums">
              <Promille value={finished ? person.peakPromille : person.promille} />
            </p>
          </div>
        )}
      </div>

      <div className={focus.kind === "user" ? "grid xl:grid-cols-2" : ""}>
        <div className="px-4 py-3">
          <h3 className="mb-2 font-semibold">Burndown</h3>
          {burndown.data ? <BurndownChart burndown={burndown.data} height={300} /> : <div className="h-[320px]" />}
        </div>
        {focus.kind === "user" && (
          <div className="px-4 py-3 xl:border-l">
            <h3 className="mb-2 font-semibold">Promille</h3>
            {promille.data ? <BacChart series={promille.data} height={300} /> : <div className="h-[320px]" />}
          </div>
        )}
      </div>

      {standing && (
        <div className="border-t px-2 py-3">
          <h3 className="mb-1 px-2 font-semibold">Medlemmer</h3>
          <PeopleLeaderboard
            eventId={eventId}
            people={members}
            teams={[standing.team]}
            showPeak={finished}
            compact
            onSelect={(id) => onFocus({ kind: "user", id })}
          />
        </div>
      )}

      <div className="border-t px-4 py-3">
        <h3 className="mb-2 font-semibold">Board</h3>
        <KanbanBoard eventId={eventId} issues={shownIssues} showOwner={focus.kind === "team"} />
      </div>
    </section>
  );
}

/** Time left in the running sprint, or until the next one starts. */
function SprintClock({
  sprints,
  hasSprints,
  now,
}: {
  sprints: SprintInfo[];
  hasSprints: boolean;
  now: number | null;
}) {
  if (now === null) return null;
  const running = runningSprint(sprints, now);
  const next = nextSprint(sprints, now);
  if (!running && !next) return <span className="text-lg font-semibold">Ferdig</span>;
  const label = running
    ? hasSprints
      ? `${running.name} · igjen`
      : "Igjen"
    : hasSprints && next !== sprints[0]
      ? `Pause · ${next!.name} starter om`
      : "Starter om";
  return (
    <span>
      <span className="mr-2 text-sm text-muted-foreground">{label}</span>
      <Countdown
        to={running ? running.endsAt : next!.startsAt}
        className="font-mono text-3xl font-semibold tabular-nums"
      />
    </span>
  );
}
