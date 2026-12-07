
const mongoose = require("mongoose");

// User Schema
const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
    },
    password: {
      type: String,
      required: true,
    },
    favoritePlaylistIds: [String],
    favoriteTrackIds: [String],

    // Spotify connection, kept on the server so listening history can be
    // synced on a schedule even when the user doesn't have the app open.
    // Tokens are never returned by default queries.
    spotify: {
      accessToken: { type: String, select: false },
      refreshToken: { type: String, select: false },
      expiresAt: Date,
      connectedAt: Date,
      lastSyncedAt: Date,
      // Set when a sync fails, e.g. the user revoked access in Spotify.
      lastSyncError: String,
      // The one-time `state` sent to Spotify when the user pressed Connect
      // (hashed). The callback must bring it back; see spotifyConnectState.
      pendingStateHash: { type: String, select: false },
      pendingStateExpiresAt: Date,
    },

    // YouTube has no API for watch history; plays come from a Google Takeout
    // file the user uploads (see routes/history.js).
    youtube: {
      lastImportedAt: Date,
    },
  },
  { timestamps: true },
);

// Playlist Schema
const playlistSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    description: String,
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    trackIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Track",
      },
    ],
    image: String,
    isPublic: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

// Track Schema
const trackSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    artist: {
      type: String,
      required: true,
    },
    album: {
      type: String,
      required: true,
    },
    duration: {
      type: Number,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
    previewUrl: String,
    image: String,
    genre: String,
    releaseDate: Date,
    plays: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true },
);

// Album Schema
const albumSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    artist: {
      type: String,
      required: true,
    },
    image: String,
    releaseDate: Date,
    trackIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Track",
      },
    ],
    genre: String,
  },
  { timestamps: true },
);

// Artist Schema
const artistSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
    },
    image: String,
    bio: String,
    genre: [String],
    followers: {
      type: Number,
      default: 0,
    },
    albumIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Album",
      },
    ],
  },
  { timestamps: true },
);

// Listening History Schema
const listeningHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Where the play happened. Spotify plays are synced; YouTube plays are
    // imported from a Google Takeout file and have no album, artist id,
    // context or duration (Takeout doesn't say how long you watched).
    source: {
      type: String,
      enum: ["spotify", "youtube"],
      default: "spotify",
    },

    spotifyTrackId: {
      type: String,
      required: function () {
        return this.source === "spotify";
      },
    },

    trackName: {
      type: String,
      required: true,
    },

    artistName: {
      type: String,
      required: true,
    },

    artistId: String,

    // Each artist on the track, in Spotify's order. artistName joins them.
    artists: [String],

    albumName: {
      type: String,
      required: function () {
        return this.source === "spotify";
      },
    },

    albumId: String,

    albumImage: String,

    durationMs: {
      type: Number,
      default: 0,
    },

    playedAt: {
      type: Date,
      required: true,
      index: true,
    },

    // Spotify tells us what started the playback.
    // This can be a playlist, album, artist, etc.
    contextType: String,

    contextId: String,

    contextUri: String,

    contextName: String,

    spotifyUrl: String,

    spotifyUri: String,

    youtubeVideoId: String,

    // music.youtube.com for YouTube Music plays, www.youtube.com otherwise.
    youtubeUrl: String,
  },
  { timestamps: true },
);

// Prevent the same Spotify listening event from being saved twice. YouTube
// plays have no spotifyTrackId, so for them this is one play per user per
// moment, which is what makes re-importing a Takeout file safe.
listeningHistorySchema.index(
  {
    userId: 1,
    spotifyTrackId: 1,
    playedAt: 1,
  },
  {
    unique: true,
  },
);

// The history screen lists a user's plays newest first.
listeningHistorySchema.index({ userId: 1, playedAt: -1 });

// Counting, finding the latest of and removing a user's imported YouTube plays.
listeningHistorySchema.index({ userId: 1, source: 1, playedAt: -1 });

// Login session. The browser holds a random token; only its SHA-256 hash is
// stored, so a database leak doesn't hand out working sessions.
const sessionSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    userAgent: String,
  },
  { timestamps: true },
);

// MongoDB deletes sessions once they expire.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Models
module.exports = {
  User: mongoose.model("User", userSchema),
  Playlist: mongoose.model("Playlist", playlistSchema),
  Track: mongoose.model("Track", trackSchema),
  Album: mongoose.model("Album", albumSchema),
  Artist: mongoose.model("Artist", artistSchema),
  ListeningHistory: mongoose.model(
    "ListeningHistory",
    listeningHistorySchema,
  ),
  Session: mongoose.model("Session", sessionSchema),
};
