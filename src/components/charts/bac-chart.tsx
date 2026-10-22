import { areaY, defineChart, dot, lineY, ruleX } from "@tanstack/charts";
import { crosshair } from "@tanstack/charts/crosshair";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";
import { EmptyChart } from "~/components/charts/empty-chart";
import { type BacZoneId, bacZoneFor, bacZones, formatPromille, zoneStroke } from "~/lib/bac-zones";
import type { PromilleSeries } from "~/lib/promille";
import { formatTime, osloMidnight } from "~/lib/time";

// React port of ulykke-promille's BacChart (src/components/BacChart.tsx).

// The y-axis runs to at least this, so the curve's height stays comparable between nights.
const MIN_Y_MAX = 1.2;
const EMPTY_HOURS_BEFORE = 1;
const EMPTY_HOURS_AFTER = 5;

type RangePoint = { t: number; bac: number; low: number; high: number; hour: number };
type CurvePoint = RangePoint & { run: number; zone: BacZoneId };

function zoneRuns(samples: RangePoint[]) {
  const points: CurvePoint[] = [];
  for (const sample of samples) {
    const zone = bacZoneFor(sample.bac).id;
    const previous = points.at(-1);
    let run = previous?.run ?? 0;
    if (previous && previous.zone !== zone) {
      points.push({ ...sample, run, zone: previous.zone });
      run += 1;
    }
    points.push({ ...sample, run, zone });
  }
  return points;
}

export function BacChart({ series, height = 300 }: { series: PromilleSeries; height?: number }) {
  const definition = useMemo(() => {
    const { curve, range, drinks, current } = series;
    const midnight = osloMidnight(curve[0]?.t ?? current.t);
    const toHour = (t: number) => (t - midnight) / 3_600_000;
    const rangePoints: RangePoint[] = range.map((s, i) => ({
      ...s,
      bac: curve[i]?.bac ?? 0,
      hour: toHour(s.t),
    }));
    const points = zoneRuns(rangePoints.slice(0, curve.length));
    const peak = Math.max(0, ...range.map((s) => s.high));
    const yMax = Math.max(MIN_Y_MAX, peak * 1.1);
    const nowRange = range.find((s) => Math.abs(s.t - current.t) < 60_000);
    const now: RangePoint = {
      ...current,
      low: nowRange?.low ?? current.bac,
      high: nowRange?.high ?? current.bac,
      hour: toHour(current.t),
    };

    return defineChart({
      marks: [
        ruleX(
          drinks.map((d) => toHour(d.t)),
          { stroke: "var(--border)", strokeOpacity: 1 },
        ),
        ruleX([now.hour], { stroke: "var(--foreground)", strokeOpacity: 1, strokeWidth: 1.5 }),
        decorative(
          areaY(rangePoints, {
            id: "range",
            x: "hour",
            y1: "low",
            y2: "high",
            fill: "var(--muted-foreground)",
            fillOpacity: 0.16,
          }),
        ),
        lineY(points, {
          id: "bac",
          x: "hour",
          y: "bac",
          z: "run",
          stroke: (p) => zoneStroke(p.zone),
          strokeWidth: 3.5,
        }),
        dot([now], {
          id: "now",
          x: "hour",
          y: "bac",
          r: 6,
          fill: "var(--foreground)",
          stroke: "var(--background)",
          strokeWidth: 3,
        }),
        crosshair({ y: false }),
      ],
      scales: {
        x: {
          scale:
            points.length > 0
              ? scaleLinear
              : scaleLinear().domain([now.hour - EMPTY_HOURS_BEFORE, now.hour + EMPTY_HOURS_AFTER]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              format: (hour: number) => formatTime(midnight + hour * 3_600_000),
            },
          },
        },
        y: {
          scale: scaleLinear().domain([0, yMax]),
          // Gridlines only at the zone boundaries.
          grid: true,
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: bacZones.map((z) => z.from).filter((from) => from <= yMax),
              format: (promille: number) => `${promille}‰`,
            },
          },
        },
      },
      theme: {
        foreground: "var(--muted-foreground)",
        muted: "var(--muted-foreground)",
        grid: "var(--border)",
      },
      focus: "nearest-x",
      tooltip: {
        use: tooltip,
        formatGroup: (group) => {
          const p = group[0]?.datum as RangePoint | undefined;
          return p
            ? `${formatPromille(p.bac)} (trolig ${formatPromille(p.low)}–${formatPromille(p.high)}) kl. ${formatTime(p.t)}`
            : "";
        },
      },
      clip: true,
    });
  }, [series]);

  if (!series.hasProfile) {
    return (
      <EmptyChart height={height} title="Mangler profil">
        Promillen regnes ut fra kjønn og vekt, som ikke er fylt inn.
      </EmptyChart>
    );
  }
  if (series.curve.length === 0) {
    return (
      <EmptyChart height={height} title="Edru">
        Ingen ferdige drinker ennå. Kurven dukker opp når den første issuen flyttes til Ferdig.
      </EmptyChart>
    );
  }

  const first = series.curve[0];
  const last = series.curve.at(-1);
  return (
    <div className="chart-frame">
      <Chart
        definition={definition}
        ariaLabel={
          first && last
            ? `Estimert promille fra ${formatTime(first.t)} til edru kl. ${formatTime(last.t)}, farget etter sone`
            : "Estimert promille: ingenting å vise ennå"
        }
        height={height}
        initialWidth={960}
      />
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {bacZones.map((z) => (
          <span key={z.id} className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full" style={{ background: zoneStroke(z.id) }} />
            {z.label} {z.from > 0 ? `≥ ${z.from}‰` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
