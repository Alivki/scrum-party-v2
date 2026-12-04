import { Minus, Plus } from "lucide-react";
import * as React from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

/** How far past "fills the circle" you can zoom in. */
const MAX_ZOOM = 5;

type View = { scale: number; x: number; y: number };

/**
 * Pick the part of a photo to use as an avatar: drag to move, pinch, wheel or
 * slider to zoom. The square viewport shows a round mask, like the avatar.
 * `onDone` gets the visible square as a JPEG data URL of `outputSize` px.
 */
export function PhotoCropper({
  src,
  outputSize,
  quality,
  onCancel,
  onDone,
}: {
  src: string | null;
  outputSize: number;
  quality: number;
  onCancel: () => void;
  onDone: (dataUrl: string) => void;
}) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [img, setImg] = React.useState<HTMLImageElement | null>(null);
  const [box, setBox] = React.useState(0);
  const [view, setView] = React.useState<View>({ scale: 1, x: 0, y: 0 });
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const pinch = React.useRef<{ dist: number; scale: number } | null>(null);

  // Load the picked image.
  React.useEffect(() => {
    setImg(null);
    if (!src) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  // The viewport is square and as wide as the dialog allows.
  React.useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox(el.clientWidth));
    ro.observe(el);
    setBox(el.clientWidth);
    return () => ro.disconnect();
  }, [img]);

  const minScale = img && box ? box / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const maxScale = minScale * MAX_ZOOM;

  /** Keeps the image covering the whole square, so there are never empty edges. */
  const clamp = React.useCallback(
    (v: View): View => {
      if (!img || !box) return v;
      const scale = Math.min(maxScale, Math.max(minScale, v.scale));
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      return {
        scale,
        x: Math.min(0, Math.max(box - w, v.x)),
        y: Math.min(0, Math.max(box - h, v.y)),
      };
    },
    [img, box, minScale, maxScale],
  );

  // Start centred, just filling the circle.
  React.useEffect(() => {
    if (!img || !box) return;
    const w = img.naturalWidth * minScale;
    const h = img.naturalHeight * minScale;
    setView({ scale: minScale, x: (box - w) / 2, y: (box - h) / 2 });
  }, [img, box, minScale]);

  /** Zoom to `scale`, keeping the point (fx, fy) in the viewport where it is. */
  const zoomTo = React.useCallback(
    (scale: number, fx = box / 2, fy = box / 2) => {
      setView((v) => {
        const s = Math.min(maxScale, Math.max(minScale, scale));
        const k = s / v.scale;
        return clamp({ scale: s, x: fx - (fx - v.x) * k, y: fy - (fy - v.y) * k });
      });
    },
    [box, minScale, maxScale, clamp],
  );

  function local(e: React.PointerEvent) {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), scale: view.scale };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) {
      setView((v) => clamp({ ...v, x: v.x + p.x - prev.x, y: v.y + p.y - prev.y }));
    } else if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      // Zoom around the midpoint between the fingers, and follow it as they move.
      const mid = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
      const moved = { x: p.x - prev.x, y: p.y - prev.y };
      // Read now: the updater can run after a finger has already lifted.
      const target = (pinch.current.scale * dist) / pinch.current.dist;
      setView((v) => {
        const s = Math.min(maxScale, Math.max(minScale, target));
        const k = s / v.scale;
        return clamp({
          scale: s,
          x: mid.x - (mid.x - v.x) * k + moved.x / 2,
          y: mid.y - (mid.y - v.y) * k + moved.y / 2,
        });
      });
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  // Wheel zoom has to be a non-passive listener so it doesn't scroll the page.
  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        const s = Math.min(maxScale, Math.max(minScale, v.scale * Math.exp(-e.deltaY * 0.0015)));
        const fx = e.clientX - r.left;
        const fy = e.clientY - r.top;
        const k = s / v.scale;
        return clamp({ scale: s, x: fx - (fx - v.x) * k, y: fy - (fy - v.y) * k });
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [img, minScale, maxScale, clamp]);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key]!;
      setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomTo(view.scale * 1.15);
    } else if (e.key === "-") {
      e.preventDefault();
      zoomTo(view.scale / 1.15);
    }
  }

  function save() {
    if (!img || !box) return;
    const canvas = document.createElement("canvas");
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = box / view.scale;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -view.x / view.scale, -view.y / view.scale, size, size, 0, 0, outputSize, outputSize);
    onDone(canvas.toDataURL("image/jpeg", quality));
  }

  // The slider works on a 0–100 log scale, so each step feels like the same amount of zoom.
  const zoomPct = maxScale > minScale ? (Math.log(view.scale / minScale) / Math.log(MAX_ZOOM)) * 100 : 0;
  const fromPct = (pct: number) => minScale * Math.pow(MAX_ZOOM, pct / 100);

  return (
    <Dialog open={!!src} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="gap-5 p-4 sm:max-w-md sm:p-6" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Juster bilde</DialogTitle>
          <DialogDescription>Dra for å flytte. Knip eller bruk glideren for å zoome.</DialogDescription>
        </DialogHeader>

        <div
          ref={boxRef}
          role="application"
          aria-label="Bildeutsnitt. Piltaster flytter, pluss og minus zoomer."
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="relative mx-auto aspect-square w-full max-w-[22rem] cursor-grab touch-none overflow-hidden rounded-md bg-secondary select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        >
          {img && box > 0 && (
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
              style={{
                width: img.naturalWidth,
                height: img.naturalHeight,
                transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
              }}
            />
          )}
          {/* Dims everything outside the circle the avatar will show. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)" }}
          />
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full border border-white/40" />
          {!img && (
            <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Laster…</p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            aria-label="Zoom ut"
            onClick={() => zoomTo(view.scale / 1.25)}
          >
            <Minus />
          </Button>
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={zoomPct}
            aria-label="Zoom"
            onChange={(e) => zoomTo(fromPct(Number(e.target.value)))}
            className="h-11 w-full cursor-pointer accent-primary"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            aria-label="Zoom inn"
            onClick={() => zoomTo(view.scale * 1.25)}
          >
            <Plus />
          </Button>
        </div>

        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button type="button" variant="outline" className="h-11 flex-1 sm:flex-none" onClick={onCancel}>
            Avbryt
          </Button>
          <Button type="button" className="h-11 flex-1 sm:flex-none" disabled={!img} onClick={save}>
            Bruk bilde
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
