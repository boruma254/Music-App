const { User, ListeningHistory } = require("../models");
const SpotifyService = require("./spotifyService");

// Spotify only returns a user's last 50 plays (roughly 3 hours of listening),
// so sync often enough that nothing falls off the end between runs.
const SYNC_INTERVAL_MS = 30 * 60 * 1000;

// Skip a sync the user triggers by opening the app if one ran this recently.
const MIN_SYNC_GAP_MS = 60 * 1000;

// Refresh access tokens a minute before Spotify expires them.
const EXPIRY_MARGIN_MS = 60 * 1000;

const TOKEN_FIELDS = "+spotify.accessToken +spotify.refreshToken";

// Token refresh and recently-played don't use the redirect URI.
const spotifyService = new SpotifyService(
  process.env.SPOTIFY_CLIENT_ID,
  process.env.SPOTIFY_CLIENT_SECRET,
);

class SyncError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function describeError(err) {
  return (
    err.response?.data?.error_description ||
    err.response?.data?.error?.message ||
    err.message ||
    "Spotify sync failed"
  );
}

async function saveSpotifyTokens(userId, tokens, { connectedAt } = {}) {
  const set = {
    "spotify.accessToken": tokens.accessToken,
    "spotify.expiresAt": new Date(
      Date.now() + (tokens.expiresIn || 3600) * 1000,
    ),
  };

  // Spotify doesn't always send a new refresh token; keep the old one then.
  if (tokens.refreshToken) {
    set["spotify.refreshToken"] = tokens.refreshToken;
  }

  if (connectedAt) {
    set["spotify.connectedAt"] = connectedAt;
  }

  await User.updateOne(
    { _id: userId },
    { $set: set, $unset: { "spotify.lastSyncError": "" } },
  );
}

// One sync per user at a time: the scheduler and an app open can overlap.
const syncsInFlight = new Map();

// Spotify's Developer Policy: when a user disconnects, or removes the app's
// access in Spotify, the data the app got from their account must go. That
// is the connection with its tokens and every play synced from Spotify.
// YouTube plays and what the user wrote in the journal are theirs and stay.

const deleteSpotifyPlays = async (userId) =>
  (await ListeningHistory.deleteMany({ userId, source: "spotify" }))
    .deletedCount;

/** Disconnects Spotify and deletes the plays synced from it. */
async function disconnectSpotify(userId) {
  await User.updateOne({ _id: userId }, { $unset: { spotify: "" } });

  // A sync that read the tokens before they went could still be saving
  // plays; let it finish so its plays are deleted too.
  await syncsInFlight.get(String(userId))?.catch(() => {});

  return { deletedPlays: await deleteSpotifyPlays(userId) };
}

const ACCESS_REMOVED =
  "Spotify access was removed, so the plays synced from Spotify were deleted. Connect Spotify again in Settings.";

/**
 * Spotify rejected `refreshToken` (invalid_grant): the user removed the
 * app's access. Forget the connection and delete the plays, unless the
 * stored token has changed since it was read. Then another request has
 * refreshed first and Spotify replaced the token: nothing was revoked.
 */
async function forgetRevokedAccess(userId, refreshToken) {
  const { modifiedCount } = await User.updateOne(
    { _id: userId, "spotify.refreshToken": refreshToken },
    // Replaces the whole connection, tokens included, with the reason.
    { $set: { spotify: { lastSyncError: ACCESS_REMOVED } } },
  );

  if (modifiedCount === 0) {
    throw new SyncError(
      "Spotify sync was interrupted. Please try again.",
      503,
      "retry",
    );
  }

  await deleteSpotifyPlays(userId);
  throw new SyncError(ACCESS_REMOVED, 409, "not_connected");
}

async function getAccessToken(user, { forceRefresh = false } = {}) {
  const spotify = user.spotify || {};

  const stillValid =
    spotify.accessToken &&
    spotify.expiresAt &&
    spotify.expiresAt.getTime() - EXPIRY_MARGIN_MS > Date.now();

  if (stillValid && !forceRefresh) {
    return spotify.accessToken;
  }

  if (!spotify.refreshToken) {
    throw new SyncError(
      "Spotify is not connected.",
      409,
      "not_connected",
    );
  }

  let tokens;

  try {
    tokens = await spotifyService.refreshAccessToken(spotify.refreshToken);
  } catch (err) {
    if (err.response?.data?.error === "invalid_grant") {
      await forgetRevokedAccess(user._id, spotify.refreshToken);
    }
    throw err;
  }

  await saveSpotifyTokens(user._id, tokens);

  user.spotify.accessToken = tokens.accessToken;
  user.spotify.refreshToken = tokens.refreshToken;

  return tokens.accessToken;
}

async function fetchRecentlyPlayed(user) {
  const accessToken = await getAccessToken(user);

  try {
    return await spotifyService.getRecentlyPlayed(accessToken, 50);
  } catch (err) {
    // The stored token can be rejected before its expiry time; refresh once.
    if (err.response?.status !== 401) {
      throw err;
    }

    const freshToken = await getAccessToken(user, { forceRefresh: true });

    return spotifyService.getRecentlyPlayed(freshToken, 50);
  }
}

