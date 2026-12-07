/**
 * Reads the watch-history.json from a Google Takeout export, in the browser.
 * YouTube has no API for watch history, so this file is the only way in.
 * The file never leaves the device: only the plays the user picks are sent
 * to the server (see historyService.importYouTube).
 */

export interface TakeoutPlay {
  videoId: string;
  /** Song or video title, without Takeout's "Watched …" wording. */
  title: string;
  artist: string;
  /** ISO timestamp. */
  playedAt: string;
  /** YouTube Music, an artist's "- Topic" channel, or a music video. */
  music: boolean;
  /** Played in the YouTube Music app rather than on YouTube. */
  youtubeMusic: boolean;
}

export interface TakeoutScan {
  /** Songs and music videos, newest first. */
  music: TakeoutPlay[];
  /** Everything else that was watched, newest first. */
  other: TakeoutPlay[];
  /** Ads, removed or private videos, and anything that isn't a watch. */
  skipped: number;
}

/** A problem with the chosen file, worded for the user. */
export class TakeoutError extends Error {}

interface TakeoutEntry {
  header?: unknown;
  title?: unknown;
  titleUrl?: unknown;
  subtitles?: { name?: unknown }[];
  time?: unknown;
  details?: unknown[];
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

// "(Official Video)", "[Official Music Video]", "(Lyrics)", "(Audio)", …
const MUSIC_MARKER =
  /[([](?:official[^)\]]*|lyrics?(?: video)?|audio|visuali[sz]er)[)\]]/i;
const MUSIC_MARKERS = new RegExp(`\\s*${MUSIC_MARKER.source}`, "gi");

// Below this many titles a shared opening could be a coincidence (two songs
// starting "The …"), so only the English wording is removed.
const MIN_TITLES_FOR_WORDING = 20;
const ENGLISH_WORDING = /^Watched\s+/;

