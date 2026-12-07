const express = require("express");
const mongoose = require("mongoose");
const { User, ListeningHistory } = require("../models");
const { requireAuth } = require("../middleware/auth");
const { findCatalogTracks } = require("../services/catalogMatch");

const router = express.Router();

// History is only ever the signed-in user's own.
router.use(requireAuth);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

// The browser sends a Takeout file in batches of at most this many plays.
const MAX_IMPORT_BATCH = 500;
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_LAUNCH = Date.UTC(2005, 3, 23); // the first video ever uploaded

// A play's first-listed artist. Plays saved before `artists` existed only
// have the joined "A, B" name.
const FIRST_ARTIST = {
  $ifNull: [{ $arrayElemAt: ["$artists", 0] }, "$artistName"],
};

function toPlay(entry, catalogTrack = null) {
  return {
    id: entry._id,
    source: entry.source || "spotify",
    trackName: entry.trackName,
    artistName: entry.artistName,
    albumName: entry.albumName || "",
    albumImage: entry.albumImage || null,
    durationMs: entry.durationMs || 0,
    playedAt: entry.playedAt,
    contextType: entry.contextType || null,
    spotifyTrackId: entry.spotifyTrackId || null,
    spotifyUrl: entry.spotifyUrl || null,
    youtubeVideoId: entry.youtubeVideoId || null,
    youtubeUrl: entry.youtubeUrl || null,
    // The app's own copy of this song, if it has one: History plays it here.
    catalogTrack,
  };
}

function cleanText(value, maxLength) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";
}

/**
 * One play from the browser's reading of a Takeout file, checked and turned
 * into a history entry, or null if it doesn't hold up.
 */
function toYouTubeEntry(raw, userId) {
  if (!raw || typeof raw !== "object") return null;

  const videoId = typeof raw.videoId === "string" ? raw.videoId : "";
  const trackName = cleanText(raw.title, 300);
  const playedAt = new Date(
    typeof raw.playedAt === "string" ? raw.playedAt : NaN,
  );
  const time = playedAt.getTime();

  if (
    !YOUTUBE_VIDEO_ID.test(videoId) ||
    !trackName ||
    Number.isNaN(time) ||
    time < YOUTUBE_LAUNCH ||
    time > Date.now() + DAY_MS
  ) {
    return null;
  }

  const artistName = cleanText(raw.artist, 200) || "Unknown artist";
  const youtubeMusic = raw.youtubeMusic === true;

  return {
    filter: { userId, source: "youtube", playedAt },
    fields: {
      youtubeVideoId: videoId,
      youtubeUrl: youtubeMusic
        ? `https://music.youtube.com/watch?v=${videoId}`
        : `https://www.youtube.com/watch?v=${videoId}`,
      trackName,
      artistName,
      artists: [artistName],
      albumImage: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      durationMs: 0,
    },
  };
}

/**
 * GET /api/history?limit=&before=
 *
 * The user's plays, newest first. Pass the returned nextBefore as before
 * to load the next page. Plays of songs the app has its own audio for carry
 * that track as catalogTrack.
 */
