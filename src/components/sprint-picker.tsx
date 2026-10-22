import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { defaultSprint, sprintPhase } from "~/lib/sprint";
import { formatTime } from "~/lib/time";
import type { EventView } from "~/lib/types";

/**
 * Which sprint's burndown to show: the running one by default (else the next,
 * else the last), or "all" for the whole event. Events without sprints are
 * always "all".
 */
export function useSprintChoice(view: Pick<EventView, "sprints" | "hasSprints"> | undefined) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [fallback, setFallback] = useState("all");
  // Worked out after mount, since it depends on the clock.
  useEffect(() => {
    if (view?.hasSprints) setFallback(defaultSprint(view.sprints, Date.now()).id);
  }, [view?.hasSprints, view?.sprints]);
  const sprintId = view?.hasSprints ? (chosen ?? fallback) : "all";
  return [sprintId, setChosen] as const;
}

export function SprintPicker({
  view,
  value,
  onChange,
  container,
}: {
  view: Pick<EventView, "sprints" | "hasSprints">;
  value: string;
  onChange: (id: string) => void;
  /** Where to render the list, e.g. inside a fullscreen element. */
  container?: HTMLElement | null;
}) {
  if (!view.hasSprints) return null;
  const now = Date.now();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className="w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent container={container}>
        {view.sprints.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
            <span className="text-muted-foreground">
              {" "}
              {formatTime(s.startsAt)}–{formatTime(s.endsAt)}
              {sprintPhase(s, now) === "running" ? " · nå" : ""}
            </span>
          </SelectItem>
        ))}
        <SelectItem value="all">Hele arrangementet</SelectItem>
      </SelectContent>
    </Select>
  );
}
