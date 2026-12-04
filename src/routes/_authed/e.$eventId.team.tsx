import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AppShell } from "~/components/app-shell";
import { OnboardingSteps } from "~/components/onboarding-steps";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { UserAvatar } from "~/components/user-avatar";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { createTeam, joinTeam } from "~/lib/fns/teams";
import { q } from "~/lib/queries";
import { errorMessage } from "~/lib/utils";

// The last onboarding step, after the profile and the invite code: pick a team
// in the event or start one. Teams belong to an event, so this can only come
// once you've joined it. You stay on the team; only an admin can move you.
export const Route = createFileRoute("/_authed/e/$eventId/team")({
  component: TeamStep,
});

function TeamStep() {
  const { eventId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const view = useQuery(q.event(eventId));
  const teams = useQuery(q.teams(eventId));
  const [name, setName] = useState("");

  const done = async () => {
    await qc.invalidateQueries();
    navigate({ to: "/e/$eventId", params: { eventId } });
  };
  const join = useMutation({ mutationFn: (teamId: string) => joinTeam({ data: { teamId } }), onSuccess: done });
  const create = useMutation({
    mutationFn: () => createTeam({ data: { eventId, name: name.trim() } }),
    onSuccess: done,
  });
  const error = join.error ?? create.error;

  if (!view.data) return <AppShell>Laster…</AppShell>;
  if (view.data.myTeamId || !view.data.isMember) return <Navigate to="/e/$eventId" params={{ eventId }} />;

  function onCreate(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) create.mutate();
  }

  const list = teams.data?.teams ?? [];
  const busy = join.isPending || create.isPending;

  return (
    <AppShell setup>
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-col items-center text-center">
          <OnboardingSteps current={3} />
          <h1 className="mt-8 text-3xl font-semibold">Velg team</h1>
          <p className="mt-2 text-muted-foreground">
            Bli med på et team i {view.data.event.name}, eller lag ditt eget. Du er på samme team hele arrangementet.
          </p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Team i arrangementet</CardTitle>
            </CardHeader>
            <CardContent>
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ingen team ennå. Lag det første.</p>
              ) : (
                <ul className="divide-y">
                  {list.map((t) => (
                    <li key={t.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{t.name}</p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex -space-x-1.5">
                            {t.members.map((m) => (
                              <UserAvatar key={m.id} user={m} className="size-6 ring-2 ring-background" />
                            ))}
                          </div>
                          <span className="truncate text-sm text-muted-foreground">
                            {t.members.map((m) => m.name).join(", ") || "Ingen medlemmer ennå"}
                          </span>
                        </div>
                      </div>
                      <Button disabled={busy} onClick={() => join.mutate(t.id)}>
                        Bli med
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Nytt team</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={onCreate} className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="team-name">Navn</Label>
                  <Input
                    id="team-name"
                    placeholder="f.eks. Team Backlog"
                    value={name}
                    maxLength={40}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="secondary" className="w-full" disabled={!name.trim() || busy}>
                  Lag team og bli med
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
        {error && <p className="mt-4 text-center text-sm text-destructive">{errorMessage(error)}</p>}
      </div>
    </AppShell>
  );
}
