import { useEffect, useRef } from "react";
import type { AudioPlayerApi } from "./useAudioPlayer";

/**
 * Keyboard shortcuts for the player:
 *   Space         play / pause
 *   ← / →         seek 5 seconds
 *   Shift + ← / → previous / next track
 *   M             mute / unmute
 * Ignored while typing in a field or when a button/link has focus (Space and
 * Enter already activate those).
 */
export function usePlayerShortcuts(player: AudioPlayerApi, enabled: boolean) {
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  });

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        target?.isContentEditable ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT"
      ) {
        return;
      }

      const p = playerRef.current;
      if (!p.currentTrack) return;

      switch (e.key) {
        case " ":
          if (tag === "BUTTON" || tag === "A") return;
          e.preventDefault();
          if (p.isPlaying) p.pause();
          else p.resume();
          break;
        case "ArrowRight":
          e.preventDefault();
          if (e.shiftKey) p.playNext();
          else p.seekBy(5);
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey) p.playPrevious();
          else p.seekBy(-5);
          break;
        case "m":
        case "M":
          p.toggleMute();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
