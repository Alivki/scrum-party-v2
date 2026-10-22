import { describe, expect, it } from "bun:test";

import {
  estimateBAC,
  estimateSessionCurve,
  estimateSessionRange,
  type Drink,
  type UserProfile,
  type WaterEntry,
} from "./bac";

const profile: UserProfile = {
  name: "Alex",
  gender: "male",
  weightInKg: 80,
};

function makeDrink(overrides: Partial<Drink> = {}): Drink {
  return {
    id: "drink-1",
    time: new Date("2026-04-11T20:00:00.000Z"),
    type: "beer",
    volumeMl: 500,
    alcoholPercent: 5,
    ...overrides,
  };
}

describe("estimateBAC", () => {
  it("returns zero when there are no drinks", () => {
    expect(estimateBAC([], profile, new Date("2026-04-11T21:00:00.000Z"))).toBe(0);
  });

  it("uses height when the profile has it", () => {
    const drinks = [makeDrink()];
    const at = new Date("2026-04-11T21:00:00.000Z");
    // The same weight on a taller body is leaner, with more water to spread into.
    const short = estimateBAC(drinks, { ...profile, heightInCm: 165 }, at);
    const tall = estimateBAC(drinks, { ...profile, heightInCm: 195 }, at);

    expect(tall).toBeLessThan(short);
  });

  it("increases after drinks and declines over time", () => {
    const drinks = [makeDrink()];

    const shortlyAfter = estimateBAC(drinks, profile, new Date("2026-04-11T20:30:00.000Z"));
    const muchLater = estimateBAC(drinks, profile, new Date("2026-04-12T01:30:00.000Z"));

    expect(shortlyAfter).toBeGreaterThan(0);
    expect(muchLater).toBeLessThan(shortlyAfter);
  });

  it("accounts for nearby water intake", () => {
    const drinks = [makeDrink()];
    const water: WaterEntry[] = [
      {
        id: "water-1",
        time: new Date("2026-04-11T20:05:00.000Z"),
        volumeMl: 500,
      },
    ];

    const withoutWater = estimateBAC(
      drinks,
      profile,
      new Date("2026-04-11T20:45:00.000Z"),
      "moderate",
      [],
    );
    const withWater = estimateBAC(
      drinks,
      profile,
      new Date("2026-04-11T20:45:00.000Z"),
      "moderate",
      water,
    );

    expect(withWater).toBeLessThanOrEqual(withoutWater);
  });
});

describe("estimateSessionCurve", () => {
  it("is empty when there are no drinks", () => {
    expect(estimateSessionCurve([], profile)).toEqual([]);
  });

  it("runs from the first drink until the estimate is back at zero", () => {
    const drinks = [
      makeDrink(),
      makeDrink({ id: "drink-2", time: new Date("2026-04-11T21:00:00.000Z") }),
    ];
    const curve = estimateSessionCurve(drinks, profile);

    expect(curve[0]!.time).toEqual(drinks[0]!.time);
    expect(curve.at(-1)!.bac).toBe(0);
    // The first sample is the moment of the first sip, before any of it is absorbed.
    expect(curve[0]!.bac).toBe(0);
    expect(curve.slice(1, -1).every((sample) => sample.bac > 0)).toBe(true);
    expect(curve.at(-1)!.time.getTime()).toBeGreaterThan(drinks[1]!.time.getTime());
  });

  it("agrees with estimateBAC", () => {
    const drinks = [makeDrink()];
    const curve = estimateSessionCurve(drinks, profile);
    const at = new Date("2026-04-11T21:15:00.000Z");
    const sample = curve.find((s) => s.time.getTime() === at.getTime())!;

    expect(sample.bac).toBeCloseTo(estimateBAC(drinks, profile, at), 2);
  });

  it("peaks higher and sooner on an empty stomach", () => {
    const drinks = [makeDrink()];
    const peak = (curve: { bac: number }[]) => Math.max(...curve.map((sample) => sample.bac));
    const empty = estimateSessionCurve(drinks, profile, "empty");
    const full = estimateSessionCurve(drinks, profile, "full");

    expect(peak(empty)).toBeGreaterThan(peak(full));
  });

  it("leaves out drinks from an earlier session", () => {
    const tonight = makeDrink({ id: "drink-2", time: new Date("2026-04-12T20:00:00.000Z") });
    const curve = estimateSessionCurve([makeDrink(), tonight], profile);

    expect(curve[0]!.time).toEqual(tonight.time);
  });
});

describe("elimination", () => {
  it("slows down as the estimate gets low", () => {
    const curve = estimateSessionCurve([makeDrink({ volumeMl: 1500 })], profile, "empty");
    const peakIndex = curve.reduce((best, s, i) => (s.bac > curve[best]!.bac ? i : best), 0);
    // How much the estimate drops over the ten minutes after it's first at or below `from`.
    const drop = (from: number) => {
      const start = curve.findIndex((s, i) => i > peakIndex && s.bac <= from);
      return curve[start]!.bac - curve[start + 10]!.bac;
    };

    expect(drop(0.06)).toBeLessThan(drop(0.5) * 0.75);
  });
});

describe("estimateSessionRange", () => {
  it("surrounds the estimate and runs on until the high edge is sober", () => {
    const drinks = [
      makeDrink(),
      makeDrink({ id: "drink-2", time: new Date("2026-04-11T21:00:00.000Z") }),
    ];
    const curve = estimateSessionCurve(drinks, profile);
    const range = estimateSessionRange(drinks, profile, curve[0]!.time);

    curve.forEach((sample, i) => {
      expect(range[i]!.time).toEqual(sample.time);
      expect(range[i]!.low).toBeLessThanOrEqual(sample.bac);
      expect(range[i]!.high).toBeGreaterThanOrEqual(sample.bac);
    });
    expect(range.length).toBeGreaterThan(curve.length);
    expect(range.at(-1)!.high).toBe(0);
  });

  it("isn't changed by drinks from an earlier, finished session", () => {
    const tonight = makeDrink({ id: "drink-2", time: new Date("2026-04-12T20:00:00.000Z") });
    const range = estimateSessionRange([makeDrink(), tonight], profile, tonight.time);
    const alone = estimateSessionRange([tonight], profile, tonight.time);

    // Last night's drink is long gone by tonight, apart from rounding.
    expect(range).toHaveLength(alone.length);
    range.forEach((sample, i) => {
      expect(sample.time).toEqual(alone[i]!.time);
      expect(sample.high).toBeCloseTo(alone[i]!.high, 6);
      expect(sample.low).toBeCloseTo(alone[i]!.low, 6);
    });
  });

  it("carries the high edge over when a new session starts right after the last", () => {
    const first = makeDrink({ volumeMl: 1500 });
    const curve = estimateSessionCurve([first], profile);
    // Logged the minute the estimate is back at zero, so it starts a new session.
    const next = makeDrink({
      id: "drink-2",
      time: new Date(curve.at(-1)!.time.getTime() + 60_000),
    });
    const range = estimateSessionRange([first, next], profile, next.time);

    expect(estimateSessionCurve([first, next], profile)[0]!.time).toEqual(next.time);
    expect(range[0]!.high).toBeGreaterThan(0.1);
  });
});
