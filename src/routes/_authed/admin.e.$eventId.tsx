import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Copy, MoreHorizontal, Plus, Presentation, Scissors, Sparkles } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "~/components/app-shell";
import { useConfirm } from "~/components/confirm";
import { EventForm } from "~/components/event-form";
import { PhaseBadge } from "~/components/event-status";
import { UserAvatar } from "~/components/user-avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  adminDeleteEvent,
  adminExportEvent,
  adminNewInviteCode,
  adminRemoveFromEvent,
  adminUpdateEvent,
} from "~/lib/fns/events";
import {
  adminCreateSprint,
  adminDeleteSprint,
  adminSplitIntoSprints,
  adminUpdateSprint,
} from "~/lib/fns/sprints";
import {
  adminAddToTeam,
  adminCreateTeam,
  adminDeleteTeam,
  adminRemoveFromTeam,
  adminRenameTeam,
} from "~/lib/fns/teams";
import { adminDeleteUser } from "~/lib/fns/users";
import { q } from "~/lib/queries";
import { sprintPhase } from "~/lib/sprint";
import { wrappedUrl } from "~/lib/wrapped";
import { formatDateTime } from "~/lib/time";
import type { SprintInfo, Team } from "~/lib/types";
import { errorMessage } from "~/lib/utils";

export const Route = createFileRoute("/_authed/admin/e/$eventId")({
  component: AdminEventPage,
});

const NO_TEAM = "__none__";

type Dialogs =
  | { kind: "event" }
  | { kind: "sprint"; sprint?: SprintInfo }
  | { kind: "split" }
  | { kind: "team"; team?: Team }
  | null;

