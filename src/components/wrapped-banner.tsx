import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";

// The way into an event's Wrapped deck, once the event is over. It borrows the
// deck's look (dark, a blurred heat-map glow, film grain) so it reads as a door
// into something else rather than another panel of the app.

const glow: CSSProperties = {
  background:
    "radial-gradient(42% 150% at 104% 108%, #f1c477 0%, #e2f3f5 14%, #8d86f4 32%, #f06a55 52%, #5a6b24 70%, transparent 86%)",
  filter: "blur(14px)",
};

const grain: CSSProperties = {
  backgroundImage:
    "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
  mixBlendMode: "overlay",
  opacity: 0.45,
};

export function WrappedBanner({ href, className }: { href: string; className?: string }) {
  return (
    <a
      href={href}
      className={cn(
        "group relative isolate block overflow-hidden rounded-md border border-white/10 bg-[#1b1b1b] px-5 py-5 text-white outline-none transition-transform duration-150 ease-out hover:-translate-y-px focus-visible:ring-[3px] focus-visible:ring-ring/50 md:px-7 md:py-6",
        className,
      )}
    >
      <span aria-hidden className="absolute -inset-4 -z-10 transition-transform duration-500 ease-out group-hover:scale-105" style={glow} />
      <span aria-hidden className="absolute inset-0 -z-10" style={grain} />
      <span className="flex items-center justify-between gap-4">
        <span className="min-w-0 [text-shadow:0_1px_12px_rgb(0_0_0/45%)]">
          <span className="label-mono block text-white/70">Kvelden er over</span>
          <span className="mt-1 block text-2xl font-semibold tracking-tight md:text-3xl">Se Wrapped</span>
          <span className="mt-1 block max-w-[30ch] text-sm text-white/80">
            Tallene, prisene og lagkampen fra kvelden. Funker på mobil og PC.
          </span>
        </span>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#1b1b1b] transition-transform duration-150 ease-out group-hover:translate-x-0.5">
          <ArrowRight className="size-5" />
        </span>
      </span>
    </a>
  );
}