router.get("/", async (req, res) => {
  const { before } = req.query;
  const userId = req.userId;

  const limit = Math.min(
    Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1),
    MAX_LIMIT,
  );

  const filter = { userId };

  if (before) {
    const beforeDate = new Date(before);

    if (Number.isNaN(beforeDate.getTime())) {
      return res.status(400).json({ error: "before must be a date" });
    }

    filter.playedAt = { $lt: beforeDate };
  }

  try {
    const entries = await ListeningHistory.find(filter)
      .sort({ playedAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = entries.length > limit;
    const page = hasMore ? entries.slice(0, limit) : entries;
    const catalog = await findCatalogTracks(page);

    res.json({
      items: page.map((entry) =>
        toPlay(entry, catalog.get(String(entry._id)) || null),
      ),
      nextBefore: hasMore ? page[page.length - 1].playedAt : null,
    });
  } catch (err) {
    console.error("History error:", err);
    res.status(500).json({ error: "Failed to load listening history" });
  }
});

/**
 * GET /api/history/summary?days=7
 *
 * Totals and top artists/tracks for the last few days, plus the state of
 * the Spotify connection.
 */
router.get("/summary", async (req, res) => {
  const userId = req.userId;

  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 365);
  const since = new Date(Date.now() - days * DAY_MS);
  const match = {
    $match: {
      userId: new mongoose.Types.ObjectId(userId),
      playedAt: { $gte: since },
    },
  };

  try {
    const [user, totals, topArtists, topTracks, youtubePlays, latestYouTube] =
      await Promise.all([
        User.findById(userId).select("+spotify.refreshToken").lean(),

        ListeningHistory.aggregate([
          match,
          {
            $group: {
              _id: null,
              plays: { $sum: 1 },
              youtubePlays: {
                $sum: { $cond: [{ $eq: ["$source", "youtube"] }, 1, 0] },
              },
              listeningMs: { $sum: "$durationMs" },
            },
          },
        ]),

        // Count each play under the track's first-listed artist, by name, so
        // the same artist on Spotify and YouTube Music counts once.
        ListeningHistory.aggregate([
          match,
          {
            $group: {
              _id: { $toLower: FIRST_ARTIST },
              name: { $first: FIRST_ARTIST },
              plays: { $sum: 1 },
            },
          },
          { $sort: { plays: -1, name: 1 } },
          { $limit: 5 },
        ]),

        ListeningHistory.aggregate([
          match,
          {
            $group: {
              _id: {
                track: { $toLower: "$trackName" },
                artist: { $toLower: FIRST_ARTIST },
              },
              trackName: { $first: "$trackName" },
              artistName: { $first: "$artistName" },
              albumImage: { $first: "$albumImage" },
              plays: { $sum: 1 },
            },
          },
          { $sort: { plays: -1, trackName: 1 } },
          { $limit: 5 },
        ]),

        ListeningHistory.countDocuments({ userId, source: "youtube" }),

        ListeningHistory.findOne({ userId, source: "youtube" })
          .sort({ playedAt: -1 })
          .select("playedAt")
          .lean(),
      ]);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const spotify = user.spotify || {};

    const plays = totals[0]?.plays || 0;
    const windowYouTubePlays = totals[0]?.youtubePlays || 0;

    res.json({
      days,
      plays,
      playsBySource: {
        spotify: plays - windowYouTubePlays,
        youtube: windowYouTubePlays,
      },
      // Spotify plays only: YouTube plays have no duration.
      listeningMs: totals[0]?.listeningMs || 0,
      topArtists: topArtists.map(({ name, plays }) => ({ name, plays })),
      topTracks: topTracks.map(
        ({ trackName, artistName, albumImage, plays }) => ({
          trackName,
          artistName,
          albumImage: albumImage || null,
          plays,
        }),
      ),
      spotify: {
        connected: !!spotify.refreshToken,
        connectedAt: spotify.connectedAt || null,
        lastSyncedAt: spotify.lastSyncedAt || null,
        lastSyncError: spotify.lastSyncError || null,
      },
      youtube: {
        plays: youtubePlays,
        lastImportedAt: user.youtube?.lastImportedAt || null,
        latestPlayAt: latestYouTube?.playedAt || null,
      },
    });
  } catch (err) {
    console.error("History summary error:", err);
    res.status(500).json({ error: "Failed to load listening summary" });
  }
});

/**
 * POST /api/history/youtube/import  { plays: [{ videoId, title, artist,
 * playedAt, youtubeMusic }] }
 *
 * Saves plays the browser read from the user's Google Takeout
 * watch-history.json. The file itself never leaves the browser, which sends
 * only the plays the user chose, a batch at a time. Plays already saved are
 * skipped, so importing the same file twice adds nothing.
 */
router.post("/youtube/import", async (req, res) => {
  const userId = req.userId;
  const plays = req.body?.plays;

  if (!Array.isArray(plays) || plays.length === 0) {
    return res.status(400).json({ error: "plays[] required" });
  }

  if (plays.length > MAX_IMPORT_BATCH) {
    return res.status(400).json({
      error: `Send at most ${MAX_IMPORT_BATCH} plays at a time`,
    });
  }

  const entries = plays
    .map((raw) => toYouTubeEntry(raw, userId))
    .filter(Boolean);

  try {
    let added = 0;

    if (entries.length > 0) {
      let result;

      try {
        result = await ListeningHistory.bulkWrite(
          entries.map(({ filter, fields }) => ({
            updateOne: {
              filter,
              update: { $setOnInsert: fields },
              upsert: true,
            },
          })),
          { ordered: false },
        );
      } catch (err) {
        // Two imports of the same file at once race to insert the same play;
        // the loser's duplicate-key errors just mean "already saved".
        const writeErrors = [].concat(err.writeErrors || []);
        if (!err.result || writeErrors.some((e) => e.code !== 11000)) throw err;
        result = err.result;
      }

      added = result.upsertedCount;
    }

    await User.updateOne(
      { _id: userId },
      { $set: { "youtube.lastImportedAt": new Date() } },
    );

    res.json({
      added,
      skipped: entries.length - added,
      invalid: plays.length - entries.length,
    });
  } catch (err) {
    console.error("YouTube import error:", err);
    res.status(500).json({ error: "Failed to save your YouTube plays" });
  }
});

/**
 * DELETE /api/history/youtube
 *
 * Removes every imported YouTube play, e.g. after importing the wrong file.
 */
router.delete("/youtube", async (req, res) => {
  const userId = req.userId;

  try {
    const { deletedCount } = await ListeningHistory.deleteMany({
      userId,
      source: "youtube",
    });

    await User.updateOne({ _id: userId }, { $unset: { youtube: "" } });

    res.json({ removed: deletedCount });
  } catch (err) {
    console.error("YouTube history delete error:", err);
    res.status(500).json({ error: "Failed to remove your YouTube plays" });
  }
});

module.exports = router;
