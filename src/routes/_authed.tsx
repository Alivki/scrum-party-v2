import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { currentUserQuery } from "~/lib/session";

// Every page except the login page lives under here. You're sent to / when
// signed out, and to /profil until your profile has what the promille
// estimate needs. Admins don't play, so they skip the profile.
export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context, location }) => {
    const user = await context.queryClient.fetchQuery(currentUserQuery);
    if (!user) throw redirect({ to: "/" });
    if (user.role !== "admin" && !user.profileComplete && location.pathname !== "/profil") {
      throw redirect({ to: "/profil" });
    }
    return { user };
  },
  component: Outlet,
});
