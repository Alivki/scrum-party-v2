import { areaY, defineChart, dot, lineY, ruleX } from "@tanstack/charts";
import { crosshair } from "@tanstack/charts/crosshair";
import { d3Curve } from "@tanstack/charts/d3/shape";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { curveBasis } from "d3-shape";
import { useMemo } from "react";
import { EmptyChart } from "~/components/charts/empty-chart";
import type { Burndown } from "~/lib/sprint";
import { formatDayTime, formatTime, osloMidnight } from "~/lib/time";

// Built the same way as ulykke-promille's BacChart: x in hours (here since the
// event started), one smooth line coloured by state — green while ahead of the
// ideal line, red while behind — a shaded band between it and the ideal, a
// rule for now and a dot on the latest value.

const AHEAD = "var(--bac-sober)";
const BEHIND = "var(--bac-high)";
const MUTED = "var(--muted-foreground)";
const BORDER = "var(--border)";
const INK = "var(--foreground)";

// A B-spline: rounds off the steps instead of keeping flat runs and sharp drops.
const smooth = d3Curve(curveBasis);

type Point = { t: number; hour: number; ideal: number; remaining: number };
type RunPoint = Point & { run: number; ahead: boolean };

// Split into runs that stay ahead or behind, so each run gets its colour.
// Where it crosses the ideal line between two samples, a point is added at the
// crossing, so the colour changes exactly where the line goes under or over.
function stateRuns(points: Point[]) {
  const out: RunPoint[] = [];
  for (const p of points) {
    const ahead = p.remaining <= p.ideal;
    const prev = out.at(-1);
    let run = prev?.run ?? 0;
    if (prev && prev.ahead !== ahead) {
      const before = prev.remaining - prev.ideal;
      const after = p.remaining - p.ideal;
      const f = before / (before - after);
      const crossing: Point = {
        t: prev.t + (p.t - prev.t) * f,
        hour: prev.hour + (p.hour - prev.hour) * f,
        ideal: prev.ideal + (p.ideal - prev.ideal) * f,
        remaining: prev.remaining + (p.remaining - prev.remaining) * f,
      };
      out.push({ ...crossing, run, ahead: prev.ahead });
      run += 1;
      out.push({ ...crossing, run, ahead });
    }
    out.push({ ...p, run, ahead });
  }
  return out;
}

function tickStep(spanHours: number) {
  for (const step of [1, 2, 3, 6, 12, 24, 48]) {
    if (spanHours / step <= 8) return step;
  }
  return 72;
}

