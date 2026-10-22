import { useEffect, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { sprintPhase, type SprintPhase } from "~/lib/sprint";
import type { EventInfo } from "~/lib/types";

/** Ticks every second on the client. Null until mounted, so SSR and hydration agree. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useEventPhase(event: Pick<EventInfo, "startsAt" | "endsAt">): SprintPhase | null {
  const now = useNow();
  return now === null ? null : sprintPhase(event, now);
}

export function formatCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d > 0 ? `${d}d ` : ""}${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function Countdown({ to, className }: { to: number; className?: string }) {
  const now = useNow();
  return (
    <span className={className} suppressHydrationWarning>
      {now === null ? "--:--:--" : formatCountdown(to - now)}
    </span>
  );
}

const PHASE_LABEL = { before: "Starter snart", running: "Pågår", after: "Ferdig" } as const;

export function PhaseBadge({ event }: { event: Pick<EventInfo, "startsAt" | "endsAt"> }) {
  const now = useNow(30_000);
  if (now === null) return null;
  const phase = sprintPhase(event, now);
  return <Badge variant={phase === "running" ? "default" : "secondary"}>{PHASE_LABEL[phase]}</Badge>;
}

