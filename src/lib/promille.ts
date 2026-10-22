import {
  DRINK_TYPES,
  estimateBAC,
  estimateSessionCurve,
  estimateSessionRange,
  type Drink,
  type DrinkType,
  type StomachStatus,
  type UserProfile,
  type WaterEntry,
} from "~/lib/bac";

/** What the promille estimate needs from an issue. */
export interface PromilleIssue {
  id: string;
  drinkType: string;
  drinkName: string;
  drinkSizeMl: number;
  alcoholPercent: number;
  completedAt: number | null;
}

export interface PromilleProfile {
  name: string;
  gender: string | null;
  weightKg: number | null;
  heightCm: number | null;
  stomach: string;
}

export function toUserProfile(p: PromilleProfile): UserProfile | null {
  if ((p.gender !== "male" && p.gender !== "female") || !p.weightKg) return null;
  return {
    name: p.name,
    gender: p.gender,
    weightInKg: p.weightKg,
    heightInCm: p.heightCm ?? undefined,
  };
}

export function toStomach(s: string): StomachStatus {
  return s === "empty" || s === "full" ? s : "moderate";
}

function toDrinkType(t: string): DrinkType {
  return (DRINK_TYPES as readonly string[]).includes(t) ? (t as DrinkType) : "beer";
}

// A drink counts from the moment its issue is closed. Closed 0 % issues
// (water) dilute the drinks around them, as in ulykke-promille.
export function drinksFromIssues(issues: PromilleIssue[]) {
  const drinks: Drink[] = [];
  const water: WaterEntry[] = [];
  for (const i of issues) {
    if (i.completedAt === null) continue;
    const time = new Date(i.completedAt);
    if (i.alcoholPercent <= 0) {
      water.push({ id: i.id, time, volumeMl: i.drinkSizeMl });
    } else {
      drinks.push({
        id: i.id,
        time,
        type: toDrinkType(i.drinkType),
        volumeMl: i.drinkSizeMl,
        alcoholPercent: i.alcoholPercent,
        name: i.drinkName,
      });
    }
  }
  return { drinks, water };
}

// Alcohol from more than a day ago is long gone, and leaving it out keeps the
// minute-by-minute model cheap on multi-day events.
const LOOKBACK_MS = 24 * 3_600_000;

export function currentPromille(
  profile: PromilleProfile,
  issues: PromilleIssue[],
  now: number,
): number | null {
  const user = toUserProfile(profile);
  if (!user) return null;
  const { drinks, water } = drinksFromIssues(issues);
  const recent = drinks.filter((d) => d.time.getTime() >= now - LOOKBACK_MS);
  return estimateBAC(recent, user, new Date(now), toStomach(profile.stomach), water);
}

export interface PromilleSeries {
  curve: { t: number; bac: number }[];
  range: { t: number; low: number; high: number }[];
  drinks: { t: number; name: string }[];
  current: { t: number; bac: number };
  hasProfile: boolean;
}

export function promilleSeries(
  profile: PromilleProfile,
  issues: PromilleIssue[],
  now: number,
): PromilleSeries {
  const user = toUserProfile(profile);
  const { drinks, water } = drinksFromIssues(issues);
  const stomach = toStomach(profile.stomach);
  if (!user || drinks.length === 0) {
    return { curve: [], range: [], drinks: [], current: { t: now, bac: 0 }, hasProfile: !!user };
  }
  const curve = estimateSessionCurve(drinks, user, stomach, water);
  const range = curve[0] ? estimateSessionRange(drinks, user, curve[0].time, stomach, water) : [];
  const since = curve[0]?.time.getTime() ?? now;
  return {
    curve: curve.map((s) => ({ t: s.time.getTime(), bac: s.bac })),
    range: range.map((s) => ({ t: s.time.getTime(), low: s.low, high: s.high })),
    drinks: drinks
      .filter((d) => d.time.getTime() >= since)
      .map((d) => ({ t: d.time.getTime(), name: d.name ?? "" })),
    current: {
      t: now,
      bac: estimateBAC(drinks, user, new Date(now), stomach, water),
    },
    hasProfile: true,
  };
}