export function BurndownChart({
  burndown,
  height = 300,
  label = "Burndown",
}: {
  burndown: Burndown;
  height?: number;
  label?: string;
}) {
  const definition = useMemo(() => {
    const { startsAt, endsAt, now } = burndown;
    const H = 3_600_000;
    const toHour = (t: number) => (t - startsAt) / H;
    const spanHours = toHour(endsAt);
    const fmt = spanHours > 20 ? formatDayTime : formatTime;

    const ideal = burndown.samples.map((s) => ({ t: s.t, hour: toHour(s.t), ideal: s.ideal }));
    const past: Point[] = burndown.samples
      .filter((s) => s.remaining !== null)
      .map((s) => ({ t: s.t, hour: toHour(s.t), ideal: s.ideal, remaining: s.remaining! }));
    const runs = stateRuns(past);
    const last = past.at(-1);
    const yMax = Math.max(4, burndown.scope) * 1.1;
    const inWindow = now >= startsAt && now <= endsAt;

    // Ticks on whole Oslo hours, whatever minute the event starts on.
    const step = tickStep(spanHours) * H;
    const midnight = osloMidnight(startsAt);
    const ticks: number[] = [];
    for (let t = midnight + Math.ceil((startsAt - midnight) / step) * step; t <= endsAt; t += step) {
      ticks.push(toHour(t));
    }

    return defineChart({
      marks: [
        ...(inWindow ? [ruleX([toHour(now)], { stroke: INK, strokeOpacity: 1, strokeWidth: 1.5 })] : []),
        // How far off the ideal it is, like the likely range on the promille chart.
        decorative(
          areaY(past, {
            id: "gap",
            x: "hour",
            y1: "remaining",
            y2: "ideal",
            curve: smooth,
            fill: MUTED,
            fillOpacity: 0.16,
          }),
        ),
        decorative(
          lineY(ideal, {
            id: "ideal",
            x: "hour",
            y: "ideal",
            stroke: MUTED,
            strokeWidth: 2,
            strokeDasharray: "6 5",
          }),
        ),
        lineY(runs, {
          id: "remaining",
          x: "hour",
          y: "remaining",
          z: "run",
          curve: smooth,
          stroke: (p) => (p.ahead ? AHEAD : BEHIND),
          strokeWidth: 3.5,
        }),
        ...(last && inWindow
          ? [
              dot([last], {
                id: "now",
                x: "hour",
                y: "remaining",
                r: 6,
                fill: INK,
                stroke: "var(--background)",
                strokeWidth: 3,
              }),
            ]
          : []),
        crosshair({ y: false }),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([0, spanHours]),
          axis: {
            line: false,
            ticks: { size: 0, values: ticks, format: (hour: number) => fmt(startsAt + hour * H) },
          },
        },
        y: {
          scale: scaleLinear().domain([0, yMax]),
          grid: true,
          axis: { line: false, ticks: { size: 0 } },
        },
      },
      theme: { foreground: MUTED, muted: MUTED, grid: BORDER },
      focus: "nearest-x",
      tooltip: {
        use: tooltip,
        formatGroup: (group) => {
          const p = group[0]?.datum as RunPoint | undefined;
          if (!p) return "";
          const diff = Math.round((p.ideal - p.remaining) * 10) / 10;
          const state = diff >= 0 ? `${diff} foran` : `${-diff} bak`;
          return `${Math.round(p.remaining * 10) / 10} poeng igjen (ideelt ${Math.round(p.ideal * 10) / 10}, ${state}) kl. ${fmt(p.t)}`;
        },
      },
      clip: true,
    });
  }, [burndown]);

  if (burndown.scope === 0) {
    return (
      <EmptyChart height={height} title="Ingen issues ennå">
        Burndown tegnes når det er lagt inn issues. Den går fra {formatDayTime(burndown.startsAt)} til{" "}
        {formatDayTime(burndown.endsAt)}.
      </EmptyChart>
    );
  }

  return (
    <div className="chart-frame">
      <BurndownSummary burndown={burndown} />
      <Chart
        definition={definition}
        ariaLabel={`${label}: ${burndown.remaining} av ${burndown.scope} poeng igjen`}
        height={height}
        initialWidth={960}
      />
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Legend color={AHEAD} label="Foran skjema" />
        <Legend color={BEHIND} label="Bak skjema" />
        <Legend color={MUTED} label="Ideell linje" dashed />
      </div>
    </div>
  );
}

/** The totals the chart is about, readable without reading the chart. */
function BurndownSummary({ burndown }: { burndown: Burndown }) {
  const { scope, remaining, issues, issuesClosed, ahead } = burndown;
  const closed = scope - remaining;
  const pct = scope > 0 ? Math.min(100, (closed / scope) * 100) : 0;
  const rounded = Math.round(ahead);
  return (
    <div className="mb-4 text-foreground">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="label-mono">Lukket</p>
          <p className="num mt-1 text-3xl leading-none font-semibold">
            {closed}
            <span className="text-lg font-normal text-muted-foreground"> / {scope} SP</span>
          </p>
        </div>
        <div>
          <p className="label-mono">Igjen</p>
          <p className="num mt-1 text-xl leading-none font-semibold">{remaining} SP</p>
        </div>
        <div>
          <p className="label-mono">Issues</p>
          <p className="num mt-1 text-xl leading-none font-semibold">
            {issuesClosed}
            <span className="text-base font-normal text-muted-foreground"> / {issues} lukket</span>
          </p>
        </div>
        <div>
          <p className="label-mono">Tempo</p>
          <p
            className="num mt-1 text-xl leading-none font-semibold"
            style={{ color: rounded > 0 ? "var(--bac-sober-text)" : rounded < 0 ? "var(--bac-high-text)" : undefined }}
          >
            {rounded > 0 ? `+${rounded}` : rounded === 0 ? "±0" : rounded}
          </p>
        </div>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-[1px] bg-secondary"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Andel poeng lukket"
      >
        <div className="h-full bg-signal transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {dashed ? (
        <span className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : (
        <span className="inline-block size-2.5 rounded-full" style={{ background: color }} />
      )}
      {label}
    </span>
  );
}
