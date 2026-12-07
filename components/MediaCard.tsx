"use client";

import type { ReactNode } from "react";
import { Play } from "lucide-react";
import Artwork from "./ui/Artwork";

interface MediaCardProps {
  title: string;
  subtitle?: ReactNode;
  image?: string;
  seed: string;
  shape?: "square" | "circle";
  /** Clicking anywhere on the card. */
  onOpen?: () => void;
  /** Shows a floating play button on hover. */
  onPlay?: () => void;
}

export default function MediaCard({
  title,
  subtitle,
  image,
  seed,
  shape = "square",
  onOpen,
  onPlay,
}: MediaCardProps) {
  return (
    <div
      className={`group relative rounded-xl p-3 transition ${
        onOpen ? "hover:bg-elevated" : ""
      } ${shape === "circle" ? "text-center" : ""}`}
    >
      <div className="relative">
        <Artwork
          src={image}
          seed={seed}
          label={title}
          shape={shape}
          className="w-full shadow-lg shadow-black/25"
        />
        {onPlay && (
          <button
            onClick={onPlay}
            aria-label={`Play ${title}`}
            className="absolute bottom-2 right-2 z-10 flex size-11 translate-y-2 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-xl shadow-black/40 transition hover:scale-105 focus-visible:translate-y-0 focus-visible:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
          >
            <Play className="size-5 translate-x-px fill-current" />
          </button>
        )}
      </div>

      <p className="mt-3 truncate text-sm font-semibold text-fg">
        {onOpen ? (
          // The ::after overlay makes the whole card clickable while keeping
          // a single real button for keyboard and screen-reader users.
          <button
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {title}
          </button>
        ) : (
          title
        )}
      </p>
      {subtitle && (
        <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>
      )}
    </div>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {children}
    </div>
  );
}
