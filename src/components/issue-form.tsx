import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { DRINK_TYPE_LABEL, DRINK_TYPES, type DrinkType } from "~/lib/bac";
import { createIssues, updateIssue } from "~/lib/fns/issues";
import { BOARD_KEYS, q } from "~/lib/queries";
import { calcAlcoholUnits, calcStoryPoints, defaultSprint, issueSprintId } from "~/lib/sprint";
import type { Issue } from "~/lib/types";
import { errorMessage } from "~/lib/utils";

const PRESETS: { name: string; type: DrinkType; size: number; percent: number }[] = [
  { name: "Pils 0.5L", type: "beer", size: 500, percent: 4.7 },
  { name: "Pils 0.33L", type: "beer", size: 330, percent: 4.7 },
  { name: "Cider", type: "cider_or_seltzer", size: 330, percent: 4.5 },
  { name: "Vin", type: "wine", size: 175, percent: 12 },
  { name: "Shot", type: "shot", size: 40, percent: 40 },
  { name: "G&T", type: "cocktail", size: 330, percent: 8 },
  { name: "Energi + vodka", type: "cocktail", size: 250, percent: 12 },
  { name: "Vann", type: "beer", size: 500, percent: 0 },
];

const SIZES = [20, 40, 100, 175, 250, 330, 400, 500, 660, 750, 1000];

export function IssueForm({
  eventId,
  initial,
  onDone,
}: {
  eventId: string;
  initial?: Issue;
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const view = useQuery(q.event(eventId));
  const sprints = view.data?.hasSprints ? view.data.sprints : [];
  // Planned for the sprint running now (or the next one) unless picked.
  const [sprintId, setSprintId] = useState<string | null>(initial?.sprintId ?? null);
  const chosenSprint =
    sprints.length === 0 ? null : (sprintId ?? (initial ? issueSprintId(initial, sprints, Date.now()) : defaultSprint(sprints, Date.now()).id));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [drinkName, setDrinkName] = useState(initial?.drinkName ?? "Pils 0.5L");
  const [drinkType, setDrinkType] = useState<DrinkType>((initial?.drinkType as DrinkType) ?? "beer");
  const [size, setSize] = useState(initial?.drinkSizeMl ?? 500);
  const [percent, setPercent] = useState(String(initial?.alcoholPercent ?? 4.7));
  const [quantity, setQuantity] = useState(1);

  const abv = Number(percent) || 0;
  const points = calcStoryPoints(size, abv);

  const save = useMutation({
    mutationFn: async () => {
      const drink = {
        sprintId: chosenSprint,
        title: title.trim() || drinkName,
        drinkName,
        drinkType,
        drinkSizeMl: size,
        alcoholPercent: abv,
      };
      if (initial) await updateIssue({ data: { id: initial.id, ...drink } });
      else await createIssues({ data: { eventId, ...drink, quantity } });
    },
    onSuccess: () => {
      for (const key of BOARD_KEYS) qc.invalidateQueries({ queryKey: key });
      if (!initial) {
        setTitle("");
        setQuantity(1);
      }
      onDone?.();
    },
  });

  function pick(p: (typeof PRESETS)[number]) {
    setDrinkName(p.name);
    setDrinkType(p.type);
    setSize(p.size);
    setPercent(String(p.percent));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Button
            key={p.name}
            type="button"
            size="sm"
            variant={drinkName === p.name ? "default" : "outline"}
            onClick={() => pick(p)}
          >
            {p.name}
          </Button>
        ))}
      </div>

      {sprints.length > 0 && (
        <div className="space-y-2">
          <Label>Sprint</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            className="w-full flex-wrap"
            value={chosenSprint ?? ""}
            onValueChange={(v) => v && setSprintId(v)}
          >
            {sprints.map((sp) => (
              <ToggleGroupItem key={sp.id} value={sp.id} className="flex-1">
                {sp.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="title">Tittel</Label>
        <Input
          id="title"
          placeholder={`f.eks. «Refaktorer ${drinkName.toLowerCase()}»`}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="drink">Drikke</Label>
          <Input id="drink" value={drinkName} maxLength={60} onChange={(e) => setDrinkName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Type</Label>
          <Select value={drinkType} onValueChange={(v) => setDrinkType(v as DrinkType)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DRINK_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {DRINK_TYPE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Mengde</Label>
          <Select value={String(size)} onValueChange={(v) => setSize(Number(v))}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...new Set([...SIZES, size])]
                .sort((a, b) => a - b)
                .map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {s} ml
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="abv">Alkohol (%)</Label>
          <Input
            id="abv"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={0}
            max={96}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        {!initial ? (
          <div className="flex items-center gap-2">
            <Label>Antall</Label>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Færre"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              <Minus />
            </Button>
            <span className="w-6 text-center tabular-nums">{quantity}</span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Flere"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
            >
              <Plus />
            </Button>
          </div>
        ) : (
          <span />
        )}
        <p className="text-sm text-muted-foreground">
          {calcAlcoholUnits(size, abv)} enheter · <span className="font-medium text-foreground">{points} poeng</span>
          {quantity > 1 && !initial ? ` × ${quantity}` : ""}
        </p>
      </div>

      {save.error && <p className="text-sm text-destructive">{errorMessage(save.error)}</p>}
      <Button type="submit" className="w-full" disabled={save.isPending || !drinkName.trim()}>
        {initial ? "Lagre" : quantity > 1 ? `Opprett ${quantity} issues` : "Opprett issue"}
      </Button>
    </form>
  );
}
