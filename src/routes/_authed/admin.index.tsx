import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { MoreHorizontal, Plus } from "lucide-react";
import { useState } from "react";
import { AppShell } from "~/components/app-shell";
import { useConfirm } from "~/components/confirm";
import { EventForm } from "~/components/event-form";
import { PhaseBadge } from "~/components/event-status";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { adminCreateEvent, adminDeleteEvent } from "~/lib/fns/events";
import { q } from "~/lib/queries";
import { formatDateTime } from "~/lib/time";

export const Route = createFileRoute("/_authed/admin/")({
  component: AdminPage,
});

function AdminPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: events = [], isLoading } = useQuery(q.myEvents());
  const { confirm, dialog } = useConfirm();
  const [creating, setCreating] = useState(false);
  const create = useMutation({
    mutationFn: (d: { name: string; startsAt: number; endsAt: number }) => adminCreateEvent({ data: d }),
    onSuccess: async ({ eventId }) => {
      await qc.invalidateQueries({ queryKey: ["events"] });
      navigate({ to: "/admin/e/$eventId", params: { eventId } });
    },
  });
  const remove = useMutation({
    mutationFn: (eventId: string) => adminDeleteEvent({ data: { eventId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">Arrangementer</h1>
            <p className="mt-1 text-muted-foreground">Lag arrangementer, del dem opp i sprinter og styr team og deltakere.</p>
          </div>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Nytt arrangement
          </Button>
        </div>

        {!isLoading && events.length === 0 ? (
          <div className="rounded-lg border border-dashed px-6 py-16 text-center">
            <p className="font-medium">Ingen arrangementer ennå</p>
            <p className="mt-1 text-sm text-muted-foreground">Lag det første, så får du en invitasjonskode å dele.</p>
            <Button className="mt-4" onClick={() => setCreating(true)}>
              <Plus />
              Nytt arrangement
            </Button>
          </div>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Arrangement</TableHead>
                  <TableHead>Kode</TableHead>
                  <TableHead className="text-right">Deltakere</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="pl-4">
                      <Link to="/admin/e/$eventId" params={{ eventId: e.id }} className="group block">
                        <span className="flex items-center gap-2">
                          <span className="font-medium group-hover:underline">{e.name}</span>
                          <PhaseBadge event={e} />
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {formatDateTime(e.startsAt)} – {formatDateTime(e.endsAt)}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono">{e.inviteCode}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.memberCount}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-8" aria-label="Valg">
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link to="/admin/e/$eventId" params={{ eventId: e.id }}>
                              Administrer
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link to="/e/$eventId/felles" params={{ eventId: e.id }}>
                              Felles-visning
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => navigator.clipboard.writeText(e.inviteCode ?? "")}>
                            Kopier invitasjonskode
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() =>
                              confirm({
                                title: `Slette ${e.name}?`,
                                description:
                                  "Alle sprinter, team og issues i arrangementet slettes. Brukerne blir værende. Kan ikke angres.",
                                confirmLabel: "Slett",
                                destructive: true,
                                onConfirm: () => remove.mutate(e.id),
                              })
                            }
                          >
                            Slett
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {dialog}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nytt arrangement</DialogTitle>
            <DialogDescription>
              Kan vare over flere dager. Du kan dele det opp i sprinter etterpå.
            </DialogDescription>
          </DialogHeader>
          <EventForm submitLabel="Lag arrangement" pending={create.isPending} error={create.error} onSubmit={create.mutate} />
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
