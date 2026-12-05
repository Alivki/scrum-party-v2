import { useEffect, useRef } from "react";

type Row = {
  /** Vertical position of the row at its center, as a fraction of canvas height. */
  y: number;
  /** How much the row's path bows: positive bows up in the middle, negative down. */
  bend: number;
  /** Horizontal speed in pixels per second. */
  speed: number;
  /** Starting offsets of the dots on this row, as fractions of the path. */
  dots: number[];
  /** Per-dot brightness multiplier, 0..1. */
  brightness: number[];
  /** Per-dot blink rate in Hz, and phase offset. */
  blinkHz: number[];
  blinkPhase: number[];
  /** Per-dot color index into COLORS, and how fast it drifts to the next color. */
  colorIndex: number[];
  colorDrift: number[];
};

const COLORS = [
  "#ff2d55",
  "#ff9500",
  "#ffd60a",
  "#32d74b",
  "#64d2ff",
  "#bf5af2",
  "#0a84ff",
  "#ff375f",
];

/** Hex color with an alpha multiplier applied. */
function withAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Blend two hex colors, `t` between 0 and 1. */
function mixHex(a: string, b: string, t: number): string {
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, "0")}`;
}

/**
 * Rows of lights, one per "latitude" of an imaginary disco ball flattened onto
 * the wall. The top row's path curves downward at the edges, the bottom row's
 * curves upward, and the rows in between interpolate between those two curves.
 * Every row crosses the full screen width (plus a little overshoot, so dots
 * are fully off-screen before they wrap), all at the same speed and direction.
 */
function makeRows(rows: number, dotsPerRow: number): Row[] {
  const list: Row[] = [];
  for (let i = 0; i < rows; i++) {
    // Latitude from just above the south pole to just below the north one.
    const lat = (i / (rows - 1)) * Math.PI - Math.PI / 2;
    // -1 at the top row, +1 at the bottom row: which way the path bows.
    const bend = (i / (rows - 1)) * 2 - 1;
    const dots: number[] = [];
    const brightness: number[] = [];
    const blinkHz: number[] = [];
    const blinkPhase: number[] = [];
    const colorIndex: number[] = [];
    const colorDrift: number[] = [];
    for (let d = 0; d < dotsPerRow; d++) {
      // Jitter each dot's offset so the rows don't line up into a grid.
      dots.push((d + Math.random() * 0.7) / dotsPerRow);
      brightness.push(0.35 + Math.random() * 0.65);
      blinkHz.push(0.2 + Math.random() * 1.3);
      blinkPhase.push(Math.random() * Math.PI * 2);
      colorIndex.push(Math.floor(Math.random() * COLORS.length));
      colorDrift.push(0.15 + Math.random() * 0.6);
    }
    list.push({
      y: 0.5 + Math.sin(lat) * 0.42,
      bend,
      speed: 60,
      dots,
      brightness,
      blinkHz,
      blinkPhase,
      colorIndex,
      colorDrift,
    });
  }
  return list;
}

/**
 * Horizontal lines of colored lights sweeping across the screen along paths
 * shaped like the flattened latitudes of a ball: the top row curves downward
 * at its edges, the bottom row curves upward, and the rows between interpolate
 * between them. Rendered on a canvas with additive blending, behind the
 * projector view's content.
 */
export function DiscoLights({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rows = makeRows(11, 14);
    let raf = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      if (!canvas || !ctx) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    let last = performance.now();
    function frame(t: number) {
      if (!ctx) return;
      const dt = Math.min((t - last) / 1000, 0.1);
      last = t;

      // Clear each frame; the dots themselves carry the look, no trails.
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, width, height);

      ctx.globalCompositeOperation = "lighter";
      // Overshoot beyond the edges so dots are fully off-screen before wrapping.
      const overshoot = 0.1;
      for (const row of rows) {
        for (let d = 0; d < row.dots.length; d++) {
          const start = row.dots[d];
          const bright = row.brightness[d];
          // All rows drift the same direction; wrap past the screen edges.
          const cycle = ((t / 1000) * row.speed / (width * (1 + overshoot * 2)) + start) % 1;
          const u = cycle * (1 + overshoot * 2) - overshoot; // -overshoot..1+overshoot
          const x = u * width;
          // Bow the path: top rows dip down at the edges, bottom rows rise.
          // Centered on the screen so the curve is symmetric.
          const c = (u - 0.5) * 2;
          const y = row.y * height + c * c * row.bend * height * 0.18;
          const size = 3.5;
          // Blink: brightness dips toward zero at the dot's own rate.
          const blink = 0.55 + 0.45 * Math.sin((t / 1000) * row.blinkHz[d] * Math.PI * 2 + row.blinkPhase[d]);
          const alpha = bright * blink;
          // Color drifts slowly through the palette, wrapping around.
          const drift = (t / 1000) * row.colorDrift[d] + row.colorIndex[d];
          const idx = Math.floor(drift) % COLORS.length;
          const color = mixHex(COLORS[idx], COLORS[(idx + 1) % COLORS.length], drift % 1);
          const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 4);
          glow.addColorStop(0, withAlpha(color, alpha));
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, size * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = withAlpha(color, alpha);
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(frame);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
