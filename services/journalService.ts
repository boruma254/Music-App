/**
 * The listening journal: each day's plays grouped into listening sessions,
 * with the title, notes, mood and place the user adds.
 */

import { apiFetch } from "./apiClient";

export const MOODS = ["Focused", "Calm", "Happy", "Energised", "Low"] as const;
export const PLACES = ["Home", "Work", "Commute", "Gym", "Outside"] as const;

export type Mood = (typeof MOODS)[number];
export type Place = (typeof PLACES)[number];

export type PlaySource = "spotify" | "youtube";

/** Where songs were played from: a Spotify context, or YouTube. */
export type SourceType =
  | "playlist"
  | "album"
  | "artist"
  | "collection"
  | "youtube"
  | "other";

export interface JournalPlay {
  id: string;
  source: PlaySource;
  trackName: string;
  artistName: string;
  /** YouTube plays have no album. */
  albumName: string | null;
  albumImage: string | null;
  /** 0 when unknown: YouTube's history doesn't say how long you watched. */
  durationMs: number;
  playedAt: string;
  /** The song on Spotify or YouTube. */
  url: string | null;
  /** The first time this song shows up in the user's history. */
  firstListen: boolean;
}

export interface JournalSession {
  /** Identifies the session when saving a note, mood or place. */
  id: string;
  startedAt: string;
  endedAt: string;
  listeningMs: number;
  firstListens: number;
  /** Where most of the session's songs came from. */
  context: { type: SourceType; name: string | null };
  note: string;
  mood: Mood | "";
  place: Place | "";
  plays: JournalPlay[];
}

export interface DayTotals {
  date: string;
  plays: number;
  listeningMs: number;
  firstListens: number;
}

/** What the user played and wrote on an earlier day. */
export interface Memory {
  date: string;
  plays: number;
  listeningMs: number;
  topTrack: {
    source: PlaySource;
    trackName: string;
    artistName: string;
    albumImage: string | null;
    url: string | null;
    plays: number;
  } | null;
  title: string;
  note: string;
}

export type MemoryRange = "week" | "month" | "year";

export interface Journal {
  date: string;
  end: string;
  timeZone: string;
  spotifyConnected: boolean;
  /** The user's earliest saved play; null when there's no history yet. */
  historyStartsAt: string | null;
  /** The 7 days ending at `end`. */
  week: DayTotals[];
  day: {
    title: string;
    plays: number;
    listeningMs: number;
    firstListens: number;
    sessions: JournalSession[];
    sources: { type: SourceType; plays: number }[];
  };
  onThisDay: Record<MemoryRange, Memory>;
}

export type SessionChanges = Partial<
  Pick<JournalSession, "note" | "mood" | "place">
>;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.error || "Couldn't reach the music server");
  }

  return body as T;
}

function put<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const journalService = {
  /** One day of the journal (`date`), within the 7 days ending at `end`. */
  get(date: string, end: string): Promise<Journal> {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return request(`/api/journal?${new URLSearchParams({ date, end, tz })}`);
  },

  saveTitle(date: string, title: string) {
    return put<{ date: string; title: string }>(`/api/journal/days/${date}`, {
      title,
    });
  },

  saveSession(sessionId: string, changes: SessionChanges) {
    return put<SessionChanges & { id: string }>(
      `/api/journal/sessions/${encodeURIComponent(sessionId)}`,
      changes,
    );
  },
};

/* ---------- Calendar days ("YYYY-MM-DD") in the browser's time zone ---------- */

export function toDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Midday on that day, so adding days never trips over a clock change. */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function shiftDateKey(key: string, days: number): string {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}
