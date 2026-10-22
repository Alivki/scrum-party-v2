// Ported unchanged from ulykke-promille (src/lib/bac.ts); only labels are translated.
const ETHANOL_DENSITY = 0.789;

// Without a height, the share of the body that alcohol spreads into is Widmark's
// average for each sex.
const DISTRIBUTION_RATIO = {
  male: 0.68,
  female: 0.55,
} as const;

// With a height, it's Forrest's (1986) formula from BMI, which Searle (2015) recommends
// over the averages: r = a − b·BMI. A straight line only holds for ordinary builds, so
// BMI is clamped to the range it's meant for.
const FORREST = {
  male: { a: 1.0181, b: 0.01213 },
  female: { a: 0.9367, b: 0.0124 },
} as const;
const FORREST_BMI_RANGE = [17, 40] as const;

// Food changes more than how fast alcohol is absorbed. It also lowers how much of it
// reaches the blood (Jones & Jönsson 1994; Levitt & Levitt 2002), and the liver burns
// it faster after a meal (Ramchandani et al.).
const STOMACH = {
  /** Absorption rate constant, per hour. */
  empty: { absorption: 4.0, bioavailability: 0.95, elimination: 0.15 },
  moderate: { absorption: 2.0, bioavailability: 0.88, elimination: 0.17 },
  full: { absorption: 0.8, bioavailability: 0.8, elimination: 0.19 },
} as const;

// Elimination follows Michaelis–Menten kinetics: close to a fixed rate at a party's
// levels, slowing down below about Km (Wagner; Rangno 1981; Norberg 2000). Reported
// Km is 0.03–0.08 g/l. The rates in STOMACH are the usual straight-line ones, which are
// measured mostly between 0.2 and 1 ‰, so the curve is matched to them at 0.5 ‰.
const MICHAELIS_KM = 0.05;
const ELIMINATION_REFERENCE_BAC = 0.5;

// The likely range around the estimate: one standard deviation of how much people
// differ in body water (9.2%) and elimination rate (22%), as Searle (2015) uses them.
const RANGE_SPREAD = { distribution: 0.092, elimination: 0.22 } as const;

// Below this, the estimate rounds to 0.00 ‰ and counts as sober.
const SOBER_BELOW = 0.005;

// How long a drink takes to finish, in hours. A drink is spread over that time instead
// of all reaching the stomach the minute it's logged.
const SIPPING_HOURS: Record<DrinkType, number> = {
  beer: 20 / 60,
  wine: 20 / 60,
  spirit: 10 / 60,
  cocktail: 15 / 60,
  shot: 1 / 60,
  cider_or_seltzer: 20 / 60,
};

const RESTING_STOMACH_VOLUME_ML = 400;
const WATER_WINDOW_HOURS = 0.5;
const STEP_HOURS = 1 / 60;

export type StomachStatus = keyof typeof STOMACH;

export const DRINK_TYPES = [
  "beer",
  "wine",
  "spirit",
  "cocktail",
  "shot",
  "cider_or_seltzer",
] as const;

export type DrinkType = (typeof DRINK_TYPES)[number];

export const DRINK_TYPE_EMOJI: Record<DrinkType, string> = {
  beer: "🍺",
  wine: "🍷",
  spirit: "🥃",
  cocktail: "🍸",
  shot: "🥃",
  cider_or_seltzer: "🍏",
};

export const DRINK_TYPE_LABEL: Record<DrinkType, string> = {
  beer: "Øl",
  wine: "Vin",
  spirit: "Brennevin",
  cocktail: "Drink",
  shot: "Shot",
  cider_or_seltzer: "Cider / seltzer",
};

export interface Drink {
  id: string;
  time: Date;
  type: DrinkType;
  volumeMl: number;
  alcoholPercent: number;
  /** Copied from the named preset it was logged from, e.g. "Whiskey". */
  name?: string;
}

export interface WaterEntry {
  id: string;
  time: Date;
  volumeMl: number;
}

export interface BacSample {
  time: Date;
  /** Per mille (‰), unrounded. */
  bac: number;
}

export interface BacRangeSample {
  time: Date;
  /** Per mille (‰), unrounded. */
  low: number;
  high: number;
}

export interface UserProfile {
  name: string;
  gender: "male" | "female";
  weightInKg: number;
  /** Optional: profiles from before it was asked for don't have it. */
  heightInCm?: number;
}

function alcoholGrams(volumeMl: number, alcoholPercent: number): number {
  return volumeMl * (alcoholPercent / 100) * ETHANOL_DENSITY;
}

function concentrationModifier(alcoholPercent: number): number {
  const deviation = alcoholPercent - 22;
  return 0.75 + 0.25 * Math.exp(-(deviation * deviation) / 450);
}

