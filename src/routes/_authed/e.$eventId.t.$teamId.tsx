import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "~/components/app-shell";
import { BurndownChart } from "~/components/charts/burndown-chart";
import { useNow } from "~/components/event-status";
import { KanbanBoard, doneLockReason } from "~/components/kanban-board";
import { SprintPicker, useSprintChoice } from "~/components/sprint-picker";
import { Masthead, PageTop, Section, pointsStat, rankValue } from "~/components/layout";
import { PeopleLeaderboard, SCORE_EXPLAINER } from "~/components/leaderboards";
import { UserAvatar } from "~/components/user-avatar";
import { q } from "~/lib/queries";
import { useCurrentUser } from "~/lib/session";
import { sprintPhase } from "~/lib/sprint";

export const Route = createFileRoute("/_authed/e/$eventId/t/$teamId")({
  component: TeamPage,
});

function TeamPage() {
  const { eventId, teamId } = Route.useParams();
  const { data: me } = useCurrentUser();
  const view = useQuery(q.event(eventId));

  const stats = useQuery(q.stats(eventId));
  const issues = useQuery(q.issues(eventId));
  const [sprintId, setSprintId] = useSprintChoice(view.data);
  const burndown = useQuery(q.burndown(eventId, { kind: "team", teamId }, sprintId));
  const now = useNow(5_000);

  if (!view.data || !stats.data || !me) return <AppShell>Laster…</AppShell>;
  const { event, isAdmin } = view.data;
  const rank = stats.data.teams.findIndex((t) => t.team.id === teamId);
  const standing = stats.data.teams[rank];
  if (!standing) {
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">Fant ikke teamet.</p>
      </AppShell>
    );
  }
  const memberIds = new Set(standing.team.members.map((m) => m.id));
  const members = stats.data.people.filter((p) => memberIds.has(p.user.id));
  const teamIssues = (issues.data ?? []).filter((i) => memberIds.has(i.userId));
  const finished = now !== null && sprintPhase(event, now) === "after";
  const tempo = Math.round(standing.ahead);

  return (
    <AppShell bleed>
      <PageTop event={event} isAdmin={isAdmin} back />

      <Masthead
        identity={
          <div className="min-w-0">
            <h1 className="truncate text-3xl font-semibold md:text-4xl">{standing.team.name}</h1>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex -space-x-2">
                {standing.team.members.map((m) => (
                  <UserAvatar key={m.id} user={m} className="size-8 ring-2 ring-background" />
                ))}
              </div>
              <span className="text-sm text-muted-foreground">{standing.team.members.length} medlemmer</span>
            </div>
          </div>
        }
        stats={[
          { label: "Plassering", value: rankValue(rank + 1, stats.data.teams.length) },
          { label: "Score", value: standing.score, note: "Lukket + tempo" },
          pointsStat({ closed: standing.pointsClosed, total: standing.pointsTotal }),
          {
            label: "Tempo",
            value: (
              <span style={{ color: tempo > 0 ? "var(--bac-sober-text)" : tempo < 0 ? "var(--bac-high-text)" : undefined }}>
                {tempo > 0 ? `+${tempo}` : tempo === 0 ? "±0" : tempo}
              </span>
            ),
            note: tempo >= 0 ? "Foran skjema" : "Bak skjema",
          },
        ]}
      />

      <div className="mx-auto max-w-7xl">
        <div className="grid lg:grid-cols-[1fr_26rem]">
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
            right={view.data && <SprintPicker view={view.data} value={sprintId} onChange={setSprintId} />}
          >
            {burndown.data ? (
              <BurndownChart burndown={burndown.data} label={standing.team.name} height={320} />
            ) : (
              <div className="h-[340px]" />
            )}
            <p className="mt-3 text-xs text-muted-foreground">{SCORE_EXPLAINER}</p>
          </Section>
          <aside className="min-w-0 lg:border-l">
            <Section title="Medlemmer">
              <PeopleLeaderboard
                eventId={eventId}
                people={members}
                teams={[standing.team]}
                showPeak={finished}
                compact
              />
            </Section>
          </aside>
        </div>

        <Section title="Teamets board">
          <KanbanBoard
            eventId={eventId}
            issues={teamIssues}
            currentUserId={me.id}
            isAdmin={me.role === "admin"}
            doneLockedReason={doneLockReason(view.data.sprints, now)}
            showOwner
          />
        </Section>
      </div>
    </AppShell>
  );
}