function AdminEventPage() {
  const { eventId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const view = useQuery(q.event(eventId));
  const teams = useQuery(q.teams(eventId));
  const stats = useQuery(q.stats(eventId));
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState<Dialogs>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () => {
    setError(null);
    qc.invalidateQueries();
  };
  const action = <T,>(fn: (v: T) => Promise<unknown>, after?: () => void) =>
    useMutation({
      mutationFn: fn,
      onSuccess: () => {
        refresh();
        after?.();
      },
      onError: (e) => setError(errorMessage(e)),
    });
  const close = () => setOpen(null);

  const updateEvent = action(
    (d: { name: string; startsAt: number; endsAt: number }) => adminUpdateEvent({ data: { eventId, ...d } }),
    close,
  );
  const newCode = action(() => adminNewInviteCode({ data: { eventId } }));
  const saveSprint = action(async (d: { sprintId?: string; name: string; startsAt: number; endsAt: number }) => {
    if (d.sprintId) await adminUpdateSprint({ data: { ...d, sprintId: d.sprintId } });
    else await adminCreateSprint({ data: { eventId, ...d } });
  }, close);
  const deleteSprint = action((sprintId: string) => adminDeleteSprint({ data: { sprintId } }));
  const split = action(
    (d: { count: number; breakMinutes: number }) => adminSplitIntoSprints({ data: { eventId, ...d } }),
    close,
  );
  const saveTeam = action(async (d: { teamId?: string; name: string }) => {
    if (d.teamId) await adminRenameTeam({ data: { teamId: d.teamId, name: d.name } });
    else await adminCreateTeam({ data: { eventId, name: d.name } });
  }, close);
  const deleteTeam = action((teamId: string) => adminDeleteTeam({ data: { teamId } }));
  const setTeam = action(async ({ userId, teamId, from }: { userId: string; teamId: string; from: string | null }) => {
    if (teamId === NO_TEAM) {
      if (from) await adminRemoveFromTeam({ data: { teamId: from, userId } });
    } else {
      await adminAddToTeam({ data: { teamId, userId } });
    }
  });
  const removeFromEvent = action((userId: string) => adminRemoveFromEvent({ data: { eventId, userId } }));
  const deleteUser = action((userId: string) => adminDeleteUser({ data: { userId } }));
  const deleteEvent = useMutation({
    mutationFn: () => adminDeleteEvent({ data: { eventId } }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      navigate({ to: "/admin" });
    },
  });

  async function exportJson() {
    const data = await adminExportEvent({ data: { eventId } });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `scrum-party2.0-${data.event.name.replace(/\W+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (!view.data) return <AppShell>Laster…</AppShell>;
  const { event, sprints, hasSprints } = view.data;
  const teamList = teams.data?.teams ?? [];
  const participants = teams.data?.participants ?? [];
  const standings = new Map((stats.data?.teams ?? []).map((t) => [t.team.id, t]));
  const people = new Map((stats.data?.people ?? []).map((p) => [p.user.id, p]));
  const now = Date.now();

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <Button variant="ghost" size="sm" className="-ml-3" asChild>
          <Link to="/admin">
            <ArrowLeft />
            Admin
          </Link>
        </Button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-3xl font-semibold">{event.name}</h1>
              <PhaseBadge event={event} />
            </div>
            <p className="mt-1 text-muted-foreground">
              {formatDateTime(event.startsAt)} – {formatDateTime(event.endsAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {wrappedUrl(eventId) && (
              <Button variant="outline" asChild>
                <a href={wrappedUrl(eventId)!}>
                  <Sparkles />
                  Wrapped
                </a>
              </Button>
            )}
            <Button asChild>
              <Link to="/e/$eventId/felles" params={{ eventId }}>
                <Presentation />
                Felles-visning
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Flere valg">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setOpen({ kind: "event" })}>Rediger navn og tid</DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    confirm({
                      title: "Lage ny invitasjonskode?",
                      description: "Den gamle koden slutter å virke. De som allerede er med, blir værende.",
                      confirmLabel: "Lag ny kode",
                      onConfirm: () => newCode.mutate(undefined),
                    })
                  }
                >
                  Ny invitasjonskode
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={exportJson}>Eksporter JSON</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    confirm({
                      title: "Slette arrangementet?",
                      description: "Alle sprinter, team og issues i arrangementet slettes. Brukerne blir værende. Kan ikke angres.",
                      confirmLabel: "Slett",
                      destructive: true,
                      onConfirm: () => deleteEvent.mutate(),
                    })
                  }
                >
                  Slett arrangement
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 rounded-lg border p-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Invitasjonskode</dt>
            <dd className="mt-1 flex items-center gap-1">
              <span className="font-mono text-2xl font-semibold tracking-widest">{event.inviteCode}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Kopier kode"
                onClick={async () => {
                  await navigator.clipboard.writeText(event.inviteCode ?? "");
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                <Copy />
              </Button>
              {copied && <span className="text-xs text-muted-foreground">Kopiert</span>}
            </dd>
          </div>
          <Stat label="Deltakere" value={participants.length} />
          <Stat label="Team" value={teamList.length} />
          <Stat label="Sprinter" value={hasSprints ? sprints.length : 1} />
        </dl>

        {error && <p className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">{error}</p>}

        <Tabs defaultValue="sprints">
          <TabsList>
            <TabsTrigger value="sprints">Sprinter</TabsTrigger>
            <TabsTrigger value="teams">Team</TabsTrigger>
            <TabsTrigger value="people">Deltakere</TabsTrigger>
          </TabsList>

          <TabsContent value="sprints" className="mt-4 space-y-3">
            <Toolbar text="Deltakerne planlegger issues inn i en sprint. Issues kan bare lukkes mens en sprint pågår, og en issue som lukkes i en annen sprint enn den var planlagt i, flyttes dit.">
              <Button variant="outline" size="sm" onClick={() => setOpen({ kind: "split" })}>
                <Scissors />
                Del opp
              </Button>
              <Button size="sm" onClick={() => setOpen({ kind: "sprint" })}>
                <Plus />
                Ny sprint
              </Button>
            </Toolbar>
            {!hasSprints ? (
              <Empty title="Arrangementet er én sprint">
                Del det opp i flere sprinter for å få en burndown og et tempo per sprint.
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sprint</TableHead>
                    <TableHead>Start</TableHead>
                    <TableHead>Slutt</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sprints.map((s) => {
                    const phase = sprintPhase(s, now);
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">{s.name}</TableCell>
                        <TableCell>{formatDateTime(s.startsAt)}</TableCell>
                        <TableCell>{formatDateTime(s.endsAt)}</TableCell>
                        <TableCell>
                          <Badge variant={phase === "running" ? "default" : "secondary"}>
                            {phase === "running" ? "Pågår" : phase === "before" ? "Kommer" : "Ferdig"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <RowMenu>
                            <DropdownMenuItem onSelect={() => setOpen({ kind: "sprint", sprint: s })}>
                              Rediger
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                confirm({
                                  title: `Slette ${s.name}?`,
                                  description:
                                    "Issuene blir værende. De som var planlagt i denne sprinten, havner i sprinten som pågår (eller den neste).",
                                  confirmLabel: "Slett",
                                  destructive: true,
                                  onConfirm: () => deleteSprint.mutate(s.id),
                                })
                              }
                            >
                              Slett
                            </DropdownMenuItem>
                          </RowMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="teams" className="mt-4 space-y-3">
            <Toolbar text="Deltakere velger eller lager team når de blir med. Her kan du lage, endre og slette team.">
              <Button size="sm" onClick={() => setOpen({ kind: "team" })}>
                <Plus />
                Nytt team
              </Button>
            </Toolbar>
            {teamList.length === 0 ? (
              <Empty title="Ingen team ennå">Lag et team, eller la deltakerne lage dem selv.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Team</TableHead>
                    <TableHead>Medlemmer</TableHead>
                    <TableHead className="text-right">Score</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {teamList.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="max-w-48 truncate font-medium">{t.name}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex -space-x-1.5">
                            {t.members.map((m) => (
                              <UserAvatar key={m.id} user={m} className="size-6 ring-2 ring-background" />
                            ))}
                          </div>
                          <span className="truncate text-sm text-muted-foreground">
                            {t.members.map((m) => m.name).join(", ") || "Tomt"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{standings.get(t.id)?.score ?? 0}</TableCell>
                      <TableCell>
                        <RowMenu>
                          <DropdownMenuItem onSelect={() => setOpen({ kind: "team", team: t })}>
                            Gi nytt navn
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() =>
                              confirm({
                                title: `Slette ${t.name}?`,
                                description:
                                  "Medlemmene blir uten team og blir bedt om å velge et nytt neste gang de åpner arrangementet. Issuene deres blir værende.",
                                confirmLabel: "Slett",
                                destructive: true,
                                onConfirm: () => deleteTeam.mutate(t.id),
                              })
                            }
                          >
                            Slett team
                          </DropdownMenuItem>
                        </RowMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="people" className="mt-4 space-y-3">
            <Toolbar text={`Del koden ${event.inviteCode} for å få med flere.`} />
            {participants.length === 0 ? (
              <Empty title="Ingen deltakere ennå">Deltakere blir med ved å skrive inn invitasjonskoden.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Navn</TableHead>
                    <TableHead>Team</TableHead>
                    <TableHead className="text-right">Lukket</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {participants.map((p) => {
                    const team = teamList.find((t) => t.id === p.teamId);
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="flex max-w-56 items-center gap-2">
                            <UserAvatar user={p} className="size-7 shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate font-medium">{p.name}</p>
                              <p className="truncate text-xs text-muted-foreground">@{p.username}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {team ? team.name : <span className="text-muted-foreground">Uten team</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {people.get(p.id)?.pointsClosed ?? 0}
                        </TableCell>
                        <TableCell>
                          <RowMenu>
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger>Flytt til team</DropdownMenuSubTrigger>
                              <DropdownMenuSubContent>
                                <DropdownMenuRadioGroup
                                  value={p.teamId ?? NO_TEAM}
                                  onValueChange={(teamId) => setTeam.mutate({ userId: p.id, teamId, from: p.teamId })}
                                >
                                  {teamList.map((t) => (
                                    <DropdownMenuRadioItem key={t.id} value={t.id}>
                                      {t.name}
                                    </DropdownMenuRadioItem>
                                  ))}
                                  <DropdownMenuSeparator />
                                  <DropdownMenuRadioItem value={NO_TEAM}>Uten team</DropdownMenuRadioItem>
                                </DropdownMenuRadioGroup>
                              </DropdownMenuSubContent>
                            </DropdownMenuSub>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() =>
                                confirm({
                                  title: `Fjerne ${p.name} fra arrangementet?`,
                                  description: "Issuene deres i dette arrangementet slettes. Brukeren finnes fortsatt.",
                                  confirmLabel: "Fjern",
                                  destructive: true,
                                  onConfirm: () => removeFromEvent.mutate(p.id),
                                })
                              }
                            >
                              Fjern fra arrangementet
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                confirm({
                                  title: `Slette brukeren ${p.name}?`,
                                  description:
                                    "Brukeren og alle issuene deres, i alle arrangementer, slettes. Kan ikke angres.",
                                  confirmLabel: "Slett bruker",
                                  destructive: true,
                                  onConfirm: () => deleteUser.mutate(p.id),
                                })
                              }
                            >
                              Slett bruker
                            </DropdownMenuItem>
                          </RowMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {confirmDialog}

      <Dialog open={open?.kind === "event"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rediger arrangement</DialogTitle>
            <DialogDescription>Sprintene må ligge innenfor de nye tidene.</DialogDescription>
          </DialogHeader>
          <EventForm initial={event} submitLabel="Lagre" pending={updateEvent.isPending} onSubmit={(d) => updateEvent.mutate(d)} />
        </DialogContent>
      </Dialog>

      <Dialog open={open?.kind === "sprint"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{open?.kind === "sprint" && open.sprint ? `Rediger ${open.sprint.name}` : "Ny sprint"}</DialogTitle>
            <DialogDescription>
              Innenfor {formatDateTime(event.startsAt)} – {formatDateTime(event.endsAt)}, uten å overlappe andre sprinter.
            </DialogDescription>
          </DialogHeader>
          {open?.kind === "sprint" && (
            <EventForm
              initial={open.sprint ?? newSprintDefaults(sprints, hasSprints, event)}
              submitLabel={open.sprint ? "Lagre" : "Lag sprint"}
              pending={saveSprint.isPending}
              error={saveSprint.error}
              onSubmit={(d) => saveSprint.mutate({ ...d, sprintId: open.sprint?.id })}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open?.kind === "split"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Del opp i sprinter</DialogTitle>
            <DialogDescription>
              Lager like lange sprinter fra start til slutt og erstatter sprintene som finnes. Issuene som finnes,
              planlegges inn i sprinten de ble lukket i, eller sprinten som pågår.
            </DialogDescription>
          </DialogHeader>
          <SplitForm pending={split.isPending} error={split.error} onSubmit={(d) => split.mutate(d)} />
        </DialogContent>
      </Dialog>

      <Dialog open={open?.kind === "team"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{open?.kind === "team" && open.team ? "Gi nytt navn" : "Nytt team"}</DialogTitle>
          </DialogHeader>
          {open?.kind === "team" && (
            <NameForm
              initial={open.team?.name ?? ""}
              submitLabel={open.team ? "Lagre" : "Lag team"}
              pending={saveTeam.isPending}
              error={saveTeam.error}
              onSubmit={(name) => saveTeam.mutate({ teamId: open.team?.id, name })}
            />
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

/** A new sprint starts where the last one ended and runs two hours, inside the event. */
function newSprintDefaults(
  sprints: SprintInfo[],
  hasSprints: boolean,
  event: { startsAt: number; endsAt: number },
) {
  const startsAt = hasSprints ? sprints.at(-1)!.endsAt : event.startsAt;
  return {
    name: `Sprint ${hasSprints ? sprints.length + 1 : 1}`,
    startsAt,
    endsAt: Math.min(event.endsAt, startsAt + 2 * 3_600_000),
  };
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Toolbar({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-xl text-sm text-muted-foreground">{text}</p>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function RowMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Valg">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function SplitForm({
  pending,
  error,
  onSubmit,
}: {
  pending: boolean;
  error: unknown;
  onSubmit: (d: { count: number; breakMinutes: number }) => void;
}) {
  const [count, setCount] = useState("3");
  const [breakMinutes, setBreakMinutes] = useState("0");
  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit({ count: Number(count), breakMinutes: Number(breakMinutes) });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="split-count">Antall sprinter</Label>
          <Input id="split-count" type="number" min={1} max={20} value={count} onChange={(e) => setCount(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="split-break">Pause mellom (min)</Label>
          <Input
            id="split-break"
            type="number"
            min={0}
            max={240}
            step={5}
            value={breakMinutes}
            onChange={(e) => setBreakMinutes(e.target.value)}
          />
        </div>
      </div>
      {!!error && <p className="text-sm text-destructive">{errorMessage(error)}</p>}
      <Button type="submit" className="w-full" disabled={pending || Number(count) < 1}>
        Del opp
      </Button>
    </form>
  );
}

function NameForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial: string;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) onSubmit(name.trim());
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="team-name">Navn</Label>
        <Input id="team-name" value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} />
      </div>
      {!!error && <p className="text-sm text-destructive">{errorMessage(error)}</p>}
      <Button type="submit" className="w-full" disabled={!name.trim() || pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
