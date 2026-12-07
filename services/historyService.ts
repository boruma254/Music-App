/**
 * Listening history: plays synced from Spotify and imported from YouTube,
 * stored by the backend.
 */

import type { Track } from "@/types";
import { apiFetch } from "./apiClient";
import type { TakeoutPlay } from "./youtubeTakeout";

export type PlaySource = "spotify" | "youtube";

/** The app's own playable copy of a song from the history. */
export interface CatalogTrack {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  durationMs: number;
  url: string;
  image: string | null;
}

export interface Play {
  id: string;
  source: PlaySource;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string | null;
  durationMs: number;
  playedAt: string;
  contextType: string | null;
  spotifyTrackId: string | null;
  spotifyUrl: string | null;
  youtubeVideoId: string | null;
  /** music.youtube.com for YouTube Music plays. */
  youtubeUrl: string | null;
  /** Set when the app has this song, so it can play here. */
  catalogTrack: CatalogTrack | null;
}

/** A play the app can play itself, as a track for the audio player. */
export function playerTrack(play: Play): Track | null {
  const track = play.catalogTrack;
  if (!track) return null;

  return {
    id: track.id,
    name: track.title,
    artist: track.artist,
    duration: Math.floor(track.durationMs / 1000),
    url: track.url,
    album: track.album || undefined,
    image: track.image || undefined,
  };
}

export interface HistoryPage {
  items: Play[];
  /** Pass as `before` to get the next page; null when there is none. */
  nextBefore: string | null;
}

export interface SpotifyConnection {
  connected: boolean;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
}

export interface YouTubeImports {
  /** Imported YouTube plays, all time. */
  plays: number;
  lastImportedAt: string | null;
  /** The newest imported play, i.e. how far the last Takeout file went. */
  latestPlayAt: string | null;
}

export interface HistorySummary {
  days: number;
  plays: number;
  playsBySource: Record<PlaySource, number>;
  /** Spotify plays only: YouTube doesn't say how long you watched. */
  listeningMs: number;
  topArtists: { name: string; plays: number }[];
  topTracks: {
    trackName: string;
    artistName: string;
    albumImage: string | null;
    plays: number;
  }[];
  spotify: SpotifyConnection;
  youtube: YouTubeImports;
}

export interface SyncResult {
  synced: number;
  skipped: number;
  total: number;
  /** True when a sync ran under a minute ago and this one was skipped. */
  upToDate?: boolean;
  spotify: SpotifyConnection;
}

export interface YouTubeImportResult {
  added: number;
  /** Already in the history, e.g. from importing the same file before. */
  skipped: number;
  invalid: number;
}

// The server reads JSON bodies up to 100 KB; stay well under it.
const IMPORT_BATCH_BYTES = 80_000;
const IMPORT_BATCH_PLAYS = 500;

function importBatches(plays: TakeoutPlay[]): TakeoutPlay[][] {
  const encoder = new TextEncoder();
  const batches: TakeoutPlay[][] = [];
  let batch: TakeoutPlay[] = [];
  let bytes = 0;

  for (const play of plays) {
    const size = encoder.encode(JSON.stringify(play)).length + 1;

    if (
      batch.length > 0 &&
      (batch.length >= IMPORT_BATCH_PLAYS || bytes + size > IMPORT_BATCH_BYTES)
    ) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }

    batch.push(play);
    bytes += size;
  }

  if (batch.length > 0) batches.push(batch);
  return batches;
}

/** An API error, with the server's `code` (e.g. "not_connected") if it sent one. */
export class HistoryError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new HistoryError(
      body.error || "Couldn't reach the music server",
      body.code,
    );
  }

  return body as T;
}

// All of these act on the signed-in user.
export const historyService = {
  getHistory(before?: string | null): Promise<HistoryPage> {
    const params = new URLSearchParams({ limit: "50" });
    if (before) params.set("before", before);
    return request(`/api/history?${params}`);
  },

  getSummary(days = 7): Promise<HistorySummary> {
    const params = new URLSearchParams({ days: String(days) });
    return request(`/api/history/summary?${params}`);
  },

  /** Ask the server to pull the latest plays from Spotify now. */
  async syncSpotify(): Promise<SyncResult> {
    const result = await request<SyncResult>("/api/spotify/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // Connections made before the server kept tokens only exist in this
        // browser; the server takes the refresh token over once.
        refreshToken: localStorage.getItem("spotifyRefreshToken") || undefined,
      }),
    });

    // The server has the connection now, so this browser needn't keep it.
    localStorage.removeItem("spotifyRefreshToken");

    return result;
  },

  /**
   * Saves plays read from a Takeout file, a batch at a time. Stopping part
   * way keeps what was saved; importing again skips those.
   */
  async importYouTube(
    plays: TakeoutPlay[],
    {
      onProgress,
      signal,
    }: { onProgress?: (saved: number) => void; signal?: AbortSignal } = {},
  ): Promise<YouTubeImportResult> {
    const total: YouTubeImportResult = { added: 0, skipped: 0, invalid: 0 };
    let saved = 0;

    for (const batch of importBatches(plays)) {
      signal?.throwIfAborted();

      const result = await request<YouTubeImportResult>(
        "/api/history/youtube/import",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plays: batch }),
          signal,
        },
      );

      total.added += result.added;
      total.skipped += result.skipped;
      total.invalid += result.invalid;
      saved += batch.length;
      onProgress?.(saved);
    }

    return total;
  },

  /** Removes every imported YouTube play. */
  removeYouTube(): Promise<{ removed: number }> {
    return request("/api/history/youtube", { method: "DELETE" });
  },
};
