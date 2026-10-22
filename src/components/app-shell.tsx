import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { UserAvatar } from "~/components/user-avatar";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useCurrentUser, useLogout } from "~/lib/session";

/** `bleed` drops the main padding, for pages built from full-width sections. */
export function AppShell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const { data: me } = useCurrentUser();
  const logout = useLogout();
  const isAdmin = me?.role === "admin";
  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link to={isAdmin ? "/admin" : "/events"} className="font-semibold">
            Scrumfest 2.0
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {/* Admins run events rather than join them, so they only get Admin. */}
            <Button variant="ghost" size="sm" asChild>
              {isAdmin ? <Link to="/admin">Admin</Link> : <Link to="/events">Arrangementer</Link>}
            </Button>
          </nav>
          <div className="ml-auto">
            {me && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-2">
                    <UserAvatar user={me} className="size-6" />
                    <span className="hidden sm:inline">{me.name}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>@{me.username}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {!isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/profil">Profil</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => logout()}>Logg ut</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </header>
      {bleed ? <main>{children}</main> : <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>}
    </div>
  );
}
