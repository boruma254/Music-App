
const express = require("express");
const router = express.Router();
const SpotifyService = require("../services/spotifyService");
const { requireAuth } = require("../middleware/auth");
const {
  createConnectState,
  consumeConnectState,
} = require("../services/spotifyConnectState");
const {
  SyncError,
  describeError,
  saveSpotifyTokens,
  disconnectSpotify,
  syncSpotifyHistory,
} = require("../services/historySync");

// Initialize Spotify Service
const spotifyService = new SpotifyService(
  process.env.SPOTIFY_CLIENT_ID,
  process.env.SPOTIFY_CLIENT_SECRET,
  process.env.SPOTIFY_REDIRECT_URI ||
    "http://127.0.0.1:3000/",
);

/**
 * GET /api/spotify/auth-url
 *
 * Returns the Spotify OAuth authorization URL, carrying a one-time state
 * tied to the signed-in user.
 */
router.get("/auth-url", requireAuth, async (req, res) => {
  try {
    if (
      !process.env.SPOTIFY_CLIENT_ID ||
      !process.env.SPOTIFY_CLIENT_SECRET
    ) {
      return res.status(500).json({
        error:
          "Spotify credentials not configured. Please set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.local",
      });
    }

    const state = await createConnectState(req.userId);
    const authUrl =
      spotifyService.getAuthorizationUrl(state);

    res.json({
      authUrl,
    });
  } catch (error) {
    console.error(
      "Spotify auth URL error:",
      error.message,
    );

    res.status(500).json({
      error: error.message,
    });
  }
});

// Our 401 means "log in again" to the app, so a Spotify 401 must not be
// passed through as-is on routes that use the app session.
function upstreamStatus(error) {
  const status = error.response?.status;
  if (!status) return 500;
  return status === 401 ? 502 : status;
}

/**
 * POST /api/spotify/callback
 *
 * Exchanges the Spotify authorization code for tokens and links them to the
 * signed-in user. Body: { code, state }, both from Spotify's redirect.
 */
router.post("/callback", requireAuth, async (req, res) => {
  const { code, state } = req.body;

  if (typeof code !== "string" || !code) {
    return res.status(400).json({
      error: "Authorization code required",
    });
  }

  // Check before touching the code: a code from someone else's link would
  // otherwise connect their Spotify account to this user.
  if (!(await consumeConnectState(req.userId, state))) {
    return res.status(400).json({
      error:
        "This Spotify connection didn't start from your Connect button, or it took too long. Please connect again.",
      code: "state_mismatch",
    });
  }

  try {
    const tokens =
      await spotifyService.getAccessToken(code);

    // Keep the tokens so listening history can sync in the background.
    await saveSpotifyTokens(req.userId, tokens, {
      connectedAt: new Date(),
    });

    // The refresh token stays on the server; the browser only gets the
    // short-lived access token for the Spotify screens.
    res.json({
      success: true,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
    });
  } catch (error) {
    console.error(
      "Spotify callback error:",
      error.response?.data || error.message,
    );

    res.status(upstreamStatus(error)).json({
      error: "Failed to authenticate with Spotify",
      details:
        error.response?.data
          ?.error_description ||
        error.message,
    });
  }
});

/**
 * GET /api/spotify/profile
 */
router.get("/profile", async (req, res) => {
  const accessToken =
    req.headers.accesstoken ||
    req.headers.authorization?.replace(
      "Bearer ",
      "",
    );

  if (!accessToken) {
    return res.status(401).json({
      error: "No access token provided",
    });
  }

  try {
    const profile =
      await spotifyService.getCurrentUser(
        accessToken,
      );

    res.json(profile);
  } catch (error) {
    console.error(
      "Spotify profile error:",
      error.response?.data || error.message,
    );

    res.status(
      error.response?.status || 500,
    ).json({
      error:
        error.response?.data?.error?.message ||
        error.message,
    });
  }
});

/**
 * GET /api/spotify/playlists
 */
router.get("/playlists", async (req, res) => {
  const accessToken =
    req.headers.accesstoken ||
    req.headers.authorization?.replace(
      "Bearer ",
      "",
    );

  const limit = req.query.limit || 20;

  if (!accessToken) {
    return res.status(401).json({
      error: "No access token provided",
    });
  }

  try {
    const playlists =
      await spotifyService.getUserPlaylists(
        accessToken,
        Number(limit),
      );

    res.json({
      playlists,
    });
  } catch (error) {
    console.error(
      "Spotify playlists error:",
      error.response?.data || error.message,
    );

    res.status(
      error.response?.status || 500,
    ).json({
      error:
        error.response?.data?.error?.message ||
        error.message,
    });
  }
});

/**
 * GET /api/spotify/playlists/:playlistId/tracks
 */
router.get(
  "/playlists/:playlistId/tracks",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    const { playlistId } = req.params;
    const limit = req.query.limit || 50;

    if (!accessToken) {
      return res.status(401).json({
        error: "No access token provided",
      });
    }

    try {
      const tracks =
        await spotifyService.getPlaylistTracks(
          accessToken,
          playlistId,
          Number(limit),
        );

      res.json({
        tracks,
      });
    } catch (error) {
      console.error(
        "Playlist tracks error:",
        error.response?.data || error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error?.message ||
          error.message,
      });
    }
  },
);

/**
 * GET /api/spotify/recently-played
 *
 * Returns the user's recent Spotify listening history.
 */
