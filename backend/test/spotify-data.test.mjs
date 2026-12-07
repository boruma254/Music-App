import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  app,
  axios,
  clearTestDb,
  connectTestDb,
  createUser,
  disconnectTestDb,
  models,
  request,
  signIn,
} from "./helpers.mjs";

const { JournalNote } = createRequire(import.meta.url)("../models/journal");
const { ListeningHistory, User } = models;

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectTestDb);

const HOUR = 60 * 60 * 1000;

/** A user connected to Spotify, with two Spotify plays and one YouTube play. */
async function connectedListener(email = "listener@example.com") {
  const account = await createUser({
    email,
    spotify: {
      accessToken: "old-access-token",
      refreshToken: "refresh-token-1",
      // Expired, so the next sync has to refresh it.
      expiresAt: new Date(Date.now() - HOUR),
      connectedAt: new Date(Date.now() - 48 * HOUR),
    },
  });
  const userId = account.user._id;
  const spotifyPlay = (n) => ({
    userId,
    source: "spotify",
    spotifyTrackId: `track-${n}`,
    trackName: `Song ${n}`,
    artistName: "Artist",
    albumName: "Album",
    playedAt: new Date(Date.now() - n * HOUR),
  });

  await ListeningHistory.create([
    spotifyPlay(1),
    spotifyPlay(2),
    {
      userId,
      source: "youtube",
      youtubeVideoId: "aaaaaaaaaaa",
      trackName: "A video",
      artistName: "Channel",
      playedAt: new Date(Date.now() - 3 * HOUR),
    },
  ]);
  await JournalNote.create({
    userId,
    startedAt: new Date(Date.now() - 2 * HOUR),
    note: "Rainy afternoon",
  });

  return { ...account, userId };
}

const playsBySource = async (userId) => {
  const plays = await ListeningHistory.find({ userId }).lean();
  return {
    spotify: plays.filter((p) => p.source === "spotify").length,
    youtube: plays.filter((p) => p.source === "youtube").length,
  };
};

const storedConnection = async (userId) =>
  (await User.findById(userId).select("+spotify.accessToken +spotify.refreshToken").lean())
    .spotify;

/** What Spotify's token endpoint answers for a revoked refresh token. */
const invalidGrant = () =>
  Object.assign(new Error("Request failed with status code 400"), {
    response: { status: 400, data: { error: "invalid_grant", error_description: "Refresh token revoked" } },
  });

describe("disconnecting Spotify", () => {
  it("deletes the user's Spotify plays and tokens at once", async () => {
    const listener = await connectedListener();
    const other = await connectedListener("other@example.com");

    const res = await request(app)
      .post("/api/spotify/disconnect")
      .set("Authorization", `Bearer ${await signIn(listener)}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, deletedPlays: 2 });
    expect(await storedConnection(listener.userId)).toBeUndefined();
    expect(await playsBySource(listener.userId)).toEqual({ spotify: 0, youtube: 1 });
    expect(await JournalNote.countDocuments({ userId: listener.userId })).toBe(1);

    // Nobody else's data is touched.
    expect(await playsBySource(other.userId)).toEqual({ spotify: 2, youtube: 1 });
    expect((await storedConnection(other.userId)).refreshToken).toBe("refresh-token-1");
  });

  it("needs a session", async () => {
    const listener = await connectedListener();

    const res = await request(app).post("/api/spotify/disconnect");

    expect(res.status).toBe(401);
    expect(await playsBySource(listener.userId)).toEqual({ spotify: 2, youtube: 1 });
  });
});

describe("revoking access in Spotify", () => {
  const sync = async (listener) =>
    request(app)
      .post("/api/spotify/sync")
      .set("Authorization", `Bearer ${await signIn(listener)}`)
      .send({});

  it("deletes the Spotify plays and tokens at the next sync", async () => {
    const listener = await connectedListener();
    const refresh = vi.spyOn(axios, "post").mockRejectedValue(invalidGrant());
    const fetchPlays = vi.spyOn(axios, "get");

    const res = await sync(listener);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchPlays).not.toHaveBeenCalled();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("not_connected");
    expect(await playsBySource(listener.userId)).toEqual({ spotify: 0, youtube: 1 });
    expect(await JournalNote.countDocuments({ userId: listener.userId })).toBe(1);

    const connection = await storedConnection(listener.userId);
    expect(connection).toEqual({ lastSyncError: expect.stringMatching(/access was removed/) });
  });

  it("keeps everything when another request replaced the token first", async () => {
    const listener = await connectedListener();
    // Another refresh finished first and Spotify issued a new refresh
    // token, so this request's old one is refused.
    vi.spyOn(axios, "post").mockImplementation(async () => {
      await User.updateOne(
        { _id: listener.userId },
        { $set: { "spotify.refreshToken": "refresh-token-2" } },
      );
      throw invalidGrant();
    });

    const res = await sync(listener);

    expect(res.status).toBe(503);
    expect(res.body.code).toBe("retry");
    expect(await playsBySource(listener.userId)).toEqual({ spotify: 2, youtube: 1 });
    expect((await storedConnection(listener.userId)).refreshToken).toBe("refresh-token-2");
  });

  it("keeps everything when Spotify fails for another reason", async () => {
    const listener = await connectedListener();
    vi.spyOn(axios, "post").mockRejectedValue(
      Object.assign(new Error("Request failed with status code 503"), {
        response: { status: 503, data: { error: "server_error" } },
      }),
    );

    const res = await sync(listener);

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await playsBySource(listener.userId)).toEqual({ spotify: 2, youtube: 1 });
    expect((await storedConnection(listener.userId)).refreshToken).toBe("refresh-token-1");
  });
});
