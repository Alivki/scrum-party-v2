import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Wordmark } from "~/components/app-shell";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { signIn, signUp } from "~/lib/auth-client";
import { currentUserQuery } from "~/lib/session";

export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    const user = await context.queryClient.fetchQuery(currentUserQuery);
    if (user) throw redirect({ to: "/events" });
  },
  component: LoginPage,
});

function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <Wordmark size="lg" className="mb-10" />
        <Tabs defaultValue="login" className="w-full">
          <TabsList className="mb-6 grid h-10 w-full grid-cols-2">
            <TabsTrigger value="login">Logg inn</TabsTrigger>
            <TabsTrigger value="register">Ny bruker</TabsTrigger>
          </TabsList>
          <TabsContent value="login">
            <AuthForm mode="login" />
          </TabsContent>
          <TabsContent value="register">
            <AuthForm mode="register" />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{1,40}$/.test(name)) {
      setError("Brukernavn kan bare ha a–z, 0–9, punktum, bindestrek og understrek.");
      return;
    }
    if (password.length < 6) {
      setError("Passordet må ha minst 6 tegn.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const res = await signIn.username({ username: name, password });
        if (res.error) throw new Error("Feil brukernavn eller passord.");
      } else {
        // The username plugin needs email/password on, so every account gets a made-up address.
        const res = await signUp.email({
          email: `${name}@scrum-party2.0.local`,
          password,
          name,
          username: name,
        });
        if (res.error) {
          throw new Error(
            res.error.code === "USERNAME_IS_ALREADY_TAKEN" || res.error.code?.startsWith("USER_ALREADY_EXISTS")
              ? "Brukernavnet er tatt."
              : res.error.code === "INVALID_USERNAME"
                ? "Brukernavn kan bare ha a–z, 0–9, punktum, bindestrek og understrek."
                : (res.error.message ?? "Klarte ikke å lage bruker."),
          );
        }
      }
      await qc.invalidateQueries({ queryKey: ["currentUser"] });
      // The _authed guard sends new users on to /profil.
      await navigate({ to: "/events" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${mode}-username`}>Brukernavn</Label>
        <Input
          id={`${mode}-username`}
          autoComplete="username"
          autoCapitalize="none"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${mode}-password`}>Passord</Label>
        <Input
          id={`${mode}-password`}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {mode === "login" ? "Logg inn" : "Lag bruker"}
      </Button>
      {mode === "register" && (
        <p className="text-xs text-muted-foreground">
          Etterpå fyller du inn kjønn, vekt og høyde (for promilleberegningen) og skriver inn invitasjonskoden.
        </p>
      )}
    </form>
  );
}
