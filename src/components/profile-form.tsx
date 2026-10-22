import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PhotoCapture } from "~/components/photo-capture";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { updateProfile } from "~/lib/fns/users";
import {
  GENDER_LABEL,
  STOMACH_LABEL,
  type CurrentUser,
  type Gender,
  type Stomach,
} from "~/lib/types";
import { errorMessage, initials } from "~/lib/utils";

// The same questions ulykke-promille asks: sex and weight for the Widmark
// distribution ratio, height for Forrest's BMI correction, and how much
// you've eaten for absorption and elimination.
export function ProfileForm({
  user,
  submitLabel,
  onSaved,
}: {
  user: CurrentUser;
  submitLabel: string;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.name);
  const [gender, setGender] = useState<Gender | "">(user.gender ?? "");
  const [weight, setWeight] = useState(String(user.weightKg ?? 75));
  const [height, setHeight] = useState(String(user.heightCm ?? 175));
  const [stomach, setStomach] = useState<Stomach>(user.stomach);
  const [avatar, setAvatar] = useState<string | null>(user.avatar);

  const save = useMutation({
    mutationFn: () =>
      updateProfile({
        data: {
          name: name.trim(),
          gender: gender as Gender,
          weightKg: Number(weight),
          heightCm: height ? Number(height) : null,
          stomach,
          avatar,
        },
      }),
    onSuccess: (u) => {
      qc.setQueryData(["currentUser"], u);
      qc.invalidateQueries();
      onSaved?.();
    },
  });

  const canSubmit = name.trim() !== "" && gender !== "" && Number(weight) >= 30;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (canSubmit) save.mutate();
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="grid gap-8 md:grid-cols-2">
        <fieldset className="space-y-4">
          <legend className="mb-4 font-semibold">Om deg</legend>
          <PhotoCapture value={avatar} onChange={setAvatar} fallbackInitials={initials(name)} />
          <div className="space-y-2">
            <Label htmlFor="name">Navn</Label>
            <Input id="name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <p className="text-xs text-muted-foreground">Vises på leaderboard og board.</p>
          </div>
        </fieldset>
        <fieldset className="space-y-4">
          <legend className="mb-4 font-semibold">Til promilleberegningen</legend>
          <div className="space-y-2">
            <Label>Kjønn</Label>
            <Choice
              value={gender}
              onChange={setGender}
              options={(Object.keys(GENDER_LABEL) as Gender[]).map((g) => ({ value: g, label: GENDER_LABEL[g] }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="weight">Vekt (kg)</Label>
              <Input
                id="weight"
                type="number"
                inputMode="numeric"
                min={30}
                max={250}
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="height">Høyde (cm)</Label>
              <Input
                id="height"
                type="number"
                inputMode="numeric"
                min={120}
                max={230}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Hvor mye har du spist?</Label>
            <Choice
              value={stomach}
              onChange={setStomach}
              options={(Object.keys(STOMACH_LABEL) as Stomach[]).map((v) => ({ value: v, label: STOMACH_LABEL[v] }))}
            />
          </div>
        </fieldset>
      </div>
      <div className="mt-8 flex flex-col-reverse items-stretch gap-3 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Bare promilletallet vises for andre, aldri vekt eller høyde.
        </p>
        <Button type="submit" className="sm:min-w-40" disabled={!canSubmit || save.isPending}>
          {save.isPending ? "Lagrer…" : submitLabel}
        </Button>
      </div>
      {save.error && <p className="mt-3 text-sm text-destructive">{errorMessage(save.error)}</p>}
    </form>
  );
}

/** Buttons side by side, one of them picked. */
function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T | "";
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      className="w-full"
      value={value}
      // Radix sends "" when the picked button is clicked again; keep the choice.
      onValueChange={(v) => v && onChange(v as T)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="flex-1">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
