import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "~/components/app-shell";
import { OnboardingSteps } from "~/components/onboarding-steps";
import { ProfileForm } from "~/components/profile-form";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { useCurrentUser } from "~/lib/session";

export const Route = createFileRoute("/_authed/profil")({
  component: ProfilePage,
});

function ProfilePage() {
  const { data: me } = useCurrentUser();
  const navigate = useNavigate();
  if (!me) return null;
  const onboarding = !me.profileComplete;
  return (
    <AppShell setup={onboarding}>
      <div className="mx-auto max-w-3xl">
        {!onboarding && (
          <Button variant="ghost" size="sm" className="-ml-3 mb-4" onClick={() => window.history.back()}>
            <ArrowLeft />
            Tilbake
          </Button>
        )}
        <div className={onboarding ? "flex flex-col items-center text-center" : undefined}>
          {onboarding && <OnboardingSteps current={1} />}
          <h1 className={onboarding ? "mt-8 text-3xl font-semibold" : "text-3xl font-semibold"}>
            {onboarding ? "Litt om deg" : "Profil"}
          </h1>
          <p className="mt-2 text-muted-foreground">
            Kjønn, vekt, høyde og hvor mye du har spist brukes til å estimere promillen din.
          </p>
        </div>
        <Card className="mt-8">
          <CardContent>
            <ProfileForm
              user={me}
              submitLabel={onboarding ? "Fortsett" : "Lagre"}
              // Onboarding goes on to the invite code; otherwise back to where you came from.
              onSaved={() => (onboarding ? navigate({ to: "/events" }) : window.history.back())}
            />
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
