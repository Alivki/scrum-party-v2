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
import { cn } from "~/lib/utils";

/** The project key in a box, then the name, like a tracker's project switcher. */
export function Wordmark({ className, size = "sm" }: { className?: string; size?: "sm" | "lg" }) {
  const lg = size === "lg";
  return (
    <span className={cn("flex items-center", lg ? "gap-3" : "gap-2.5", className)}>
      <span className={cn("font-semibold tracking-tight", lg && "text-4xl")}>Scrumfest</span>
      <span
        className={cn(
          "num rounded-sm border text-muted-foreground",
          lg ? "px-1.5 text-sm leading-6" : "px-1 text-[0.6875rem] leading-4",
        )}
      >
        v2.0
      </span>
    </span>
  );
}

/**
 * `bleed` drops the main padding, for pages built from full-width sections.
 * `setup` hides the nav links while someone is still getting set up.
 */
export function AppShell({
  children,
  bleed = false,
  setup = false,
}: {
  children: ReactNode;
  bleed?: boolean;
  setup?: boolean;
}) {
  const { data: me } = useCurrentUser();
  const logout = useLogout();
  const isAdmin = me?.role === "admin";
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link to={isAdmin ? "/admin" : "/events"} className="flex items-center">
            <Wordmark />
          </Link>
          {!setup && (
            <nav className="flex items-center gap-1 text-sm">
              {/* Admins run events rather than join them, so they only get Admin. */}
              <Button variant="ghost" size="sm" asChild>
                {isAdmin ? <Link to="/admin">Admin</Link> : <Link to="/events">Arrangementer</Link>}
              </Button>
              {isAdmin && (
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/admin/brukere">Brukere</Link>
                </Button>
              )}
            </nav>
          )}
          <div className="ml-auto">
            {me && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-2">
                    <UserAvatar user={me} className="size-6" />
                    <span className="hidden max-w-40 truncate sm:inline">{me.name}</span>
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
                  {isAdmin && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link to="/admin">Arrangementer</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link to="/admin/brukere">Brukere</Link>
                      </DropdownMenuItem>
                    </>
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
