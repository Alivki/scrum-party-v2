import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { AppShell } from "~/components/app-shell";
import { PhaseBadge } from "~/components/event-status";
import { OnboardingSteps } from "~/components/onboarding-steps";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { joinEvent } from "~/lib/fns/events";
import { q } from "~/lib/queries";
import { useCurrentUser } from "~/lib/session";
import { formatDateTime } from "~/lib/time";
import { errorMessage } from "~/lib/utils";

export const Route = createFileRoute("/_authed/events")({
  beforeLoad: ({ context }) => {
    if (context.user.role === "admin") throw redirect({ to: "/admin" });
  },
  component: EventsPage,
});

function EventsPage() {
  const { data: me } = useCurrentUser();
  const { data: events = [], isLoading } = useQuery(q.myEvents());
  const admin = me?.role === "admin";

  if (isLoading) return <AppShell>Laster…</AppShell>;

  // Step two of getting set up: nothing to show yet but the code field.
  if (events.length === 0 && !admin) {
    return (
      <AppShell setup>
        <div className="mx-auto flex max-w-md flex-col items-center pt-10 text-center">
          <OnboardingSteps current={2} />
          <h1 className="mt-8 text-3xl font-semibold tracking-tight">Bli med på et arrangement</h1>
          <p className="mt-2 text-muted-foreground">Skriv inn invitasjonskoden du har fått av arrangøren.</p>
          <JoinForm className="mt-6 w-full" large />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl">
        <h1 className="text-3xl font-semibold tracking-tight">Arrangementer</h1>
        <p className="mt-1 text-muted-foreground">
          {admin ? "Alle arrangementer. Lag nye under Admin." : "Arrangementene du er med på."}
        </p>
        <ul className="mt-6 divide-y rounded-lg border">
          {events.map((e) => (
            <li key={e.id}>
              <Link
                to="/e/$eventId"
                params={{ eventId: e.id }}
                className="group flex items-center gap-4 px-4 py-4 transition-colors duration-150 hover:bg-muted/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold">{e.name}</span>
                    <PhaseBadge event={e} />
                  </div>
                  <p className="num mt-1 text-xs text-muted-foreground">
                    {formatDateTime(e.startsAt)} – {formatDateTime(e.endsAt)} · {e.memberCount} deltakere
                  </p>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
        {!admin && (
          <div className="mt-8 max-w-md">
            <h2 className="text-base font-semibold">Bli med på et nytt</h2>
            <p className="mt-1 text-sm text-muted-foreground">Har du fått en invitasjonskode?</p>
            <JoinForm className="mt-3" />
          </div>
        )}
      </div>
    </AppShell>
  );
}

function JoinForm({ className, large = false }: { className?: string; large?: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const join = useMutation({
    mutationFn: () => joinEvent({ data: { code } }),
    onSuccess: async ({ eventId }) => {
      await qc.invalidateQueries();
      // The event page sends you on to picking a team.
      navigate({ to: "/e/$eventId", params: { eventId } });
    },
  });
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (code.trim()) join.mutate();
  }
  return (
    <form onSubmit={onSubmit} className={className}>
      <div className="flex gap-2">
        <Input
          aria-label="Invitasjonskode"
          placeholder="ABC123"
          autoCapitalize="characters"
          autoFocus={large}
          className={large ? "h-12 text-center font-mono text-lg uppercase tracking-widest" : "font-mono uppercase"}
          value={code}
          maxLength={40}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit" size={large ? "lg" : "default"} className={large ? "h-12" : undefined} disabled={!code.trim() || join.isPending}>
          Bli med
        </Button>
      </div>
      {join.error && <p className="mt-2 text-sm text-destructive">{errorMessage(join.error)}</p>}
    </form>
  );
}
