/**
 * Finds the app's own playable copy of a song from someone's listening
 * history, so History can play it in the app's player.
 *
 * A play matches a catalog track by Spotify track id (playlists imported from
 * Spotify keep the open.spotify.com link) or by song title and first artist,
 * ignoring case, accents, punctuation and extras such as "(Remastered 2011)"
 * or "feat. X".
 *
 * The catalog is read into memory and refreshed at most once a minute. That
 * suits the catalog's size today; a catalog of hundreds of thousands of
 * tracks would want a stored, indexed match key instead.
 */
const { Track } = require("../models");

const REFRESH_MS = 60 * 1000;

let cached = null; // { loadedAt, index }
let loading = null;

// Only these words after " - " mark a version of the same song.
const VERSION_WORDS =
  /\b(remaster(ed)?|version|edit|mix|mono|stereo|live|acoustic|radio)\b/;

function simplify(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*[([][^)\]]*[)\]]/g, " ")
    .replace(/\s+(feat|ft|featuring)\.?\s.*$/, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function songTitle(title) {
  const text = String(title || "");
  const dash = text.search(/\s[-–—]\s/);

  // "Song - Remastered 2011" is the same song; "Part 1 - Intro" isn't.
  return dash > 0 && VERSION_WORDS.test(text.slice(dash).toLowerCase())
    ? text.slice(0, dash)
    : text;
}

function firstArtist(artist) {
  return String(artist || "").split(
    /\s*[,;]\s*|\s+(?:feat|ft|featuring)\.?\s/i,
  )[0];
}

/** The key two copies of the same song share, or "" if there's too little to go on. */
function matchKey(title, artist) {
  const song = simplify(songTitle(title));
  const by = simplify(firstArtist(artist));
  return song && by ? `${song}|${by}` : "";
}

// Mirrors the frontend's musicService: Spotify web-page links can't play.
function playableUrl(track) {
  const candidate = track.previewUrl || track.url;
  return candidate && !candidate.includes("open.spotify.com")
    ? candidate
    : null;
}

async function loadIndex() {
  const tracks = await Track.find(
    {},
    "title artist album duration url previewUrl image",
  ).lean();

  const byKey = new Map();
  const bySpotifyId = new Map();

  for (const track of tracks) {
    const url = playableUrl(track);
    if (!url) continue;

    const entry = {
      id: String(track._id),
      title: track.title,
      artist: track.artist,
      album: track.album || null,
      durationMs: track.duration || 0,
      url,
      image: track.image || null,
    };

    const key = matchKey(track.title, track.artist);
    if (key && !byKey.has(key)) byKey.set(key, entry);

    const spotifyId = /open\.spotify\.com\/track\/([A-Za-z0-9]+)/.exec(
      track.url || "",
    )?.[1];
    if (spotifyId && !bySpotifyId.has(spotifyId)) {
      bySpotifyId.set(spotifyId, entry);
    }
  }

  return { byKey, bySpotifyId };
}

async function catalogIndex() {
  if (cached && Date.now() - cached.loadedAt < REFRESH_MS) {
    return cached.index;
  }

  // Requests that arrive while the catalog loads share one read.
  loading ??= loadIndex()
    .then((index) => {
      cached = { loadedAt: Date.now(), index };
      return index;
    })
    .finally(() => {
      loading = null;
    });

  return loading;
}

/**
 * The catalog track for each history entry that has one, keyed by the
 * entry's _id.
 */
async function findCatalogTracks(entries) {
  const matches = new Map();
  if (entries.length === 0) return matches;

  const { byKey, bySpotifyId } = await catalogIndex();
  if (byKey.size === 0 && bySpotifyId.size === 0) return matches;

  for (const entry of entries) {
    const track =
      (entry.spotifyTrackId && bySpotifyId.get(entry.spotifyTrackId)) ||
      byKey.get(
        matchKey(entry.trackName, entry.artists?.[0] || entry.artistName),
      );

    if (track) matches.set(String(entry._id), track);
  }

  return matches;
}

/** Forget the cached catalog, e.g. in tests after changing tracks. */
function clearCatalogCache() {
  cached = null;
}

module.exports = { findCatalogTracks, clearCatalogCache, matchKey };
