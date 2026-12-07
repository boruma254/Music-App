import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Track } from "@/types";

/**
 * Start a collection from its first playable track, or a random one when
 * shuffling (which also turns shuffle on). Returns false if nothing can play.
 */
export function playCollection(
  player: AudioPlayerApi,
  tracks: Track[],
  { shuffle = false }: { shuffle?: boolean } = {},
): boolean {
  const playable = tracks.filter((t) => t.url);
  if (playable.length === 0) return false;

  if (shuffle && !player.shuffle) player.toggleShuffle();

  const first = shuffle
    ? playable[Math.floor(Math.random() * playable.length)]
    : playable[0];
  player.play(first, tracks);
  return true;
}