router.get(
  "/recently-played",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    if (!accessToken) {
      return res.status(401).json({
        error:
          "No Spotify access token provided",
      });
    }

    try {
      const {
        limit,
        after,
        before,
      } = req.query;

      const result =
        await spotifyService.getRecentlyPlayed(
          accessToken,
          limit ? Number(limit) : 50,
          after ? Number(after) : null,
          before ? Number(before) : null,
        );

      res.json(result);
    } catch (error) {
      console.error(
        "Recently played error:",
        error.response?.data || error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error
            ?.message ||
          error.message ||
          "Failed to get recently played tracks",
      });
    }
  },
);

/**
 * GET /api/spotify/search
 */
router.get("/search", async (req, res) => {
  const accessToken =
    req.headers.accesstoken ||
    req.headers.authorization?.replace(
      "Bearer ",
      "",
    );

  const { query, limit } = req.query;

  if (!accessToken) {
    return res.status(401).json({
      error: "No access token provided",
    });
  }

  if (!query) {
    return res.status(400).json({
      error: "Search query required",
    });
  }

  try {
    const results =
      await spotifyService.search(
        accessToken,
        query,
        Number(limit) || 20,
      );

    res.json(results);
  } catch (error) {
    console.error(
      "Spotify search error:",
      error.response?.data || error.message,
    );

    res.status(
      error.response?.status || 500,
    ).json({
      error:
        error.response?.data?.error?.message ||
        error.message,
    });
  }
});

/**
 * GET /api/spotify/top-tracks
 */
router.get(
  "/top-tracks",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    const limit = req.query.limit || 20;
    const timeRange =
      req.query.timeRange ||
      "medium_term";

    if (!accessToken) {
      return res.status(401).json({
        error: "No access token provided",
      });
    }

    try {
      const tracks =
        await spotifyService.getUserTopTracks(
          accessToken,
          Number(limit),
          timeRange,
        );

      res.json({
        tracks,
      });
    } catch (error) {
      console.error(
        "Top tracks error:",
        error.response?.data || error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error
            ?.message ||
          error.message,
      });
    }
  },
);

/**
 * GET /api/spotify/top-artists
 */
router.get(
  "/top-artists",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    const limit = req.query.limit || 20;
    const timeRange =
      req.query.timeRange ||
      "medium_term";

    if (!accessToken) {
      return res.status(401).json({
        error: "No access token provided",
      });
    }

    try {
      const artists =
        await spotifyService.getUserTopArtists(
          accessToken,
          Number(limit),
          timeRange,
        );

      res.json({
        artists,
      });
    } catch (error) {
      console.error(
        "Top artists error:",
        error.response?.data || error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error
            ?.message ||
          error.message,
      });
    }
  },
);

/**
 * GET /api/spotify/saved-tracks
 */
router.get(
  "/saved-tracks",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    const limit = req.query.limit || 50;

    if (!accessToken) {
      return res.status(401).json({
        error: "No access token provided",
      });
    }

    try {
      const tracks =
        await spotifyService.getUserSavedTracks(
          accessToken,
          Number(limit),
        );

      res.json({
        tracks,
      });
    } catch (error) {
      console.error(
        "Saved tracks error:",
        error.response?.data || error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error
            ?.message ||
          error.message,
      });
    }
  },
);

/**
 * GET /api/spotify/artists/:artistId/top-tracks
 */
router.get(
  "/artists/:artistId/top-tracks",
  async (req, res) => {
    const accessToken =
      req.headers.accesstoken ||
      req.headers.authorization?.replace(
        "Bearer ",
        "",
      );

    const { artistId } = req.params;

    if (!accessToken) {
      return res.status(401).json({
        error: "No Spotify access token provided",
      });
    }

    try {
      const tracks =
        await spotifyService.getArtistTopTracks(
          accessToken,
          artistId,
        );

      res.json({
        tracks,
      });
    } catch (error) {
      console.error(
        "Artist top tracks error:",
        error.response?.data ||
          error.message,
      );

      res.status(
        error.response?.status || 500,
      ).json({
        error:
          error.response?.data?.error
            ?.message ||
          error.message,
      });
    }
  },
);

/**
 * POST /api/spotify/sync
 *
 * Saves the user's latest Spotify plays into their listening history,
 * using the tokens stored when they connected. The server also runs this
 * every 30 minutes for every connected user.
 *
 * Body: { refreshToken? }. refreshToken is only used once, to move a
 * connection made before tokens were kept on the server.
 */
router.post("/sync", requireAuth, async (req, res) => {
  const { refreshToken } = req.body;

  try {
    const result = await syncSpotifyHistory(req.userId, {
      refreshToken:
        typeof refreshToken === "string" ? refreshToken : undefined,
    });

    res.json({
      success: true,
      message: "Spotify listening history synced successfully",
      ...result,
    });
  } catch (error) {
    if (error instanceof SyncError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code,
      });
    }

    console.error(
      "Spotify sync error:",
      error.response?.data || error.message,
    );

    res.status(upstreamStatus(error)).json({
      error: describeError(error),
    });
  }
});

/**
 * POST /api/spotify/disconnect
 *
 * Forgets the user's Spotify tokens, stops syncing, and deletes the plays
 * synced from Spotify. Returns { success, deletedPlays }.
 */
router.post("/disconnect", requireAuth, async (req, res) => {
  try {
    const { deletedPlays } = await disconnectSpotify(req.userId);
    res.json({ success: true, deletedPlays });
  } catch (error) {
    console.error("Spotify disconnect error:", error.message);
    res.status(500).json({ error: "Failed to disconnect Spotify" });
  }
});

module.exports = router;
