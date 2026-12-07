// Same settings file as server.js, so the seed writes to the database the
// server reads.
require("dotenv").config({
  path: require("path").resolve(__dirname, "../.env.local"),
  override: true,
});
const bcrypt = require("bcryptjs");
const connectDB = require("./db");
const { User, Track, Album, Artist, Playlist } = require("./models");

const seedDatabase = async () => {
  try {
    await connectDB();

    // Clear existing data
    await User.deleteMany({});
    await Track.deleteMany({});
    await Album.deleteMany({});
    await Artist.deleteMany({});
    await Playlist.deleteMany({});

    console.log("🗑️  Cleared existing data");

    // Create artists
    const artists = await Artist.insertMany([
      {
        name: "The Weeknd",
        bio: "Grammy-winning Canadian artist",
        genre: ["R&B", "Hip-Hop", "Pop"],
        followers: 5000000,
      },
      {
        name: "Taylor Swift",
        bio: "American singer-songwriter",
        genre: ["Pop", "Country", "Alternative"],
        followers: 6000000,
      },
      {
        name: "Drake",
        bio: "Canadian rapper and singer",
        genre: ["Hip-Hop", "R&B", "Pop"],
        followers: 4500000,
      },
      {
        name: "Ariana Grande",
        bio: "American pop singer",
        genre: ["Pop", "R&B"],
        followers: 5500000,
      },
      {
        name: "Bad Bunny",
        bio: "Puerto Rican rapper and singer",
        genre: ["Reggaeton", "Trap", "Pop"],
        followers: 4000000,
      },
    ]);

    console.log("✅ Created 5 artists");

    // Create albums
    const albums = await Album.insertMany([
      {
        title: "After Hours",
        artist: "The Weeknd",
        releaseDate: new Date("2020-03-20"),
        genre: "R&B",
      },
      {
        title: "Folklore",
        artist: "Taylor Swift",
        releaseDate: new Date("2020-07-24"),
        genre: "Pop",
      },
      {
        title: "Certified Lover Boy",
        artist: "Drake",
        releaseDate: new Date("2021-09-03"),
        genre: "Hip-Hop",
      },
      {
        title: "Positions",
        artist: "Ariana Grande",
        releaseDate: new Date("2020-10-30"),
        genre: "Pop",
      },
      {
        title: "Un x100to",
        artist: "Bad Bunny",
        releaseDate: new Date("2022-10-10"),
        genre: "Reggaeton",
      },
    ]);

    console.log("✅ Created 5 albums");

    // Create tracks
    // Use public sample MP3 URLs for testing (SoundHelix)
    const tracks = await Track.insertMany([
      {
        title: "Sample Track 1",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 300000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
      {
        title: "Sample Track 2",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 285000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
      {
        title: "Sample Track 3",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 320000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
      {
        title: "Sample Track 4",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 260000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
      {
        title: "Sample Track 5",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 240000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
      {
        title: "Sample Track 6",
        artist: "Sample Artist",
        album: "Sample Album",
        duration: 210000, // ms
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3",
        previewUrl:
          "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3",
        genre: "Instrumental",
        releaseDate: new Date(),
        plays: 0,
      },
    ]);

    console.log("✅ Created 6 tracks");

    // Create users (passwords are hashed, matching what /api/auth/login expects)
    const users = await User.insertMany([
      {
        email: "demo@example.com",
        name: "Demo User",
        password: await bcrypt.hash("demo123", 10),
        favoriteTrackIds: [tracks[0]._id, tracks[1]._id],
      },
      {
        email: "test@example.com",
        name: "Test User",
        password: await bcrypt.hash("test123", 10),
        favoriteTrackIds: [tracks[2]._id, tracks[3]._id],
      },
    ]);

    console.log("✅ Created 2 users");

    // Create playlists
    const playlists = await Playlist.insertMany([
      {
        name: "My Favorites",
        description: "My favorite tracks",
        userId: users[0]._id,
        trackIds: [tracks[0]._id, tracks[1]._id, tracks[4]._id],
        isPublic: true,
      },
      {
        name: "Chill Vibes",
        description: "Relaxing music",
        userId: users[0]._id,
        trackIds: [tracks[1]._id, tracks[5]._id],
        isPublic: false,
      },
      {
        name: "Workout Mix",
        description: "High energy tracks",
        userId: users[1]._id,
        trackIds: [tracks[0]._id, tracks[2]._id, tracks[4]._id],
        isPublic: true,
      },
    ]);

    console.log("✅ Created 3 playlists");

    console.log("\n🎉 Database seeded successfully!");
    console.log(`📊 Total data created:`);
    console.log(`   - Artists: ${artists.length}`);
    console.log(`   - Albums: ${albums.length}`);
    console.log(`   - Tracks: 6`);
    console.log(`   - Users: 2`);
    console.log(`   - Playlists: ${playlists.length}`);

    process.exit(0);
  } catch (err) {
    console.error("❌ Seed error:", err);
    process.exit(1);
  }
};

seedDatabase();
