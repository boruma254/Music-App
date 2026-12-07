const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env.local"),
  override: true,
});

console.log("MongoDB URI loaded:", !!process.env.MONGODB_URI);
console.log("Spotify Client ID loaded:", !!process.env.SPOTIFY_CLIENT_ID);
console.log("Spotify Client Secret loaded:", !!process.env.SPOTIFY_CLIENT_SECRET);

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const connectDB = require("./db");
const mongoose = require("mongoose");
const { User, Playlist, Track, Album, Artist } = require("./models");
const {
  createSession,
  destroySession,
  requireAuth,
  optionalAuth,
} = require("./middleware/auth");
const {
  createAttemptLimiter,
  tooManyAttempts,
} = require("./middleware/rateLimit");
const spotifyRoutes = require("./routes/spotify");
const historyRoutes = require("./routes/history");
const journalRoutes = require("./routes/journal");
const { startScheduledSync } = require("./services/historySync");

const app = express();
const PORT = process.env.PORT || 3001;

// Railway puts one proxy in front of the app; trust it so req.ip is the
// visitor's address (used for login rate limits), not the proxy's.
app.set("trust proxy", 1);

// Middleware
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "https://music-app-swart-three.vercel.app",
      "https://music-app-production-46c1.up.railway.app",
    ],
    credentials: true,
  }),
);
app.use(express.json());

// ===== DATABASE CONNECTION =====
connectDB()
  .then(() => {
    console.log("✅ MongoDB connection successful");
    startScheduledSync();
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err);
    process.exit(1);
  });

// ===== AUTH ROUTES WITH DATABASE =====

const MIN_PASSWORD_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Failed logins per IP and per account, and sign-ups per IP.
const loginFailuresByIp = createAttemptLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
});
const loginFailuresByEmail = createAttemptLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
});
const signupsByIp = createAttemptLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
});

// Only plain strings reach the database, so a body like
// { "email": { "$gt": "" } } can't turn into a query operator.
const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
});

// Register new user and sign them in
app.post("/api/auth/register", async (req, res) => {
  try {
    const { password } = req.body;
    const email = normalizeEmail(req.body.email);
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

    // Validation
    if (!email || typeof password !== "string" || !password || !name) {
      return res
        .status(400)
        .json({ error: "Email, password, and name required" });
    }

    if (!EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address" });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    if (name.length > 80) {
      return res.status(400).json({ error: "Name is too long" });
    }

    const wait = signupsByIp.blockedFor(req.ip);
    if (wait) {
      return tooManyAttempts(res, wait);
    }
    signupsByIp.record(req.ip);

    // Check if user exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: "Email already exists" });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const user = new User({
      email,
      name,
      password: hashedPassword,
    });

    await user.save();

    res.status(201).json({
      success: true,
      token: await createSession(user._id, req),
      user: publicUser(user),
    });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ error: "Registration failed" });
  }
});

// Login user
app.post("/api/auth/login", async (req, res) => {
  try {
    const { password } = req.body;
    const email = normalizeEmail(req.body.email);

    // Validation
    if (!email || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Email and password required" });
    }

    const ipKey = req.ip;
    const emailKey = email;
    const wait = Math.max(
      loginFailuresByIp.blockedFor(ipKey),
      loginFailuresByEmail.blockedFor(emailKey),
    );
    if (wait) {
      return tooManyAttempts(res, wait);
    }

    const user = await User.findOne({ email }).select("+password");
    const isPasswordCorrect =
      !!user && (await bcrypt.compare(password, user.password));

    if (!isPasswordCorrect) {
      loginFailuresByIp.record(ipKey);
      loginFailuresByEmail.record(emailKey);
      return res.status(401).json({ error: "Invalid credentials" });
    }

    loginFailuresByEmail.reset(emailKey);

    res.json({
      success: true,
      token: await createSession(user._id, req),
      user: publicUser(user),
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Login failed" });
  }
});

// Ends this browser's session
app.post("/api/auth/logout", async (req, res) => {
  try {
    await destroySession(req);
    res.json({ success: true, message: "Logged out" });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ error: "Logout failed" });
  }
});

// The signed-in user, or 401 if the session is missing or expired
app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(401).json({
        error: "Please log in first.",
        code: "unauthenticated",
      });
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.error("Me error:", err);
    res.status(500).json({ error: "Failed to load account" });
  }
});

