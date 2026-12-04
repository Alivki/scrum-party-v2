import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { AppShell } from "~/components/app-shell";
import { useConfirm } from "~/components/confirm";
import { UserAvatar } from "~/components/user-avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { adminDeleteUser, adminListUsers, adminUpdateUser } from "~/lib/fns/users";
import { useCurrentUser } from "~/lib/session";
import { errorMessage } from "~/lib/utils";

export const Route = createFileRoute("/_authed/admin/brukere")({
  component: UsersPage,
});

type AdminUser = Awaited<ReturnType<typeof adminListUsers>>[number];

function UsersPage() {
  const qc = useQueryClient();
  const { data: me } = useCurrentUser();
  const { data: users = [], isLoading } = useQuery({ queryKey: ["admin-users"], queryFn: () => adminListUsers() });
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [filter, setFilter] = useState("");

  const remove = useMutation({
    mutationFn: (userId: string) => adminDeleteUser({ data: { userId } }),
    onSettled: () => qc.invalidateQueries(),
  });

  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? users.filter((u) => u.name.toLowerCase().includes(needle) || u.username?.toLowerCase().includes(needle))
    : users;

  function askDelete(u: AdminUser) {
    confirm({
      title: `Slette ${u.name}?`,
      description:
        "Kontoen slettes helt, med profil, bilde, team-plasser og alle issues i alle arrangementer. Kan ikke angres.",
      confirmLabel: "Slett bruker",
      destructive: true,
      onConfirm: () => remove.mutate(u.id),
    });
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">Brukere</h1>
            <p className="mt-1 text-muted-foreground">
              Alle kontoer. Klikk en bruker for å endre navn, rolle, bilde eller passord.
            </p>
          </div>
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Søk navn eller brukernavn"
            className="w-full sm:w-64"
          />
        </div>

        {remove.error && <p className="text-sm text-destructive">{errorMessage(remove.error)}</p>}

        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Bruker</TableHead>
                <TableHead>Rolle</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Arrangementer</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={4} className="pl-4 text-muted-foreground">
                    Laster…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="pl-4 text-muted-foreground">
                    Ingen brukere.
                  </TableCell>
                </TableRow>
              )}
              {shown.map((u) => (
                <TableRow key={u.id} className="cursor-pointer" onClick={() => setEditing(u)}>
                  <TableCell className="w-full max-w-0 pl-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar user={u} className="size-8 shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {u.name}
                          {u.id === me?.id && <span className="font-normal text-muted-foreground"> (deg)</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">@{u.username}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={u.role === "admin" ? "default" : "secondary"}>
                      {u.role === "admin" ? "Admin" : "Bruker"}
                    </Badge>
                  </TableCell>
                  <TableCell className="num hidden text-right sm:table-cell">{u.events}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`Valg for ${u.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(u)}>
                          <Pencil aria-hidden />
                          Rediger
                        </DropdownMenuItem>
                        {u.id !== me?.id && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => askDelete(u)}>
                              <Trash2 aria-hidden />
                              Slett bruker
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      {dialog}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {editing && (
            <EditUserForm
              key={editing.id}
              user={editing}
              isSelf={editing.id === me?.id}
              onDone={() => setEditing(null)}
              onDelete={() => {
                const u = editing;
                setEditing(null);
                askDelete(u);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function EditUserForm({
  user,
  isSelf,
  onDone,
  onDelete,
}: {
  user: AdminUser;
  isSelf: boolean;
  onDone: () => void;
  onDelete: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<"user" | "admin">(user.role);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [password, setPassword] = useState("");

  const save = useMutation({
    mutationFn: () =>
      adminUpdateUser({
        data: {
          userId: user.id,
          name: name.trim(),
          role,
          removeAvatar,
          newPassword: password ? password : undefined,
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries();
      onDone();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (password && password.length < 6) return;
    save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <DialogHeader>
        <DialogTitle className="truncate">Rediger {user.name}</DialogTitle>
        <DialogDescription>@{user.username}</DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="admin-user-name">Navn</Label>
        <Input id="admin-user-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="space-y-2">
        <Label>Rolle</Label>
        <ToggleGroup
          type="single"
          variant="outline"
          value={role}
          onValueChange={(v) => v && setRole(v as "user" | "admin")}
          disabled={isSelf}
        >
          <ToggleGroupItem value="user">Bruker</ToggleGroupItem>
          <ToggleGroupItem value="admin">Admin</ToggleGroupItem>
        </ToggleGroup>
        {isSelf && <p className="text-xs text-muted-foreground">Du kan ikke endre din egen rolle.</p>}
      </div>

      <div className="space-y-2">
        <Label>Bilde</Label>
        <div className="flex items-center gap-3">
          <UserAvatar user={{ name, avatar: removeAvatar ? null : user.avatar }} className="size-12" />
          {user.avatar && (
            <Button type="button" variant="outline" size="sm" onClick={() => setRemoveAvatar((v) => !v)}>
              {removeAvatar ? "Angre" : "Fjern bilde"}
            </Button>
          )}
          {!user.avatar && <span className="text-sm text-muted-foreground">Ingen bilde</span>}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="admin-user-password">Nytt passord</Label>
        <Input
          id="admin-user-password"
          type="text"
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="La stå tomt for å beholde"
        />
        <p className="text-xs text-muted-foreground">
          {password && password.length < 6
            ? "Minst 6 tegn."
            : isSelf
              ? "Endrer ditt eget passord."
              : "Brukeren logges ut overalt og må logge inn med det nye passordet."}
        </p>
      </div>

      {save.error && <p className="text-sm text-destructive">{errorMessage(save.error)}</p>}

      <DialogFooter className="gap-2 sm:justify-between">
        {!isSelf ? (
          <Button type="button" variant="ghost" className="text-destructive" onClick={onDelete}>
            <Trash2 />
            Slett bruker
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Avbryt
          </Button>
          <Button type="submit" disabled={save.isPending || !name.trim() || (!!password && password.length < 6)}>
            {save.isPending ? "Lagrer…" : "Lagre"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
