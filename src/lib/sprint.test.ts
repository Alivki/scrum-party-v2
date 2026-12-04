import { describe, expect, it } from "bun:test";
import {
  buildBurndown,
  calcStoryPoints,
  canChangeDone,
  defaultSprint,
  effectiveSprints,
  issueDoneLockMessage,
  issueMoveLockMessage,
  issueSprintId,
  sprintIssues,
  sprintPhase,
  teamScore,
  totalAhead,
} from "./sprint";

const H = 3_600_000;
const window = { startsAt: 10 * H, endsAt: 20 * H };

describe("calcStoryPoints", () => {
  it("gives water zero points", () => {
    expect(calcStoryPoints(500, 0)).toBe(0);
  });
  it("gives a 0.5 l pils 5 points", () => {
    expect(calcStoryPoints(500, 4.7)).toBe(5);
  });
  it("caps at 15", () => {
    expect(calcStoryPoints(3000, 40)).toBe(15);
  });
});

describe("sprintPhase", () => {
  it("is before, running and after", () => {
    expect(sprintPhase(window, 9 * H)).toBe("before");
    expect(sprintPhase(window, 15 * H)).toBe("running");
    expect(sprintPhase(window, 21 * H)).toBe("after");
  });
  it("only allows closing issues while a sprint is running", () => {
    const one = effectiveSprints({ name: "Fest", ...window }, []);
    expect(canChangeDone(one, 9 * H)).toBe(false);
    expect(canChangeDone(one, 15 * H)).toBe(true);
    expect(canChangeDone(one, 21 * H)).toBe(false);
  });
});