// ===== PLAYLIST ROUTES =====
// Playlists belong to the signed-in user (req.userId from the session).
// A userId sent by the browser is ignored.

const MAX_IMPORT_TRACKS = 1000;

// Get all playlists for the signed-in user
app.get("/api/playlists", requireAuth, async (req, res) => {
  try {
    const playlists = await Playlist.find({ userId: req.userId }).populate(
      "trackIds",
    );
    res.json(playlists);
  } catch (err) {
    console.error("Playlists error:", err);
    res.status(500).json({ error: "Failed to fetch playlists" });
  }
});

// Get playlist by ID: the owner's own, or anyone's public playlist
app.get("/api/playlists/:id", optionalAuth, async (req, res) => {
  try {
    const playlist = mongoose.isValidObjectId(req.params.id)
      ? await Playlist.findById(req.params.id).populate("trackIds")
      : null;

    const visible =
      playlist &&
      (playlist.isPublic || String(playlist.userId) === req.userId);

    // 404 rather than 403, so private playlist IDs can't be probed.
    if (!visible) {
      return res.status(404).json({ error: "Playlist not found" });
    }
    res.json(playlist);
  } catch (err) {
    console.error("Playlist error:", err);
    res.status(500).json({ error: "Failed to fetch playlist" });
  }
});

// Create new playlist
app.post("/api/playlists", requireAuth, async (req, res) => {
  try {
    const { name, description, isPublic } = req.body;

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "name required" });
    }

    const playlist = new Playlist({
      name: name.trim(),
      description: typeof description === "string" ? description : "",
      userId: req.userId,
      trackIds: [],
      isPublic: isPublic === true,
    });

    await playlist.save();
    res.status(201).json(playlist);
  } catch (err) {
    console.error("Create playlist error:", err);
    res.status(500).json({ error: "Failed to create playlist" });
  }
});

// Add track to one of the signed-in user's playlists
app.post("/api/playlists/:id/tracks", requireAuth, async (req, res) => {
  try {
    const { trackId } = req.body;
    if (!mongoose.isValidObjectId(trackId)) {
      return res.status(400).json({ error: "trackId required" });
    }

    if (!(await Track.exists({ _id: trackId }))) {
      return res.status(404).json({ error: "Track not found" });
    }

    const playlist = mongoose.isValidObjectId(req.params.id)
      ? await Playlist.findOneAndUpdate(
          { _id: req.params.id, userId: req.userId },
          { $push: { trackIds: trackId } },
          { returnDocument: "after" },
        ).populate("trackIds")
      : null;

    if (!playlist) {
      return res.status(404).json({ error: "Playlist not found" });
    }

    res.json(playlist);
  } catch (err) {
    console.error("Add track error:", err);
    res.status(500).json({ error: "Failed to add track" });
  }
});

// Import an external playlist (creates tracks if needed)
app.post("/api/playlists/import", requireAuth, async (req, res) => {
  try {
    const {
      name,
      description,
      tracks: externalTracks = [],
      isPublic,
    } = req.body;
    const userId = req.userId;

    if (typeof name !== "string" || !name || !Array.isArray(externalTracks)) {
      return res.status(400).json({ error: "name and tracks[] required" });
    }

    if (externalTracks.length > MAX_IMPORT_TRACKS) {
      return res.status(400).json({
        error: `A playlist can have at most ${MAX_IMPORT_TRACKS} tracks to import.`,
      });
    }

    // Create or find tracks
    const createdTrackIds = [];
    for (const t of externalTracks) {
      // Required fields for each track: title, artist, url
      if (!t.title || !t.artist || !t.url) continue;

      // Try to find existing track by exact url
      let track = await Track.findOne({ url: t.url });
      if (!track) {
        track = new Track({
          title: t.title,
          artist: t.artist,
          // Track.album is required, and Mongoose rejects "" for required strings
          album: t.album || "Unknown Album",
          duration: t.duration || 0,
          url: t.url,
          previewUrl: t.previewUrl || "",
          image: t.image || "",
          genre: t.genre || "",
        });
        await track.save();
      }
      createdTrackIds.push(track._id);
    }

    if (createdTrackIds.length === 0) {
      return res.status(400).json({
        error: "None of the tracks had a title, artist and URL, so nothing was imported.",
      });
    }

    // Create playlist
    const playlist = new Playlist({
      name,
      description: description || "",
      userId,
      trackIds: createdTrackIds,
      isPublic: isPublic || false,
    });

    await playlist.save();
    const populated = await Playlist.findById(playlist._id).populate(
      "trackIds",
    );
    res.status(201).json(populated);
  } catch (err) {
    console.error("Import playlist error:", err);
    res.status(500).json({ error: "Failed to import playlist" });
  }
});