function waterDilutionFactor(drink: Drink, waterEntries: WaterEntry[]): number {
  const drinkMs = drink.time.getTime();
  const windowMs = WATER_WINDOW_HOURS * 3_600_000;

  let nearbyWaterMl = 0;
  for (const water of waterEntries) {
    const waterMs = water.time.getTime();
    if (Math.abs(waterMs - drinkMs) <= windowMs) {
      nearbyWaterMl += water.volumeMl;
    }
  }

  if (nearbyWaterMl === 0) {
    return 1;
  }

  const dilution = RESTING_STOMACH_VOLUME_ML / (RESTING_STOMACH_VOLUME_ML + nearbyWaterMl);
  return Math.max(0.85, dilution);
}

function distributionRatio({ gender, weightInKg, heightInCm }: UserProfile): number {
  if (heightInCm === undefined) {
    return DISTRIBUTION_RATIO[gender];
  }
  const [minBmi, maxBmi] = FORREST_BMI_RANGE;
  const bmi = Math.min(Math.max(weightInKg / (heightInCm / 100) ** 2, minBmi), maxBmi);
  const { a, b } = FORREST[gender];
  return a - b * bmi;
}

function effectiveKa(
  drink: Drink,
  stomachStatus: StomachStatus,
  waterEntries: WaterEntry[],
): number {
  const baseKa = STOMACH[stomachStatus].absorption;
  return (
    baseKa * concentrationModifier(drink.alcoholPercent) * waterDilutionFactor(drink, waterEntries)
  );
}

interface Model {
  /** Per drink, the ‰ it adds once all of it has reached the blood. */
  doses: number[];
  kA: number[];
  sipHours: number[];
  /** Michaelis–Menten Vmax, in ‰ per hour. */
  vmax: number;
}

/** How the estimate is pushed for the edges of the likely range. */
type Variation = "estimate" | "low" | "high";

function buildModel(
  sorted: Drink[],
  userProfile: UserProfile,
  stomachStatus: StomachStatus,
  waterEntries: WaterEntry[],
  variation: Variation = "estimate",
): Model {
  // The low edge has more body water and a faster liver, the high edge the opposite.
  const sign = variation === "low" ? 1 : variation === "high" ? -1 : 0;
  const ratio = distributionRatio(userProfile) * (1 + sign * RANGE_SPREAD.distribution);
  const elimination = STOMACH[stomachStatus].elimination * (1 + sign * RANGE_SPREAD.elimination);

  const Vd = userProfile.weightInKg * ratio;
  const { bioavailability } = STOMACH[stomachStatus];
  return {
    doses: sorted.map(
      (drink) => (alcoholGrams(drink.volumeMl, drink.alcoholPercent) * bioavailability) / Vd,
    ),
    kA: sorted.map((drink) => effectiveKa(drink, stomachStatus, waterEntries)),
    sipHours: sorted.map((drink) => SIPPING_HOURS[drink.type]),
    vmax: (elimination * (MICHAELIS_KM + ELIMINATION_REFERENCE_BAC)) / ELIMINATION_REFERENCE_BAC,
  };
}

// Of one drink, the share in the stomach `hours` after it was logged. It's sipped at an
// even pace for `sipHours`, and leaves the stomach for the blood at `kA` per hour.
function stomachShare(hours: number, sipHours: number, kA: number): number {
  if (hours <= sipHours) {
    return (1 - Math.exp(-kA * hours)) / (kA * sipHours);
  }
  return ((1 - Math.exp(-kA * sipHours)) / (kA * sipHours)) * Math.exp(-kA * (hours - sipHours));
}

// At `tMs`, from the sorted drinks starting at index `from`: how fast alcohol enters the
// blood, in ‰ per hour, and how much is still to come, in ‰, from what's left in the
// glass and the stomach.
function intake(sorted: Drink[], model: Model, from: number, tMs: number) {
  let rate = 0;
  let pending = 0;

  for (let i = from; i < sorted.length; i++) {
    const drinkMs = sorted[i].time.getTime();
    if (drinkMs > tMs) {
      break;
    }

    const hoursSince = (tMs - drinkMs) / 3_600_000;
    const sipHours = model.sipHours[i];
    const kA = model.kA[i];
    const inStomach = stomachShare(hoursSince, sipHours, kA);
    const inGlass = 1 - Math.min(hoursSince, sipHours) / sipHours;
    rate += model.doses[i] * kA * inStomach;
    pending += model.doses[i] * (inGlass + inStomach);
  }

  return { rate, pending };
}

// One step forward from `bac`. Sober, with the estimate at exactly zero, once it's
// below SOBER_BELOW with no more than that still to come.
function stepBAC(bac: number, sorted: Drink[], model: Model, from: number, tMs: number) {
  const { rate, pending } = intake(sorted, model, from, tMs);
  const elimination = (model.vmax * bac) / (MICHAELIS_KM + bac);
  const next = Math.max(0, bac + (rate - elimination) * STEP_HOURS);
  const sober = next < SOBER_BELOW && pending < SOBER_BELOW;
  return { bac: sober ? 0 : next, sober };
}

