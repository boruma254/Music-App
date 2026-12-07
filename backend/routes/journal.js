const express = require("express");
const axios = require("axios");
const mongoose = require("mongoose");
const { User, ListeningHistory } = require("../models");
const {
  MOODS,
  PLACES,
  JournalDay,
  JournalNote,
} = require("../models/journal");
const { requireAuth } = require("../middleware/auth");
const { getAccessToken } = require("../services/historySync");

const router = express.Router();

router.use(requireAuth);

// Quiet for longer than this and the next song starts a new session.
const SESSION_GAP_MS = 30 * 60 * 1000;
const MAX_NAME_LOOKUPS = 10;
const SPOTIFY_API = "https://api.spotify.com/v1";
const SOURCE_TYPES = ["playlist", "album", "artist", "collection"];
const NAME_PATHS = { playlist: "playlists", album: "albums", artist: "artists" };

/* ---------- Calendar days in the user's time zone ---------- */

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));

  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function isValidTimeZone(value) {
  if (typeof value !== "string" || !value) {
    return false;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function toDateString(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(date, days) {
  const [y, m, d] = date.split("-").map(Number);
  return toDateString(Date.UTC(y, m - 1, d + days));
}

// The same day of another month; 31 March minus a month is the end of February.
function addMonths(date, months) {
  const [y, m, d] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return toDateString(Date.UTC(y, m - 1 + months, Math.min(d, lastDay)));
}

// How far the time zone's clock is ahead of UTC at that instant.
function zoneOffsetMs(instant, timeZone) {
  const parts = {};
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });

  for (const { type, value } of format.formatToParts(new Date(instant))) {
    parts[type] = Number(value);
  }

  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );

  return asUtc - (instant - (instant % 1000));
}

// The instant the day begins in that time zone.
function startOfDay(date, timeZone) {
  const [y, m, d] = date.split("-").map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  const guess = midnightUtc - zoneOffsetMs(midnightUtc, timeZone);

  // Near a daylight-saving change the offset at local midnight can differ
  // from the one at UTC midnight, so measure it again at the first guess.
  return new Date(midnightUtc - zoneOffsetMs(guess, timeZone));
}

// instant -> "YYYY-MM-DD" in that time zone (en-CA writes dates that way).
function dayFormatter(timeZone) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return (instant) => format.format(instant);
}

/* ---------- Plays and sessions ---------- */

// Identifies a song across plays: Spotify's track id or YouTube's video id.
function trackKey(play) {
  if (play.spotifyTrackId) return `spotify:${play.spotifyTrackId}`;
  if (play.youtubeVideoId) return `youtube:${play.youtubeVideoId}`;
  return null;
}

/** The earliest play of each of these songs in the user's whole history. */
async function firstPlays(userId, plays) {
  const unique = (field) => [
    ...new Set(plays.map((play) => play[field]).filter(Boolean)),
  ];
  const spotifyIds = unique("spotifyTrackId");
  const youtubeIds = unique("youtubeVideoId");

  if (spotifyIds.length === 0 && youtubeIds.length === 0) {
    return new Map();
  }

  const rows = await ListeningHistory.aggregate([
    {
      $match: {
        userId,
        $or: [
          { spotifyTrackId: { $in: spotifyIds } },
          { youtubeVideoId: { $in: youtubeIds } },
        ],
      },
    },
    {
      $group: {
        _id: { spotifyTrackId: "$spotifyTrackId", youtubeVideoId: "$youtubeVideoId" },
        first: { $min: "$playedAt" },
      },
    },
  ]);

  return new Map(rows.map((row) => [trackKey(row._id), row.first.getTime()]));
}

function isFirstListen(play, firsts) {
  const key = trackKey(play);
  return !!key && firsts.get(key) === play.playedAt.getTime();
}

function sourceType(play) {
  if (play.source === "youtube") return "youtube";
  return SOURCE_TYPES.includes(play.contextType) ? play.contextType : "other";
}

// YouTube plays have no album, and a length of 0 because Takeout doesn't
// record how long something was watched.
function toPlay(play, firsts) {
  return {
    id: String(play._id),
    source: play.source || "spotify",
    trackName: play.trackName,
    artistName: play.artistName,
    albumName: play.albumName || null,
    albumImage: play.albumImage || null,
    durationMs: play.durationMs || 0,
    playedAt: play.playedAt,
    url: play.spotifyUrl || play.youtubeUrl || null,
    firstListen: isFirstListen(play, firsts),
  };
}