// ===== TRACK ROUTES =====

// Get all tracks
app.get("/api/tracks", async (req, res) => {
  try {
    const tracks = await Track.find().limit(50);
    res.json(tracks);
  } catch (err) {
    console.error("Tracks error:", err);
    res.status(500).json({ error: "Failed to fetch tracks" });
  }
});

// Get track by ID
app.get("/api/tracks/:id", async (req, res) => {
  try {
    const track = await Track.findById(req.params.id);
    if (!track) {
      return res.status(404).json({ error: "Track not found" });
    }
    res.json(track);
  } catch (err) {
    console.error("Track error:", err);
    res.status(500).json({ error: "Failed to fetch track" });
  }
});

// ===== ALBUM ROUTES =====

// Get all albums
app.get("/api/albums", async (req, res) => {
  try {
    const albums = await Album.find().limit(50);
    res.json(albums);
  } catch (err) {
    console.error("Albums error:", err);
    res.status(500).json({ error: "Failed to fetch albums" });
  }
});

// ===== ARTIST ROUTES =====

// Get all artists
app.get("/api/artists", async (req, res) => {
  try {
    const artists = await Artist.find().limit(50);
    res.json(artists);
  } catch (err) {
    console.error("Artists error:", err);
    res.status(500).json({ error: "Failed to fetch artists" });
  }
});

// ===== SPOTIFY API ROUTES =====

app.use("/api/spotify", spotifyRoutes);

// ===== LISTENING HISTORY ROUTES =====

app.use("/api/history", historyRoutes);

// ===== LISTENING JOURNAL ROUTES =====

app.use("/api/journal", journalRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    database: "MongoDB",
    endpoints: {
      auth: {
        register: "POST /api/auth/register",
        login: "POST /api/auth/login",
        logout: "POST /api/auth/logout",
      },
      playlists: "GET /api/playlists",
      tracks: "GET /api/tracks",
      albums: "GET /api/albums",
      artists: "GET /api/artists",
    },
  });
});

app.listen(PORT, () => {
  console.log(`🎵 Backend server running on http://localhost:${PORT}`);
  console.log(`\n📋 Available endpoints:`);
  console.log(`   Auth:`);
  console.log(
    `     POST http://localhost:${PORT}/api/auth/register (email, password, name)`,
  );
  console.log(
    `     POST http://localhost:${PORT}/api/auth/login (email, password)`,
  );
  console.log(`     POST http://localhost:${PORT}/api/auth/logout`);
  console.log(`     GET http://localhost:${PORT}/api/auth/me`);
  console.log(`   Data (🔒 = needs "Authorization: Bearer <token>"):`);
  console.log(`     GET http://localhost:${PORT}/api/playlists 🔒`);
  console.log(`     GET http://localhost:${PORT}/api/tracks`);
  console.log(`     GET http://localhost:${PORT}/api/albums`);
  console.log(`     GET http://localhost:${PORT}/api/artists`);
  console.log(`   Spotify:`);
  console.log(`     GET http://localhost:${PORT}/api/spotify/auth-url`);
  console.log(`     POST http://localhost:${PORT}/api/spotify/callback`);
  console.log(`     GET http://localhost:${PORT}/api/spotify/playlists`);
  console.log(`     POST http://localhost:${PORT}/api/spotify/sync 🔒`);
  console.log(`   History:`);
  console.log(`     GET http://localhost:${PORT}/api/history 🔒`);
  console.log(`     GET http://localhost:${PORT}/api/history/summary 🔒`);
  console.log(`   Journal:`);
  console.log(`     GET http://localhost:${PORT}/api/journal?date=&end=&tz= 🔒`);
  console.log(`     PUT http://localhost:${PORT}/api/journal/days/:date 🔒`);
  console.log(`     PUT http://localhost:${PORT}/api/journal/sessions/:startedAt 🔒`);

  // Check Spotify configuration
  if (process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET) {
    console.log(`\n✅ Spotify API configured`);
  } else {
    console.log(`\n⚠️  Spotify API not configured`);
    console.log(
      `   Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to .env.local`,
    );
  }

  console.log(`\n💡 MongoDB is enabled. To seed database: npm run seed`);
});
