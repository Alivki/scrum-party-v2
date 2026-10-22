import { Camera, ImagePlus, X } from "lucide-react";
import * as React from "react";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

interface PhotoCaptureProps {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  className?: string;
  fallbackInitials?: string;
}

const OUTPUT_SIZE = 240;
const OUTPUT_QUALITY = 0.72;

export function PhotoCapture({
  value,
  onChange,
  className,
  fallbackInitials,
}: PhotoCaptureProps) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const dataUrl = await fileToSquareDataUrl(file, OUTPUT_SIZE);
      onChange(dataUrl);
    } catch (e: any) {
      setError(e?.message ?? "Klarte ikke å lese bildet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex items-center gap-4", className)}>
      <div className="relative">
        <Avatar className="size-16">
          {value ? <AvatarImage src={value} alt="" /> : null}
          <AvatarFallback>{fallbackInitials || "?"}</AvatarFallback>
        </Avatar>
        {value && (
          <button
            type="button"
            aria-label="Fjern foto"
            onClick={() => onChange(null)}
            className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full border bg-background"
          >
            <X className="size-3" />
          </button>
        )}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" asChild disabled={busy}>
            <label className="cursor-pointer">
              <Camera />
              Ta bilde
              <input
                type="file"
                accept="image/*"
                capture="user"
                className="sr-only"
                disabled={busy}
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
          </Button>
          <Button type="button" variant="outline" size="sm" asChild disabled={busy}>
            <label className="cursor-pointer">
              <ImagePlus />
              Velg bilde
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{busy ? "Leser…" : "Valgfritt"}</p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

async function fileToSquareDataUrl(file: File, size: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas ikke støttet.");
    const min = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - min) / 2;
    const sy = (img.naturalHeight - min) / 2;
    ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", OUTPUT_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Klarte ikke å lese bildet."));
    img.src = src;
  });
}
