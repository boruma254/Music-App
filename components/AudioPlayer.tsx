"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import Artwork from "./ui/Artwork";
import { formatDuration } from "./ui/primitives";
import { useArtworkTint } from "@/hooks/useArtworkTint";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";

function IconButton({
  label,
  onClick,
  disabled,
  active,
  className = "",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`relative flex size-9 items-center justify-center rounded-full transition disabled:cursor-default disabled:opacity-40 ${
        active ? "text-accent-text" : "text-muted hover:text-fg"
      } ${className}`}
    >
      {children}
      {active && (
        <span className="absolute bottom-0.5 size-1 rounded-full bg-accent-text" />
      )}
    </button>
  );
}

export default function AudioPlayer({ player }: { player: AudioPlayerApi }) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    shuffle,
    repeatMode,
    error,
  } = player;

  const hasTrack = !!currentTrack;
  const canSeek = hasTrack && duration > 0;
  const progress = canSeek ? Math.min(100, (currentTime / duration) * 100) : 0;
  const tint = useArtworkTint(
    currentTrack?.image,
    currentTrack?.album || currentTrack?.name || "idle",
  );

  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const RepeatIcon = repeatMode === "one" ? Repeat1 : Repeat;
  const repeatLabel =
    repeatMode === "all"
      ? "Repeat all"
      : repeatMode === "one"
        ? "Repeat one"
        : "Repeat off";

  return (
    <footer
      aria-label="Player"
      className="relative border-t border-line bg-surface transition-[background-image]"
      style={
        hasTrack
          ? {
              backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${tint} 22%, transparent), transparent 50%)`,
            }
          : undefined
      }
    >
      {/* Phones: thin progress line instead of the full slider */}
      <div className="h-0.5 bg-fg/10 md:hidden">
        <div className="h-full bg-accent" style={{ width: `${progress}%` }} />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] md:px-6 md:py-3">
        {/* Now playing */}
        <div className="flex min-w-0 items-center gap-3">
          {currentTrack ? (
            <Artwork
              src={currentTrack.image}
              seed={currentTrack.album || currentTrack.name}
              label={currentTrack.album || currentTrack.name}
              className="size-12 shrink-0 shadow-md shadow-black/30 md:size-14"
            />
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-md bg-elevated text-subtle md:size-14">
              <Music className="size-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-fg">
              {currentTrack?.name ?? "Nothing playing"}
            </p>
            {error ? (
              <p className="truncate text-xs text-danger">{error}</p>
            ) : (
              <p className="truncate text-xs text-muted">
                {currentTrack?.artist ?? "Pick a song to start listening"}
              </p>
            )}
          </div>
        </div>

        {/* Transport + progress */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-1 md:gap-2">
            <IconButton
              label={shuffle ? "Shuffle on" : "Shuffle off"}
              onClick={player.toggleShuffle}
              disabled={!hasTrack}
              active={shuffle}
              className="hidden md:flex"
            >
              <Shuffle className="size-4" />
            </IconButton>
            <IconButton
              label="Previous (Shift + ←)"
              onClick={player.playPrevious}
              disabled={!hasTrack}
              className="hidden md:flex"
            >
              <SkipBack className="size-5 fill-current" />
            </IconButton>
            <button
              onClick={isPlaying ? player.pause : player.resume}
              disabled={!hasTrack || !currentTrack?.url}
              aria-label={isPlaying ? "Pause" : "Play"}
              title={`${isPlaying ? "Pause" : "Play"} (Space)`}
              className="mx-1 flex size-10 items-center justify-center rounded-full bg-fg text-canvas transition hover:scale-105 disabled:cursor-default disabled:opacity-40 disabled:hover:scale-100"
            >
              {isPlaying ? (
                <Pause className="size-5 fill-current" />
              ) : (
                <Play className="size-5 translate-x-px fill-current" />
              )}
            </button>
            <IconButton
              label="Next (Shift + →)"
              onClick={player.playNext}
              disabled={!hasTrack}
            >
              <SkipForward className="size-5 fill-current" />
            </IconButton>
            <IconButton
              label={repeatLabel}
              onClick={player.cycleRepeatMode}
              disabled={!hasTrack}
              active={repeatMode !== "off"}
              className="hidden md:flex"
            >
              <RepeatIcon className="size-4" />
            </IconButton>
          </div>

          <div className="hidden w-full max-w-xl items-center gap-2 md:flex">
            <span className="w-10 text-right text-[11px] tabular-nums text-subtle">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={canSeek ? Math.min(currentTime, duration) : 0}
              onChange={(e) => player.seek(Number(e.target.value))}
              disabled={!canSeek}
              aria-label="Seek"
              aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(duration)}`}
              className="range flex-1"
              style={{ "--fill": `${progress}%` } as CSSProperties}
            />
            <span className="w-10 text-[11px] tabular-nums text-subtle">
              {formatDuration(duration)}
            </span>
          </div>
        </div>

        {/* Volume */}
        <div className="hidden items-center justify-end gap-1 md:flex">
          <IconButton
            label={volume === 0 ? "Unmute (M)" : "Mute (M)"}
            onClick={player.toggleMute}
          >
            <VolumeIcon className="size-5" />
          </IconButton>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => player.setVolume(Number(e.target.value))}
            aria-label="Volume"
            aria-valuetext={`${Math.round(volume * 100)}%`}
            className="range w-28"
            style={{ "--fill": `${volume * 100}%` } as CSSProperties}
          />
        </div>
      </div>
    </footer>
  );
}
