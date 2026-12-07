const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env.local"),
  override: true,
});

console.log("MongoDB URI loaded:", !!process.env.MONGODB_URI);
console.log("Spotify Client ID loaded:", !!process.env.SPOTIFY_CLIENT_ID);
console.log("Spotify Client Secret loaded:", !!process.env.SPOTIFY_CLIENT_SECRET);

const connectDB = require("./db");
const app = require("./app");
const { startScheduledSync } = require("./services/historySync");

const PORT = process.env.PORT || 3001;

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