export function estimateBAC(
  drinks: Drink[],
  userProfile: UserProfile,
  timestamp: Date,
  stomachStatus: StomachStatus = "moderate",
  waterEntries: WaterEntry[] = [],
): number {
  const relevant = drinks
    .filter((drink) => drink.time <= timestamp)
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  if (relevant.length === 0) {
    return 0;
  }

  const model = buildModel(relevant, userProfile, stomachStatus, waterEntries);
  const startMs = relevant[0].time.getTime();
  const endMs = timestamp.getTime();
  const stepMs = STEP_HOURS * 3_600_000;

  let bac = 0;

  for (let tMs = startMs; tMs <= endMs; tMs += stepMs) {
    bac = stepBAC(bac, relevant, model, 0, tMs).bac;
  }

  return Math.max(0, Math.round(bac * 100) / 100);
}

/**
 * Estimates the latest drinking session minute by minute: from its first drink until
 * the estimate is back at zero, which is the last sample. A session ends when the
 * estimate reaches zero, so drinks from earlier sessions are left out.
 */
export function estimateSessionCurve(
  drinks: Drink[],
  userProfile: UserProfile,
  stomachStatus: StomachStatus = "moderate",
  waterEntries: WaterEntry[] = [],
): BacSample[] {
  const sorted = drinks.toSorted((a, b) => a.time.getTime() - b.time.getTime());
  if (sorted.length === 0) {
    return [];
  }

  const model = buildModel(sorted, userProfile, stomachStatus, waterEntries);
  const stepMs = STEP_HOURS * 3_600_000;

  let sessionStart = 0;
  let samples: BacSample[] = [];
  let bac = 0;
  let tMs = sorted[0].time.getTime();

  for (;;) {
    const step = stepBAC(bac, sorted, model, sessionStart, tMs);
    bac = step.bac;
    samples.push({ time: new Date(tMs), bac });

    if (!step.sober) {
      tMs += stepMs;
      continue;
    }

    const next = sorted.findIndex((drink) => drink.time.getTime() > tMs);
    if (next === -1) {
      return samples;
    }

    // Back at zero before the next drink, so that drink starts a new session.
    sessionStart = next;
    samples = [];
    bac = 0;
    tMs = sorted[next].time.getTime();
  }
}

/**
 * The likely range around a session's estimate, minute by minute from `since`, the
 * time of its first sample, until the high edge is back at zero. Samples line up with
 * the session's curve, though the range usually runs on after it.
 */
export function estimateSessionRange(
  drinks: Drink[],
  userProfile: UserProfile,
  since: Date,
  stomachStatus: StomachStatus = "moderate",
  waterEntries: WaterEntry[] = [],
): BacRangeSample[] {
  const sorted = drinks.toSorted((a, b) => a.time.getTime() - b.time.getTime());
  const sinceMs = since.getTime();
  const lastDrinkMs = sorted.at(-1)?.time.getTime();
  if (lastDrinkMs === undefined || lastDrinkMs < sinceMs) {
    return [];
  }

  const low = buildModel(sorted, userProfile, stomachStatus, waterEntries, "low");
  const high = buildModel(sorted, userProfile, stomachStatus, waterEntries, "high");
  const stepMs = STEP_HOURS * 3_600_000;
  // The latest minute at or before `ms` on the curve's grid, which starts at `since`.
  const gridAtOrBefore = (ms: number) => sinceMs - Math.ceil((sinceMs - ms) / stepMs) * stepMs;

  const samples: BacRangeSample[] = [];
  let lowBac = 0;
  let highBac = 0;

  // The edges can still be above zero when the estimate's session starts, so they run
  // from the first drink and only reset once they're sober themselves.
  for (let tMs = gridAtOrBefore(sorted[0].time.getTime()); ;) {
    const lowStep = stepBAC(lowBac, sorted, low, 0, tMs);
    const highStep = stepBAC(highBac, sorted, high, 0, tMs);
    lowBac = lowStep.bac;
    highBac = highStep.bac;

    let nextMs = tMs + stepMs;
    if (tMs >= sinceMs) {
      samples.push({ time: new Date(tMs), low: lowBac, high: highBac });
      if (highStep.sober && tMs >= lastDrinkMs) {
        return samples;
      }
    } else if (lowStep.sober && highStep.sober) {
      // Nothing to carry over yet, so skip ahead to the minute before the next drink.
      const next = sorted.find((drink) => drink.time.getTime() > tMs)!;
      nextMs = Math.max(nextMs, gridAtOrBefore(next.time.getTime()));
    }
    tMs = nextMs;
  }
}
