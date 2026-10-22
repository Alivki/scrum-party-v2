import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Countdown, useEventPhase } from "~/components/event-status";
import { Promille } from "~/components/leaderboards";
import { UserAvatar } from "~/components/user-avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Progress } from "~/components/ui/progress";
import { formatDateTime } from "~/lib/time";
import type { EventInfo, PublicUser } from "~/lib/types";
import { cn } from "~/lib/utils";

// Page structure from v1: a strip along the top, a masthead with the numbers
// that matter, then full-width sections split by borders.

/** The event's name, where the sprint is at, and links for admins. */
export function EventStrip({
  event,
  isAdmin,
  back,
}: {
  event: EventInfo;
  isAdmin?: boolean;
  /** Shows a link back to the event page instead of the plain name. */
  back?: boolean;
}) {
  const phase = useEventPhase(event);
  return (
    <div className="border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm">
        {back ? (
          <Link to="/e/$eventId" params={{ eventId: event.id }} className="font-medium hover:underline">
            ← {event.name}
          </Link>
        ) : (
          <span className="font-medium">{event.name}</span>
        )}
        <span className="text-muted-foreground">
          {formatDateTime(event.startsAt)} – {formatDateTime(event.endsAt)}
        </span>
        <span className="flex items-center gap-2">
          {phase === "before" && (
            <>
              <Badge variant="secondary">Starter om</Badge>
              <Countdown to={event.startsAt} className="font-mono tabular-nums" />
            </>
          )}
          {phase === "running" && (
            <>
              <Badge>Pågår</Badge>
              <Countdown to={event.endsAt} className="font-mono tabular-nums" />
              <span className="text-muted-foreground">igjen</span>
            </>
          )}
          {phase === "after" && <Badge variant="secondary">Ferdig</Badge>}
        </span>
        <span className="text-muted-foreground">{event.memberCount} deltakere</span>
        {isAdmin && (
          <span className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/e/$eventId/felles" params={{ eventId: event.id }}>
                Felles-visning
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/e/$eventId" params={{ eventId: event.id }}>
                Administrer
              </Link>
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The countdown to the start, under the name in the masthead. Only before the
 * event: once it's running, the time left is only on the admin and projector views.
 */
export function PhaseLine({ event }: { event: Pick<EventInfo, "startsAt" | "endsAt"> }) {
  const phase = useEventPhase(event);
  if (phase !== "before") return null;
  return (
    <span className="flex items-center gap-1.5">
      <Badge variant="secondary">Starter om</Badge>
      <Countdown to={event.startsAt} className="font-mono tabular-nums text-foreground" />
    </span>
  );
}

/** For admins the full strip with their links; for everyone else just a way back. */
export function PageTop({ event, isAdmin, back }: { event: EventInfo; isAdmin: boolean; back?: boolean }) {
  if (isAdmin) return <EventStrip event={event} isAdmin back={back} />;
  if (!back) return null;
  return (
    <div className="mx-auto max-w-7xl px-4 pt-3 md:px-6">
      <Link to="/e/$eventId" params={{ eventId: event.id }} className="text-sm font-medium hover:underline">
        ← {event.name}
      </Link>
    </div>
  );
}

/** Title row for pages that aren't about one event: a heading, a line of text, and actions. */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-4 px-4 py-6 md:px-6">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold md:text-4xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}

export function Section({
  title,
  right,
  children,
  className,
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 border-b px-4 py-5 md:px-6", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Masthead({
  identity,
  stats,
  action,
}: {
  identity: ReactNode;
  stats: { label: string; value: ReactNode; note?: ReactNode }[];
  action?: ReactNode;
}) {
  return (
    <header className="border-b">
      <div className="mx-auto grid max-w-7xl items-center gap-5 px-4 py-5 md:px-6 lg:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 items-center gap-4">
          {identity}
          {action && <div className="ml-auto lg:hidden">{action}</div>}
        </div>
        <div className="flex items-start gap-4">
          <dl className="grid flex-1 grid-cols-2 gap-y-4 sm:grid-cols-4 lg:min-w-[560px]">
            {stats.map((s, i) => (
              <div key={s.label} className={cn("px-4 first:pl-0", i > 0 && "sm:border-l", i === 2 && "pl-0 sm:pl-4")}>
                <dt className="text-xs text-muted-foreground">{s.label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums md:text-3xl">{s.value}</dd>
                {s.note && <dd className="mt-1.5 text-xs text-muted-foreground">{s.note}</dd>}
              </div>
            ))}
          </dl>
          {action && <div className="hidden lg:block">{action}</div>}
        </div>
      </div>
    </header>
  );
}

export function PersonIdentity({
  user,
  sub,
}: {
  user: Pick<PublicUser, "name" | "avatar" | "username">;
  sub?: ReactNode;
}) {
  return (
    <>
      <UserAvatar user={user} className="size-16 text-lg md:size-20" />
      <div className="min-w-0">
        <h1 className="truncate text-3xl font-semibold md:text-4xl">{user.name}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {user.username && <span>@{user.username}</span>}
          {sub}
        </div>
      </div>
    </>
  );
}

/** Points closed out of the total, with a bar, as in v1's masthead. */
export function pointsStat({ closed, total }: { closed: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (closed / total) * 100) : 0;
  return {
    label: "Story points",
    value: (
      <>
        {closed}
        <span className="text-base text-muted-foreground">/{total}</span>
      </>
    ),
    note: (
      <span className="flex flex-col gap-1.5">
        <Progress value={pct} className="h-1.5" />
        {total > 0 ? `${Math.round(pct)} % lukket` : "Ingen issues"}
      </span>
    ),
  };
}

export function rankValue(rank: number | null, of: number) {
  return rank ? (
    <>
      #{rank}
      <span className="text-base text-muted-foreground"> av {of}</span>
    </>
  ) : (
    "–"
  );
}

export function promilleStat(promille: number | null, label = "Promille nå") {
  return { label, value: <Promille value={promille} /> };
}