// Plays in time order -> groups separated by more than SESSION_GAP_MS of
// quiet, allowing for the length of the song.
function splitSessions(plays) {
  const sessions = [];
  let current = null;

  for (const play of plays) {
    const previous = current?.[current.length - 1];
    const quiet = previous
      ? play.playedAt - previous.playedAt - (play.durationMs || 0)
      : Infinity;

    if (quiet > SESSION_GAP_MS) {
      current = [];
      sessions.push(current);
    }

    current.push(play);
  }

  return sessions;
}

// Where most of a session's songs were played from.
function sessionContext(plays) {
  const tally = new Map();

  for (const play of plays) {
    const key = play.contextUri || sourceType(play);
    const entry = tally.get(key) || { play, count: 0 };
    entry.count += 1;
    tally.set(key, entry);
  }

  const { play } = [...tally.values()].sort((a, b) => b.count - a.count)[0];
  const type = sourceType(play);

  return {
    type,
    name: type === "collection" ? "Liked Songs" : play.contextName || null,
  };
}

/**
 * Spotify's recently-played list doesn't say what a playlist, album or
 * artist is called. Look up the ones these plays came from and save the
 * name on every play from it, so each is only looked up once. Spotify hides
 * its own playlists from newer apps; those are saved as "" and stay unnamed.
 */
