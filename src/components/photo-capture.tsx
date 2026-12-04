import { Camera, ImagePlus, X } from "lucide-react";
import * as React from "react";
import { PhotoCropper } from "~/components/photo-cropper";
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
  /** The picked photo, waiting in the cropper. */
  const [picked, setPicked] = React.useState<string | null>(null);

  React.useEffect(() => () => {
    if (picked) URL.revokeObjectURL(picked);
  }, [picked]);

  function handleFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Cleared so picking the same file again still opens the cropper.
    input.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Det er ikke et bilde.");
      return;
    }
    setError(null);
    setPicked(URL.createObjectURL(file));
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
                onChange={(e) => handleFile(e.currentTarget)}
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
                onChange={(e) => handleFile(e.currentTarget)}
              />
            </label>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{busy ? "Leser…" : "Valgfritt. Du velger utsnitt etterpå."}</p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <PhotoCropper
        src={picked}
        outputSize={OUTPUT_SIZE}
        quality={OUTPUT_QUALITY}
        onCancel={() => setPicked(null)}
        onDone={(dataUrl) => {
          setBusy(false);
          onChange(dataUrl);
          setPicked(null);
        }}
      />
    </div>
  );
}