describe("sprints", () => {
  const s1 = { id: "a", name: "Sprint 1", startsAt: 10 * H, endsAt: 14 * H };
  const s2 = { id: "b", name: "Sprint 2", startsAt: 15 * H, endsAt: 20 * H };
  const sprints = effectiveSprints({ name: "Fest", ...window }, [s2, s1]);

  it("treats an event without sprints as one", () => {
    expect(effectiveSprints({ name: "Fest", ...window }, [])).toEqual([
      { id: "event", name: "Fest", ...window },
    ]);
  });

  it("sorts sprints by start", () => {
    expect(sprints.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("locks Ferdig in the break between sprints", () => {
    expect(canChangeDone(sprints, 12 * H)).toBe(true);
    expect(canChangeDone(sprints, 14.5 * H)).toBe(false);
    expect(canChangeDone(sprints, 16 * H)).toBe(true);
  });

  it("defaults to the running sprint, then the next, then the last", () => {
    expect(defaultSprint(sprints, 12 * H).id).toBe("a");
    expect(defaultSprint(sprints, 14.5 * H).id).toBe("b");
    expect(defaultSprint(sprints, 22 * H).id).toBe("b");
  });

  it("counts issues in the sprint they're planned for", () => {
    const planned = { storyPoints: 5, sprintId: "b", completedAt: null };
    expect(sprintIssues([planned], s1, sprints, 12 * H)).toEqual([]);
    expect(sprintIssues([planned], s2, sprints, 12 * H)).toEqual([planned]);
  });

  it("places issues without a sprint by time", () => {
    const closed = { storyPoints: 5, sprintId: null, completedAt: 16 * H };
    const open = { storyPoints: 3, sprintId: null, completedAt: null };
    const gone = { storyPoints: 2, sprintId: "deleted", completedAt: null };
    expect(issueSprintId(closed, sprints, 17 * H)).toBe("b");
    expect(issueSprintId(open, sprints, 12 * H)).toBe("a");
    expect(issueSprintId(open, sprints, 14.5 * H)).toBe("b");
    expect(issueSprintId(gone, sprints, 12 * H)).toBe("a");
  });

  it("doesn't let issues planned for a later sprint move", () => {
    const later = { sprintId: "b", completedAt: null };
    const now = { sprintId: "a", completedAt: null };
    expect(issueMoveLockMessage(later, sprints, 12 * H)).not.toBe("");
    expect(issueMoveLockMessage(now, sprints, 12 * H)).toBe("");
    expect(issueMoveLockMessage(later, sprints, 16 * H)).toBe("");
  });

  it("carries open issues over from a sprint that's over", () => {
    const left = { sprintId: "a", completedAt: null };
    const closed = { sprintId: "a", completedAt: 13 * H };
    expect(issueSprintId(left, sprints, 12 * H)).toBe("a");
    // In the break it waits for the next sprint, then counts in it.
    expect(issueSprintId(left, sprints, 14.5 * H)).toBe("b");
    expect(issueSprintId(left, sprints, 16 * H)).toBe("b");
    expect(issueSprintId(closed, sprints, 16 * H)).toBe("a");
  });

  it("only lets issues in the running sprint be closed", () => {
    const now = { sprintId: "a", completedAt: null };
    const later = { sprintId: "b", completedAt: null };
    const carried = { sprintId: "a", completedAt: null };
    expect(issueDoneLockMessage(now, sprints, 12 * H)).toBe("");
    expect(issueDoneLockMessage(later, sprints, 12 * H)).toContain("Sprint 2");
    expect(issueDoneLockMessage(carried, sprints, 16 * H)).toBe("");
    expect(issueDoneLockMessage(now, sprints, 14.5 * H)).toContain("Pause");
  });

  it("adds up tempo over the sprints that have started", () => {
    const issues = [{ storyPoints: 10, sprintId: "a", completedAt: 11 * H }];
    // Sprint 1 ends with everything closed (+0 at the end, ideal is 0 too);
    // sprint 2 hasn't started.
    expect(totalAhead(issues, sprints, 14.5 * H)).toBe(0);
    // Halfway through sprint 1 it's 5 ahead.
    expect(totalAhead(issues, sprints, 12 * H)).toBe(5);
  });
});

describe("buildBurndown", () => {
  it("is flat at zero with no issues", () => {
    const b = buildBurndown([], window, 15 * H);
    expect(b.scope).toBe(0);
    expect(b.ahead).toBe(0);
    expect(b.samples[0]!.t).toBe(window.startsAt);
    expect(b.samples.at(-1)!.t).toBe(window.endsAt);
  });

  it("runs the ideal line straight from the scope to zero", () => {
    const b = buildBurndown([{ storyPoints: 10, completedAt: null }], window, 10 * H);
    expect(b.samples[0]!.remaining).toBe(10);
    expect(b.samples[0]!.ideal).toBe(10);
    expect(b.samples.find((s) => s.t === 15 * H)!.ideal).toBe(5);
    expect(b.samples.at(-1)!.ideal).toBe(0);
  });

  it("samples on a regular grid of at most ~32 points", () => {
    const b = buildBurndown(
      [{ storyPoints: 10, completedAt: 12.3 * H }],
      window,
      15 * H,
    );
    expect(b.samples.length).toBeLessThanOrEqual(34);
    const gaps = new Set(b.samples.slice(1).map((s, i) => s.t - b.samples[i]!.t));
    // The grid step, plus the shorter gaps either side of now.
    expect(gaps.size).toBeLessThanOrEqual(3);
  });

  it("has no remaining values in the future", () => {
    const b = buildBurndown([], window, 12 * H);
    const future = b.samples.filter((s) => s.t > 12 * H);
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((s) => s.remaining === null)).toBe(true);
  });

  it("is behind when nothing is closed halfway through", () => {
    const b = buildBurndown(
      [{ storyPoints: 10, completedAt: null }],
      window,
      15 * H,
    );
    expect(b.ahead).toBe(-5);
  });

  it("is ahead after closing everything early", () => {
    const b = buildBurndown(
      [{ storyPoints: 10, completedAt: 11 * H }],
      window,
      15 * H,
    );
    expect(b.remaining).toBe(0);
    expect(b.ahead).toBe(5);
  });

  it("only charges an added issue for the part of the sprint already gone", () => {
    const before = buildBurndown(
      [{ storyPoints: 10, completedAt: 12 * H }],
      window,
      15 * H,
    );
    const after = buildBurndown(
      [
        { storyPoints: 10, completedAt: 12 * H },
        { storyPoints: 4, completedAt: null },
      ],
      window,
      15 * H,
    );
    // The new issue raises remaining by 4 and ideal by 4 × 0.5 = 2.
    expect(after.ahead).toBe(before.ahead - 2);
  });

  it("counts every unfinished point against you at the end", () => {
    const b = buildBurndown(
      [
        { storyPoints: 6, completedAt: 12 * H },
        { storyPoints: 4, completedAt: null },
      ],
      window,
      25 * H,
    );
    expect(b.ahead).toBe(-4);
  });

  it("is never ahead or behind before the start", () => {
    const b = buildBurndown(
      [{ storyPoints: 10, completedAt: null }],
      window,
      5 * H,
    );
    expect(b.ahead).toBe(0);
  });
});

describe("teamScore", () => {
  it("adds the tempo bonus to closed points", () => {
    expect(teamScore(20, 3.4)).toBe(23);
    expect(teamScore(20, -5.6)).toBe(14);
  });
});
