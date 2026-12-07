"use client";

import type { ReactNode } from "react";
import { Play, Shuffle } from "lucide-react";
import Artwork from "./ui/Artwork";
import { Button, formatTotalDuration } from "./ui/primitives";
import { useArtworkTint } from "@/hooks/useArtworkTint";
import { Track } from "@/types";

interface CollectionHeaderProps {
  kind: string;
  title: string;
  description?: string;
  image?: string;
  seed: string;
  tracks: Track[];
  onPlay?: () => void;
  onShuffle?: () => void;
  /** Extra content above the artwork row, e.g. a back button. */
  children?: ReactNode;
}

export default function CollectionHeader({
  kind,
  title,
  description,
  image,
  seed,
  tracks,
  onPlay,
  onShuffle,
  children,
}: CollectionHeaderProps) {
  const tint = useArtworkTint(image, seed);
  const totalSeconds = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const playable = tracks.some((t) => t.url);

  return (
    <section
      className="relative -mx-4 -mt-6 mb-6 overflow-hidden px-4 pb-6 pt-6 md:-mx-8 md:-mt-8 md:px-8 md:pt-8"
      style={{
        background: `linear-gradient(180deg, color-mix(in srgb, ${tint} 38%, transparent), transparent)`,
      }}
    >
      {children}
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
        <Artwork
          src={image}
          seed={seed}
          label={title}
          className="w-40 shrink-0 shadow-2xl shadow-black/40 md:w-52"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-fg/80">
            {kind}
          </p>
          <h1 className="mt-1 break-words text-3xl font-extrabold tracking-tight text-fg md:text-5xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-muted">
              {description}
            </p>
          )}
          <p className="mt-2 text-sm text-muted">
            {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
            {totalSeconds > 0 && ` · ${formatTotalDuration(totalSeconds)}`}
          </p>
        </div>
      </div>

      {(onPlay || onShuffle) && (
        <div className="mt-6 flex items-center gap-3">
          {onPlay && (
            <Button
              onClick={onPlay}
              disabled={!playable}
              aria-label={`Play ${title}`}
              className="size-12 !p-0 shadow-lg shadow-accent/30"
            >
              <Play className="size-5 translate-x-px fill-current" />
            </Button>
          )}
          {onShuffle && (
            <Button
              variant="ghost"
              onClick={onShuffle}
              disabled={!playable}
              aria-label={`Shuffle ${title}`}
              className="size-12 !p-0"
            >
              <Shuffle className="size-5" />
            </Button>
          )}
          {!playable && tracks.length > 0 && (
            <span className="text-xs text-subtle">
              These tracks have no playable audio.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