async function nameContexts(userId, plays) {
  const pending = new Map();

  for (const play of plays) {
    if (
      play.contextName == null &&
      play.contextUri &&
      play.contextId &&
      NAME_PATHS[play.contextType]
    ) {
      pending.set(play.contextUri, play);
    }
  }

  if (pending.size === 0) {
    return;
  }

  const user = await User.findById(userId).select(
    "+spotify.accessToken +spotify.refreshToken",
  );

  if (!user?.spotify?.refreshToken) {
    return;
  }

  const accessToken = await getAccessToken(user);

  const found = await Promise.all(
    [...pending.values()].slice(0, MAX_NAME_LOOKUPS).map(async (play) => {
      try {
        const response = await axios.get(
          `${SPOTIFY_API}/${NAME_PATHS[play.contextType]}/${encodeURIComponent(play.contextId)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            params: play.contextType === "playlist" ? { fields: "name" } : {},
            timeout: 5000,
          },
        );

        return [play.contextUri, response.data?.name || ""];
      } catch (err) {
        // Gone or hidden from this app: remember that. Anything else
        // (rate limit, network) is tried again next time.
        const status = err.response?.status;
        return [400, 403, 404].includes(status) ? [play.contextUri, ""] : null;
      }
    }),
  );

  const names = new Map(found.filter(Boolean));

  await Promise.all(
    [...names].map(([contextUri, contextName]) =>
      ListeningHistory.updateMany(
        { userId, contextUri },
        { $set: { contextName } },
      ),
    ),
  );

  for (const play of plays) {
    if (names.has(play.contextUri)) {
      play.contextName = names.get(play.contextUri);
    }
  }
}

/** What the user played and wrote on an earlier day. */
async function memoryOf(userId, date, timeZone) {
  const playedAt = {
    $gte: startOfDay(date, timeZone),
    $lt: startOfDay(addDays(date, 1), timeZone),
  };

  const [totals, top, day, note] = await Promise.all([
    ListeningHistory.aggregate([
      { $match: { userId, playedAt } },
      {
        $group: {
          _id: null,
          plays: { $sum: 1 },
          listeningMs: { $sum: "$durationMs" },
        },
      },
    ]),

    ListeningHistory.aggregate([
      { $match: { userId, playedAt } },
      {
        $group: {
          _id: {
            $ifNull: [
              "$spotifyTrackId",
              { $ifNull: ["$youtubeVideoId", "$trackName"] },
            ],
          },
          source: { $first: "$source" },
          trackName: { $first: "$trackName" },
          artistName: { $first: "$artistName" },
          albumImage: { $first: "$albumImage" },
          url: { $first: { $ifNull: ["$spotifyUrl", "$youtubeUrl"] } },
          plays: { $sum: 1 },
          firstAt: { $min: "$playedAt" },
        },
      },
      { $sort: { plays: -1, firstAt: 1 } },
      { $limit: 1 },
    ]),

    JournalDay.findOne({ userId, date }).lean(),

    JournalNote.findOne({ userId, startedAt: playedAt, note: { $ne: "" } })
      .sort({ startedAt: 1 })
      .lean(),
  ]);

  const track = top[0];

  return {
    date,
    plays: totals[0]?.plays || 0,
    listeningMs: totals[0]?.listeningMs || 0,
    topTrack: track
      ? {
          source: track.source || "spotify",
          trackName: track.trackName,
          artistName: track.artistName,
          albumImage: track.albumImage || null,
          url: track.url || null,
          plays: track.plays,
        }
      : null,
    title: day?.title || "",
    note: note?.note || "",
  };
}

/* ---------- Routes ---------- */

/**
 * GET /api/journal?date=2026-12-07&end=2026-12-07&tz=Europe/London
 *
 * One day of the journal: its listening sessions with the user's notes,
 * where the songs came from, and how many were first listens. Also totals
 * for the 7 days ending at `end` (which must include `date`), and what the
 * user played a week, a month and a year before `date`.
 */
router.get("/", async (req, res) => {
  const { date, tz } = req.query;
  const end = req.query.end || date;

  if (!isValidDate(date) || !isValidDate(end)) {
    return res
      .status(400)
      .json({ error: "date and end must be dates like 2026-12-07" });
  }

  if (!isValidTimeZone(tz)) {
    return res
      .status(400)
      .json({ error: "tz must be a time zone like Europe/London" });
  }

  const weekStart = addDays(end, -6);

  if (date < weekStart || date > end) {
    return res
      .status(400)
      .json({ error: "date must be one of the 7 days ending at end" });
  }

  const userId = new mongoose.Types.ObjectId(req.userId);
  const dayStart = startOfDay(date, tz);
  const dayEnd = startOfDay(addDays(date, 1), tz);

  try {
    const [user, earliest, weekPlays, day, notes] = await Promise.all([
      User.findById(userId).select("+spotify.refreshToken").lean(),

      ListeningHistory.findOne({ userId })
        .sort({ playedAt: 1 })
        .select("playedAt")
        .lean(),

      ListeningHistory.find({
        userId,
        playedAt: {
          $gte: startOfDay(weekStart, tz),
          $lt: startOfDay(addDays(end, 1), tz),
        },
      })
        .sort({ playedAt: 1 })
        .lean(),

      JournalDay.findOne({ userId, date }).lean(),

      JournalNote.find({ userId, startedAt: { $gte: dayStart, $lt: dayEnd } })
        .sort({ startedAt: 1 })
        .lean(),
    ]);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const firsts = await firstPlays(userId, weekPlays);
    const localDay = dayFormatter(tz);

    const week = Array.from({ length: 7 }, (_, i) => ({
      date: addDays(weekStart, i),
      plays: 0,
      listeningMs: 0,
      firstListens: 0,
    }));
    const weekByDate = new Map(week.map((entry) => [entry.date, entry]));
    const dayPlays = [];

    for (const play of weekPlays) {
      const entry = weekByDate.get(localDay(play.playedAt));

      if (!entry) continue;

      entry.plays += 1;
      entry.listeningMs += play.durationMs || 0;
      if (isFirstListen(play, firsts)) entry.firstListens += 1;
      if (entry.date === date) dayPlays.push(play);
    }

    // Names make the sessions readable, but the journal works without them.
    await nameContexts(userId, dayPlays).catch((err) => {
      console.error("Journal context names:", err.message);
    });

    const sessions = splitSessions(dayPlays).map((plays) => {
      const startedAt = plays[0].playedAt;
      const endedAt = plays[plays.length - 1].playedAt;
      // A note keeps the time it was written against, even if earlier plays
      // have since joined the session.
      const written = notes.find(
        (n) => n.startedAt >= startedAt && n.startedAt <= endedAt,
      );
      const items = plays.map((play) => toPlay(play, firsts));

      return {
        id: (written?.startedAt || startedAt).toISOString(),
        startedAt,
        endedAt,
        listeningMs: items.reduce((sum, play) => sum + play.durationMs, 0),
        firstListens: items.filter((play) => play.firstListen).length,
        context: sessionContext(plays),
        note: written?.note || "",
        mood: written?.mood || "",
        place: written?.place || "",
        plays: items,
      };
    });

    const sources = new Map();
    for (const play of dayPlays) {
      const type = sourceType(play);
      sources.set(type, (sources.get(type) || 0) + 1);
    }

    const [weekAgo, monthAgo, yearAgo] = await Promise.all(
      [addDays(date, -7), addMonths(date, -1), addMonths(date, -12)].map(
        (earlier) => memoryOf(userId, earlier, tz),
      ),
    );

    const totals = weekByDate.get(date);

    res.json({
      date,
      end,
      timeZone: tz,
      spotifyConnected: !!user.spotify?.refreshToken,
      historyStartsAt: earliest?.playedAt || null,
      week,
      day: {
        title: day?.title || "",
        plays: totals.plays,
        listeningMs: totals.listeningMs,
        firstListens: totals.firstListens,
        sessions,
        sources: [...sources]
          .map(([type, plays]) => ({ type, plays }))
          .sort((a, b) => b.plays - a.plays),
      },
      onThisDay: { week: weekAgo, month: monthAgo, year: yearAgo },
    });
  } catch (err) {
    console.error("Journal error:", err);
    res.status(500).json({ error: "Failed to load your journal" });
  }
});

/**
 * PUT /api/journal/days/:date   { title }
 *
 * Names a day.
 */
router.put("/days/:date", async (req, res) => {
  const { date } = req.params;
  const { title } = req.body || {};

  if (!isValidDate(date)) {
    return res.status(400).json({ error: "The date must look like 2026-12-07" });
  }

  if (typeof title !== "string") {
    return res.status(400).json({ error: "title must be text" });
  }

  try {
    const clean = title.trim().slice(0, 120);

    await JournalDay.updateOne(
      { userId: req.userId, date },
      { $set: { title: clean } },
      { upsert: true },
    );

    res.json({ date, title: clean });
  } catch (err) {
    console.error("Journal title error:", err);
    res.status(500).json({ error: "Failed to save the title" });
  }
});

/**
 * PUT /api/journal/sessions/:startedAt   { note?, mood?, place? }
 *
 * Saves what the user wrote about the session that starts at that play.
 * Only the fields sent are changed; "" clears one.
 */
router.put("/sessions/:startedAt", async (req, res) => {
  const startedAt = new Date(req.params.startedAt);
  const { note, mood, place } = req.body || {};
  const changes = {};

  if (Number.isNaN(startedAt.getTime())) {
    return res.status(400).json({ error: "The session time isn't a date" });
  }

  if (note !== undefined) {
    if (typeof note !== "string") {
      return res.status(400).json({ error: "note must be text" });
    }
    changes.note = note.slice(0, 2000);
  }

  if (mood !== undefined) {
    if (mood !== "" && !MOODS.includes(mood)) {
      return res
        .status(400)
        .json({ error: `mood must be one of ${MOODS.join(", ")}` });
    }
    changes.mood = mood;
  }

  if (place !== undefined) {
    if (place !== "" && !PLACES.includes(place)) {
      return res
        .status(400)
        .json({ error: `place must be one of ${PLACES.join(", ")}` });
    }
    changes.place = place;
  }

  if (Object.keys(changes).length === 0) {
    return res.status(400).json({ error: "Send a note, mood or place" });
  }

  try {
    const played = await ListeningHistory.exists({
      userId: req.userId,
      playedAt: startedAt,
    });

    if (!played) {
      return res
        .status(404)
        .json({ error: "There's no listening session at that time" });
    }

    const saved = await JournalNote.findOneAndUpdate(
      { userId: req.userId, startedAt },
      { $set: changes },
      { upsert: true, returnDocument: "after", runValidators: true },
    ).lean();

    res.json({
      id: saved.startedAt.toISOString(),
      note: saved.note,
      mood: saved.mood,
      place: saved.place,
    });
  } catch (err) {
    console.error("Journal note error:", err);
    res.status(500).json({ error: "Failed to save the note" });
  }
});

module.exports = router;
