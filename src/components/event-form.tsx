import { useState, type FormEvent } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { toDateTimeLocal } from "~/lib/time";
import { errorMessage } from "~/lib/utils";

const H = 3_600_000;

export function EventForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial?: { name: string; startsAt: number; endsAt: number };
  submitLabel: string;
  pending?: boolean;
  error?: unknown;
  onSubmit: (d: { name: string; startsAt: number; endsAt: number }) => void;
}) {
  // datetime-local is in the browser's time zone, so these are only read on the client.
  const [name, setName] = useState(initial?.name ?? "");
  const [start, setStart] = useState(() =>
    initial ? toDateTimeLocal(initial.startsAt) : "",
  );
  const [end, setEnd] = useState(() => (initial ? toDateTimeLocal(initial.endsAt) : ""));
  const startsAt = start ? new Date(start).getTime() : Number.NaN;
  const endsAt = end ? new Date(end).getTime() : Number.NaN;
  const valid = name.trim() !== "" && Number.isFinite(startsAt) && Number.isFinite(endsAt) && endsAt > startsAt;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) onSubmit({ name: name.trim(), startsAt, endsAt });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="event-name">Navn</Label>
        <Input id="event-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="event-start">Start</Label>
        <Input
          id="event-start"
          type="datetime-local"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            if (!end && e.target.value) setEnd(toDateTimeLocal(new Date(e.target.value).getTime() + 5 * H));
          }}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="event-end">Slutt</Label>
        <Input id="event-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        {Number.isFinite(startsAt) && Number.isFinite(endsAt) && endsAt <= startsAt && (
          <p className="text-xs text-destructive">Slutt må være etter start.</p>
        )}
      </div>
      {!!error && <p className="text-sm text-destructive">{errorMessage(error)}</p>}
      <Button type="submit" className="w-full" disabled={!valid || pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
