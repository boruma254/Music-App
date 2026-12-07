"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Clock3, Heart, Play } from "lucide-react";
import { Track } from "@/types";
import Artwork from "./ui/Artwork";
import { formatDuration } from "./ui/primitives";

const FAVORITES_KEY = "favoriteTrackIds";

function parseFavorites(stored: string): Set<string> {
  try {
    return new Set(JSON.parse(stored));
  } catch {
    return new Set();
  }
}

const readStored = () => localStorage.getItem(FAVORITES_KEY) || "[]";
const readFavorites = () => parseFavorites(readStored());

function subscribe(onChange: () => void) {
  window.addEventListener("favorites-changed", onChange);
  return () => window.removeEventListener("favorites-changed", onChange);
}

/** Favourite track ids, stored in localStorage and shared by every list. */
export function useFavorites() {
  // The stored string, not a Set, so an unchanged list doesn't re-render.
  // The server render has no favourites.
  const stored = useSyncExternalStore(subscribe, readStored, () => "[]");
  const favorites = useMemo(() => parseFavorites(stored), [stored]);

  const toggle = useCallback((id: string) => {
    const next = readFavorites();
    if (next.has(id)) next.delete(id);
    else next.add(id);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(Array.from(next)));
    window.dispatchEvent(new Event("favorites-changed"));
  }, []);

  return { favorites, toggle };
}

export function Equalizer({ className = "" }: { className?: string }) {
  return (
    <span
      aria-label="Now playing"
      className={`flex h-3.5 items-end gap-[2px] ${className}`}
    >
      {[0, 180, 360].map((delay) => (
        <span
          key={delay}
          className="h-full w-[3px] origin-bottom animate-eq rounded-full bg-accent-text"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

interface TrackListProps {
  tracks: Track[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  onPlay: (track: Track) => void;
  /** Column headings (#, Title, Album, duration). */
  showHeader?: boolean;
}

export default function TrackList({
  tracks,
  currentTrackId,
  isPlaying,
  onPlay,
  showHeader = true,
}: TrackListProps) {
  const { favorites, toggle } = useFavorites();
  const columns =
    "grid grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[2rem_minmax(0,1.5fr)_minmax(0,1fr)_auto] items-center gap-3 md:gap-4";

  return (
    <div role="table" aria-label="Tracks" className="text-sm">
      {showHeader && (
        <div
          role="row"
          className={`${columns} border-b border-line px-3 pb-2 text-xs font-medium uppercase tracking-wider text-subtle`}
        >
          <span role="columnheader" className="text-center">
            #
          </span>
          <span role="columnheader">Title</span>
          <span role="columnheader" className="hidden md:block">
            Album
          </span>
          <span role="columnheader" className="flex justify-end pr-1">
            <Clock3 className="size-4" aria-label="Duration" />
          </span>
        </div>
      )}

      <div role="rowgroup" className={showHeader ? "mt-2" : ""}>
        {tracks.map((track, index) => {
          const isCurrent = track.id === currentTrackId;
          const isFavorite = favorites.has(track.id);

          return (
            <div
              key={track.id}
              role="row"
              tabIndex={0}
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => onPlay(track)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onPlay(track);
              }}
              className={`group ${columns} cursor-pointer rounded-lg px-3 py-2 transition hover:bg-elevated ${
                isCurrent ? "bg-elevated/60" : ""
              }`}
            >
              {/* Index / play / equaliser */}
              <span role="cell" className="flex justify-center text-subtle">
                {isCurrent && isPlaying ? (
                  <Equalizer />
                ) : (
                  <>
                    <span
                      className={`tabular-nums group-hover:hidden ${
                        isCurrent ? "text-accent-text" : ""
                      }`}
                    >
                      {index + 1}
                    </span>
                    <Play
                      className="hidden size-4 fill-current text-fg group-hover:block"
                      aria-hidden
                    />
                  </>
                )}
              </span>

              {/* Artwork, title, artist */}
              <span role="cell" className="flex min-w-0 items-center gap-3">
                <Artwork
                  src={track.image}
                  seed={track.album || track.name}
                  label={track.album || track.name}
                  className="size-10 shrink-0"
                />
                <span className="min-w-0">
                  <span
                    className={`block truncate font-medium ${
                      isCurrent ? "text-accent-text" : "text-fg"
                    }`}
                  >
                    {track.name}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {track.artist}
                    {!track.url && (
                      <span className="ml-2 rounded bg-elevated px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-subtle">
                        No audio
                      </span>
                    )}
                  </span>
                </span>
              </span>

              {/* Album */}
              <span role="cell" className="hidden truncate text-muted md:block">
                {track.album || "—"}
              </span>

              {/* Favourite + duration */}
              <span role="cell" className="flex items-center justify-end gap-3">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(track.id);
                  }}
                  aria-label={
                    isFavorite
                      ? `Remove ${track.name} from favourites`
                      : `Add ${track.name} to favourites`
                  }
                  aria-pressed={isFavorite}
                  className={`transition ${
                    isFavorite
                      ? "text-accent-text"
                      : "text-subtle opacity-0 hover:text-fg focus-visible:opacity-100 group-hover:opacity-100"
                  }`}
                >
                  <Heart
                    className={`size-4 ${isFavorite ? "fill-current" : ""}`}
                  />
                </button>
                <span className="w-10 text-right tabular-nums text-subtle">
                  {formatDuration(track.duration)}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
