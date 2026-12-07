import { useEffect, useState } from "react";
import { seedColor } from "@/components/ui/Artwork";

/**
 * A colour that matches a piece of artwork: the average colour of the image
 * when it can be read, otherwise the generated cover's colour for `seed`.
 */
export function useArtworkTint(src: string | null | undefined, seed: string) {
  const fallback = seedColor(seed, 45);
  // The colour read from an image, with that image's address, so a new
  // `src` shows the fallback until its own colour is ready.
  const [read, setRead] = useState<{ src: string; tint: string } | null>(null);

  useEffect(() => {
    if (!src) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let r = 0;
        let g = 0;
        let b = 0;
        const pixels = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
        }
        if (!cancelled) {
          setRead({
            src,
            tint: `rgb(${Math.round(r / pixels)} ${Math.round(g / pixels)} ${Math.round(b / pixels)})`,
          });
        }
      } catch {
        // Image host doesn't allow CORS reads; keep the fallback.
      }
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src]);

  return read && read.src === src ? read.tint : fallback;
}
