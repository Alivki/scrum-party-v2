import { Check } from "lucide-react";
import { cn } from "~/lib/utils";

const STEPS = ["Om deg", "Invitasjonskode", "Team"] as const;

/** Where a new person is in getting set up: profile, then invite code, then team. */
export function OnboardingSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const done = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-border sm:w-10" />}
            <span
              className={cn(
                "num grid size-6 place-items-center rounded-sm border text-xs font-medium",
                (done || active) && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {done ? <Check className="size-3.5" /> : step}
            </span>
            <span className={cn(active ? "font-medium" : "text-muted-foreground", "hidden sm:inline")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