async function saveRecentlyPlayed(userId, items) {
  const operations = [];

  for (const item of items) {
    const track = item.track;
    const playedAt = item.playedAt ? new Date(item.playedAt) : null;

    if (!track?.id || !playedAt || Number.isNaN(playedAt.getTime())) {
      continue;
    }

    const contextUri = item.context?.uri || null;
    const artists = (track.artists || []).map((artist) => artist.name);

    operations.push({
      updateOne: {
        filter: { userId, spotifyTrackId: track.id, playedAt },
        update: {
          $setOnInsert: {
            source: "spotify",
            trackName: track.name || "Unknown Track",
            artistName: artists.join(", ") || "Unknown Artist",
            artists,
            artistId: track.artists?.[0]?.id || null,
            albumName: track.album?.name || "Unknown Album",
            albumId: track.album?.id || null,
            albumImage: track.album?.image || null,
            durationMs: track.durationMs || 0,
            contextType: item.context?.type || null,
            contextUri,
            // "spotify:playlist:<id>" -> "<id>"
            contextId: contextUri ? contextUri.split(":").pop() : null,
            // recently-played doesn't name the playlist; filled in later.
            contextName: null,
            spotifyUrl: track.spotifyUrl || null,
            spotifyUri: track.uri || null,
          },
        },
        upsert: true,
      },
    });
  }

  if (operations.length === 0) {
    return { synced: 0, skipped: items.length };
  }

  const result = await ListeningHistory.bulkWrite(operations, {
    ordered: false,
  });

  return {
    synced: result.upsertedCount,
    skipped: items.length - result.upsertedCount,
  };
}

function connectionStatus(user) {
  const spotify = user.spotify || {};

  return {
    connected: !!spotify.refreshToken,
    connectedAt: spotify.connectedAt || null,
    lastSyncedAt: spotify.lastSyncedAt || null,
    lastSyncError: spotify.lastSyncError || null,
  };
}

async function runSync(userId, legacyTokens) {
  const user = await User.findById(userId).select(TOKEN_FIELDS);

  if (!user) {
    throw new SyncError("User not found.", 404, "user_not_found");
  }

  // Users who connected before tokens were kept on the server only have them
  // in their browser. Take them once so the scheduled sync can run.
  // Only the refresh token is kept: the browser's access token has an unknown
  // expiry, so the first sync gets a fresh one.
  if (!user.spotify?.refreshToken && legacyTokens?.refreshToken) {
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          "spotify.refreshToken": legacyTokens.refreshToken,
          "spotify.connectedAt": new Date(),
        },
      },
    );

    return runSync(userId);
  }

  if (!user.spotify?.refreshToken) {
    throw new SyncError("Spotify is not connected.", 409, "not_connected");
  }

  const lastSyncedAt = user.spotify.lastSyncedAt?.getTime() || 0;

  if (Date.now() - lastSyncedAt < MIN_SYNC_GAP_MS) {
    return {
      synced: 0,
      skipped: 0,
      total: 0,
      upToDate: true,
      spotify: connectionStatus(user),
    };
  }

  try {
    const { items } = await fetchRecentlyPlayed(user);
    const counts = await saveRecentlyPlayed(user._id, items);
    const syncedAt = new Date();

    await User.updateOne(
      { _id: user._id },
      {
        $set: { "spotify.lastSyncedAt": syncedAt },
        $unset: { "spotify.lastSyncError": "" },
      },
    );

    user.spotify.lastSyncedAt = syncedAt;
    user.spotify.lastSyncError = undefined;

    return {
      ...counts,
      total: items.length,
      spotify: connectionStatus(user),
    };
  } catch (err) {
    // Revoked access is handled where the token is refreshed (see
    // forgetRevokedAccess); other SyncErrors carry their own message.
    if (err instanceof SyncError) {
      throw err;
    }

    await User.updateOne(
      { _id: user._id },
      { $set: { "spotify.lastSyncError": describeError(err) } },
    );

    throw err;
  }
}

function syncSpotifyHistory(userId, legacyTokens) {
  const key = String(userId);

  if (!syncsInFlight.has(key)) {
    syncsInFlight.set(
      key,
      runSync(userId, legacyTokens).finally(() => syncsInFlight.delete(key)),
    );
  }

  return syncsInFlight.get(key);
}

let scheduledRunActive = false;

async function syncAllConnectedUsers() {
  if (scheduledRunActive) {
    return;
  }

  scheduledRunActive = true;

  try {
    const users = await User.find({
      "spotify.refreshToken": { $exists: true },
    }).select("_id");

    for (const { _id } of users) {
      try {
        await syncSpotifyHistory(_id);
      } catch (err) {
        console.error(
          `Spotify history sync failed for user ${_id}:`,
          describeError(err),
        );
      }
    }
  } finally {
    scheduledRunActive = false;
  }
}

let syncTimer = null;

function startScheduledSync() {
  if (syncTimer) {
    return;
  }

  if (!process.env.SPOTIFY_CLIENT_ID || !process.env.SPOTIFY_CLIENT_SECRET) {
    console.log("⏸️  Spotify history sync off: Spotify is not configured");
    return;
  }

  const run = () =>
    syncAllConnectedUsers().catch((err) =>
      console.error("Scheduled Spotify sync failed:", describeError(err)),
    );

  run();
  syncTimer = setInterval(run, SYNC_INTERVAL_MS);

  console.log(
    `🔁 Spotify history sync every ${SYNC_INTERVAL_MS / 60000} minutes`,
  );
}

module.exports = {
  SyncError,
  getAccessToken,
  describeError,
  saveSpotifyTokens,
  disconnectSpotify,
  syncSpotifyHistory,
  startScheduledSync,
};
