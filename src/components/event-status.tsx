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

/** "Pågår" with a pulsing dot, for a sprint that's running. */
export function LiveDot({ label = "Pågår" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-signal uppercase">
      <span className="relative flex size-2">
        <span className="absolute inset-0 animate-ping rounded-full bg-signal opacity-60" />
        <span className="relative size-2 rounded-full bg-signal" />
      </span>
      {label}
    </span>
  );
}

const PHASE_LABEL = { before: "Starter snart", running: "Pågår", after: "Ferdig" } as const;

export function PhaseBadge({ event }: { event: Pick<EventInfo, "startsAt" | "endsAt"> }) {
  const now = useNow(30_000);
  if (now === null) return null;
  const phase = sprintPhase(event, now);
  if (phase === "running") return <LiveDot />;
  return <Badge variant="secondary">{PHASE_LABEL[phase]}</Badge>;
}

