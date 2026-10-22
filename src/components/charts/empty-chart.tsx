import type { ReactNode } from "react";

/** Stands in for a chart with nothing to draw yet, at the same height. */
export function EmptyChart({ height, title, children }: { height: number; title: string; children?: ReactNode }) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-6 text-center"
      style={{ height }}
    >
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}
