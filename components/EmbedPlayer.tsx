"use client";

import type { Play } from "@/services/historyService";

const ID = /^[A-Za-z0-9_-]+$/;

/** Whether a play can open in YouTube's or Spotify's own player. */
export function canEmbed(play: Play): boolean {
  return (
    (play.source === "youtube" && ID.test(play.youtubeVideoId || "")) ||
    (play.source === "spotify" && ID.test(play.spotifyTrackId || ""))
  );
}

/**
 * YouTube's or Spotify's own player, for songs the app has no audio of.
 * Both services allow their players on other sites; the music streams from
 * them, not from us.
 */
export default function EmbedPlayer({ play }: { play: Play }) {
  if (play.source === "youtube" && ID.test(play.youtubeVideoId || "")) {
    return (
      <div className="w-full max-w-md">
        <iframe
          // The no-cookie host doesn't set YouTube cookies until you press play.
          src={`https://www.youtube-nocookie.com/embed/${play.youtubeVideoId}?autoplay=1&rel=0`}
          title={`${play.trackName} on YouTube`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full rounded-lg bg-black"
        />
      </div>
    );
  }

  if (play.source === "spotify" && ID.test(play.spotifyTrackId || "")) {
    return (
      <div className="w-full max-w-md">
        <iframe
          src={`https://open.spotify.com/embed/track/${play.spotifyTrackId}?utm_source=generator&theme=0`}
          title={`${play.trackName} on Spotify`}
          height={80}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          className="w-full rounded-xl"
        />
        <p className="mt-1.5 text-xs text-subtle">
          Spotify plays the whole song if you&apos;re signed in to Spotify
          Premium in this browser, otherwise a 30-second preview.
        </p>
      </div>
    );
  }

  return null;
}
