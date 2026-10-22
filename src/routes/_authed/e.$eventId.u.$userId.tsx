import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { AppShell } from "~/components/app-shell";
import { BacChart } from "~/components/charts/bac-chart";
import { BurndownChart } from "~/components/charts/burndown-chart";
import { useNow } from "~/components/event-status";
import { KanbanBoard, doneLockReason } from "~/components/kanban-board";
import {
  Masthead,
  PageTop,
  PersonIdentity,
  Section,
  pointsStat,
  promilleStat,
  rankValue,
} from "~/components/layout";
import { NewIssueButton } from "~/components/new-issue-button";
import { SprintPicker, useSprintChoice } from "~/components/sprint-picker";
import { Badge } from "~/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { bacZoneFor, formatPromille } from "~/lib/bac-zones";
import { q } from "~/lib/queries";
import { useCurrentUser } from "~/lib/session";
import { sprintPhase } from "~/lib/sprint";
import { formatTime } from "~/lib/time";
import { STATUS_LABEL } from "~/lib/types";

export const Route = createFileRoute("/_authed/e/$eventId/u/$userId")({
  component: PersonPage,
});

function PersonPage() {
  const { eventId, userId } = Route.useParams();
  const { data: me } = useCurrentUser();
  const view = useQuery(q.event(eventId));
  const stats = useQuery(q.stats(eventId));
  const issues = useQuery(q.issues(eventId, userId));
  const [sprintId, setSprintId] = useSprintChoice(view.data);
  const burndown = useQuery(q.burndown(eventId, { kind: "user", userId }, sprintId));
  const promille = useQuery(q.promille(eventId, userId));
  const now = useNow(5_000);

  if (!view.data || !me) return <AppShell>Laster…</AppShell>;
  const { event, isAdmin } = view.data;
  const people = stats.data?.people ?? [];
  const index = people.findIndex((p) => p.user.id === userId);
  const entry = people[index];
  const team = stats.data?.teams.find((t) => t.team.id === entry?.teamId)?.team;
  const isMe = me.id === userId;
  const person = entry?.user ?? issues.data?.[0]?.user;
  const finished = now !== null && sprintPhase(event, now) === "after";
  const p = promille.data;

  return (
    <AppShell bleed>
      <PageTop event={event} isAdmin={isAdmin} back />

      <Masthead
        identity={
          person ? (
            <PersonIdentity
              user={person}
              sub={
                team && (
                  <Badge variant="secondary" asChild>
                    <Link to="/e/$eventId/t/$teamId" params={{ eventId, teamId: team.id }}>
                      {team.name}
                    </Link>
                  </Badge>
                )
              }
            />
          ) : (
            <h1 className="text-3xl font-semibold">Laster…</h1>
          )
        }
        stats={[
          { label: "Plassering", value: rankValue(index >= 0 ? index + 1 : null, people.length) },
          pointsStat({ closed: entry?.pointsClosed ?? 0, total: entry?.pointsTotal ?? 0 }),
          {
            label: "Enheter",
            value: (entry?.alcoholUnits ?? 0).toFixed(1),
            note: `${entry?.drinksClosed ?? 0} drinker`,
          },
          finished
            ? promilleStat(entry?.peakPromille ?? null, "Høyeste promille")
            : promilleStat(entry?.promille ?? null),
        ]}
      />

      <div className="mx-auto max-w-7xl">
        <div className="grid lg:grid-cols-2">
          <Section
            title={
              <>
                Burndown{" "}
                {!!burndown.data?.scope && (
                  <span className="text-sm font-normal text-muted-foreground">
                    · {burndown.data.remaining} av {burndown.data.scope} igjen ·{" "}
                    {burndown.data.ahead >= 0 ? `${burndown.data.ahead} foran` : `${-burndown.data.ahead} bak`}
                  </span>
                )}
              </>
            }
            right={view.data && <SprintPicker view={view.data} value={sprintId} onChange={setSprintId} />}
          >
            {burndown.data ? <BurndownChart burndown={burndown.data} height={280} /> : <div className="h-[300px]" />}
          </Section>
          <Section
            className="lg:border-l"
            title={
              <>
                Promille{" "}
                {p?.curve.length ? (
                  <span className="text-sm font-normal text-muted-foreground">
                    ·{" "}
                    nå {formatPromille(p.current.bac)} ({bacZoneFor(p.current.bac).label.toLowerCase()}), edru ca. kl.{" "}
                    {formatTime(p.curve.at(-1)!.t)}
                  </span>
                ) : null}
              </>
            }
          >
            {p ? <BacChart series={p} height={280} /> : <div className="h-[300px]" />}
          </Section>
        </div>

        <Section title="Board" right={isMe && !finished && <NewIssueButton eventId={eventId} />}>
          <KanbanBoard
            eventId={eventId}
            issues={issues.data ?? []}
            currentUserId={me.id}
            isAdmin={me.role === "admin"}
            doneLockedReason={doneLockReason(view.data.sprints, now)}
          />
        </Section>

        <Section title="Issues">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tittel</TableHead>
                <TableHead>Drikke</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Poeng</TableHead>
                <TableHead className="text-right">Lukket</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(issues.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    Ingen issues.
                  </TableCell>
                </TableRow>
              )}
              {[...(issues.data ?? [])]
                .sort((a, b) => a.createdAt - b.createdAt)
                .map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.title}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {i.drinkName} · {i.drinkSizeMl} ml · {i.alcoholPercent}%
                    </TableCell>
                    <TableCell>{STATUS_LABEL[i.status]}</TableCell>
                    <TableCell className="text-right tabular-nums">{i.storyPoints}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {i.completedAt ? formatTime(i.completedAt) : "–"}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Section>
      </div>

    </AppShell>
  );
}
