import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AppShell } from "~/components/app-shell";
import { PhaseBadge } from "~/components/event-status";
import { OnboardingSteps } from "~/components/onboarding-steps";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "~/components/ui/card";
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
      <AppShell>
        <div className="mx-auto flex max-w-md flex-col items-center pt-10 text-center">
          <OnboardingSteps current={2} />
          <h1 className="mt-8 text-3xl font-semibold">Bli med på et arrangement</h1>
          <p className="mt-2 text-muted-foreground">Skriv inn invitasjonskoden du har fått av arrangøren.</p>
          <JoinForm className="mt-6 w-full" large />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl">
        <h1 className="text-3xl font-semibold">Arrangementer</h1>
        <p className="mt-1 text-muted-foreground">
          {admin ? "Alle arrangementer. Lag nye under Admin." : "Arrangementene du er med på."}
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {events.map((e) => (
            <Card key={e.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg">{e.name}</CardTitle>
                  <PhaseBadge event={e} />
                </div>
                <CardDescription>
                  {formatDateTime(e.startsAt)} – {formatDateTime(e.endsAt)}
                </CardDescription>
              </CardHeader>
              <CardFooter className="mt-auto justify-between">
                <span className="text-sm text-muted-foreground">{e.memberCount} deltakere</span>
                <Button asChild>
                  <Link to="/e/$eventId" params={{ eventId: e.id }}>
                    Åpne
                  </Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
          {!admin && (
            <Card className="border-dashed shadow-none">
              <CardHeader>
                <CardTitle className="text-lg">Bli med på et nytt</CardTitle>
                <CardDescription>Har du fått en invitasjonskode?</CardDescription>
              </CardHeader>
              <CardContent className="mt-auto">
                <JoinForm />
              </CardContent>
            </Card>
          )}
        </div>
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