function videoIdFrom(url: unknown): string | null {
  if (typeof url !== "string") return null;

  try {
    const { hostname, pathname, searchParams } = new URL(url);
    const id =
      hostname === "youtu.be"
        ? pathname.slice(1)
        : /(^|\.)youtube\.com$/.test(hostname)
          ? searchParams.get("v")
          : null;

    return id && VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

function isYouTubeMusicUrl(url: unknown): boolean {
  try {
    return (
      typeof url === "string" && new URL(url).hostname === "music.youtube.com"
    );
  } catch {
    return false;
  }
}

function commonStart(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(0, i);
}

function commonEnd(a: string, b: string): string {
  let i = 0;
  while (
    i < a.length &&
    i < b.length &&
    a[a.length - 1 - i] === b[b.length - 1 - i]
  ) {
    i++;
  }
  return a.slice(a.length - i);
}

/**
 * Takeout wraps every title in words in the account's language: "Watched X"
 * in English, other wording (sometimes after the title) elsewhere. Whatever
 * every title starts and ends with, up to a word break, is that wording.
 */
function findWording(titles: string[]) {
  if (new Set(titles).size < MIN_TITLES_FOR_WORDING) {
    return null;
  }

  let start = titles[0];
  let end = titles[0];

  for (const title of titles) {
    start = commonStart(start, title);
    end = commonEnd(end, title);
  }

  const space = /\s/;
  let cutStart = start.length;
  while (cutStart > 0 && !space.test(start[cutStart - 1])) cutStart--;
  let cutEnd = 0;
  while (cutEnd < end.length && !space.test(end[cutEnd])) cutEnd++;

  return {
    prefix: start.slice(0, cutStart),
    suffix: end.slice(cutEnd),
  };
}

function cleanTitle(
  title: string,
  wording: { prefix: string; suffix: string } | null,
): string {
  let text = title;

  if (wording && (wording.prefix || wording.suffix)) {
    text = text.slice(
      wording.prefix.length,
      text.length - wording.suffix.length,
    );
  } else {
    text = text.replace(ENGLISH_WORDING, "");
  }

  return text.trim() || title.trim();
}

/** Works out the song and artist for one watched video. */
function describe(title: string, channel: string, youtubeMusic: boolean) {
  const topicArtist = channel.match(/^(.+) - Topic$/)?.[1];

  if (topicArtist) {
    // Auto-generated artist channels: the title is just the song.
    return { music: true, title, artist: topicArtist };
  }

  const music =
    youtubeMusic || /vevo$/i.test(channel) || MUSIC_MARKER.test(title);

  if (!music) {
    return { music, title, artist: channel };
  }

  const song = title.replace(MUSIC_MARKERS, "").trim() || title;
  const split = song.match(/^(.+?)\s+[-–—]\s+(.+)$/);

  if (split) {
    const [, left, right] = split;

    // Most uploads are "Artist - Song", but some are "Song - Artist": if the
    // channel is named after the right-hand side, that's the artist.
    if (sameName(right, channel) && !sameName(left, channel)) {
      return { music, title: left, artist: right };
    }

    return { music, title: right, artist: left };
  }

  // "AdeleVEVO" -> "Adele"
  return {
    music,
    title: song,
    artist: channel.replace(/vevo$/i, "") || channel,
  };
}

function sameName(a: string, b: string) {
  const simplify = (name: string) =>
    name
      .toLowerCase()
      .replace(/vevo$/, "")
      .replace(/[^\p{L}\p{N}]/gu, "");

  return simplify(a) !== "" && simplify(a) === simplify(b);
}

/** Sorts a Takeout watch-history.json into music and other videos. */
export function parseTakeout(text: string): TakeoutScan {
  const start = text.trimStart();

  if (start.startsWith("PK")) {
    throw new TakeoutError(
      "That's the whole Takeout download. Unzip it first, then choose watch-history.json.",
    );
  }

  if (start.startsWith("<")) {
    throw new TakeoutError(
      "This is the web-page (HTML) version of your history. In Google Takeout, under “Multiple formats”, set History to JSON, then export again.",
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(text);
  } catch {
    throw new TakeoutError(
      "This doesn't look like a Takeout history file. Choose watch-history.json.",
    );
  }

  if (!Array.isArray(data)) {
    throw new TakeoutError(
      "This doesn't look like a Takeout history file. Choose watch-history.json.",
    );
  }

  const watched: { entry: TakeoutEntry; videoId: string; title: string }[] = [];
  let skipped = 0;

  for (const entry of data as TakeoutEntry[]) {
    const videoId = videoIdFrom(entry?.titleUrl);
    const isAd = Array.isArray(entry?.details) && entry.details.length > 0;

    if (!videoId || isAd || typeof entry.title !== "string") {
      skipped++;
      continue;
    }

    watched.push({ entry, videoId, title: entry.title });
  }

  const wording = findWording(watched.map((w) => w.title));
  const music: TakeoutPlay[] = [];
  const other: TakeoutPlay[] = [];

  for (const { entry, videoId, title: rawTitle } of watched) {
    const playedAt = new Date(
      typeof entry.time === "string" ? entry.time : NaN,
    );
    const title = cleanTitle(rawTitle, wording);

    // Private or deleted videos are listed by their address, not a title.
    if (Number.isNaN(playedAt.getTime()) || /^https?:\/\//.test(title)) {
      skipped++;
      continue;
    }

    const channelName = entry.subtitles?.[0]?.name;
    const channel = typeof channelName === "string" ? channelName.trim() : "";
    const youtubeMusic =
      entry.header === "YouTube Music" || isYouTubeMusicUrl(entry.titleUrl);
    const song = describe(title, channel, youtubeMusic);

    (song.music ? music : other).push({
      videoId,
      title: song.title,
      artist: song.artist,
      playedAt: playedAt.toISOString(),
      music: song.music,
      youtubeMusic,
    });
  }

  if (music.length === 0 && other.length === 0) {
    throw new TakeoutError(
      "No YouTube plays found in this file. Make sure you chose watch-history.json, not search-history.json.",
    );
  }

  return { music, other, skipped };
}

/** Reads a file the user picked. */
export async function readTakeoutFile(file: File): Promise<TakeoutScan> {
  if (/\.zip$/i.test(file.name)) {
    throw new TakeoutError(
      "That's the whole Takeout download. Unzip it first, then choose watch-history.json.",
    );
  }

  return parseTakeout(await file.text());
}
