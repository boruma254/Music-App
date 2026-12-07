
const axios = require("axios");

const SPOTIFY_API_BASE = "https://api.spotify.com/v1";
const SPOTIFY_AUTH_BASE =
  "https://accounts.spotify.com/api/token";

class SpotifyService {
  constructor(
    clientId,
    clientSecret,
    redirectUri,
  ) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  /**
   * Create Spotify OAuth authorization URL. Spotify sends `state` back
   * unchanged with the code, so the callback can check the request started
   * here.
   */
  getAuthorizationUrl(state) {
    const scopes = [
      "playlist-read-private",
      "playlist-read-collaborative",
      "user-library-read",
      "user-top-read",
      "user-read-recently-played",
      "user-read-currently-playing",
      "user-read-playback-state",
    ];

    const params = new URLSearchParams({
      client_id: this.clientId,
      response_type: "code",
      redirect_uri: this.redirectUri,
      scope: scopes.join(" "),
      show_dialog: "true",
      state,
    });

    return `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  /**
   * Exchange Spotify authorization code
   * for access and refresh tokens.
   */
  async getAccessToken(code) {
    const params = new URLSearchParams();

    params.append(
      "grant_type",
      "authorization_code",
    );

    params.append("code", code);

    params.append(
      "redirect_uri",
      this.redirectUri,
    );

    params.append(
      "client_id",
      this.clientId,
    );

    params.append(
      "client_secret",
      this.clientSecret,
    );

    const response = await axios.post(
      SPOTIFY_AUTH_BASE,
      params,
      {
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
      },
    );

    return {
      accessToken:
        response.data.access_token,

      refreshToken:
        response.data.refresh_token,

      expiresIn:
        response.data.expires_in,
    };
  }

  /**
   * Refresh an expired Spotify access token.
   */
  async refreshAccessToken(
    refreshToken,
  ) {
    const params = new URLSearchParams();

    params.append(
      "grant_type",
      "refresh_token",
    );

    params.append(
      "refresh_token",
      refreshToken,
    );

    params.append(
      "client_id",
      this.clientId,
    );

    params.append(
      "client_secret",
      this.clientSecret,
    );

    const response = await axios.post(
      SPOTIFY_AUTH_BASE,
      params,
      {
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
      },
    );

    return {
      accessToken:
        response.data.access_token,

      refreshToken:
        response.data.refresh_token ||
        refreshToken,

      expiresIn:
        response.data.expires_in,
    };
  }

  /**
   * Get the currently authenticated Spotify user.
   */
  async getCurrentUser(
    accessToken,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data;
  }

  /**
   * Get user's Spotify playlists.
   */
  async getUserPlaylists(
    accessToken,
    limit = 20,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me/playlists`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            50,
          ),
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items;
  }

  /**
   * Get tracks from a playlist.
   */
  async getPlaylistTracks(
    accessToken,
    playlistId,
    limit = 50,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/playlists/${playlistId}/tracks`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            100,
          ),
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items
      .filter((item) => item.track)
      .map((item) => ({
        id: item.track.id,
        name: item.track.name,

        artists:
          item.track.artists?.map(
            (artist) => ({
              id: artist.id,
              name: artist.name,
            }),
          ) || [],

        album: {
          id:
            item.track.album?.id ||
            null,

          name:
            item.track.album?.name ||
            "Unknown Album",

          image:
            item.track.album?.images?.[0]
              ?.url || null,
        },

        durationMs:
          item.track.duration_ms || 0,

        spotifyUrl:
          item.track.external_urls
            ?.spotify || null,

        previewUrl:
          item.track.preview_url || null,

        uri:
          item.track.uri || null,
      }));
  }

  /**
   * Get recently played tracks.
   *
   * This is the main data source for
   * our listening analytics.
   */
  async getRecentlyPlayed(
    accessToken,
    limit = 50,
    after = null,
    before = null,
  ) {
    const params = {
      limit: Math.min(
        Number(limit),
        50,
      ),
    };

    if (after) {
      params.after = after;
    }

    if (before) {
      params.before = before;
    }

    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me/player/recently-played`,
      {
        params,

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return {
      items:
        response.data.items.map(
          (item) => ({
            track: {
              id:
                item.track?.id ||
                null,

              name:
                item.track?.name ||
                "Unknown Track",

              artists:
                item.track?.artists?.map(
                  (artist) => ({
                    id:
                      artist.id ||
                      null,

                    name:
                      artist.name ||
                      "Unknown Artist",
                  }),
                ) || [],

              album: {
                id:
                  item.track?.album?.id ||
                  null,

                name:
                  item.track?.album?.name ||
                  "Unknown Album",

                image:
                  item.track?.album
                    ?.images?.[0]?.url ||
                  null,
              },

              durationMs:
                item.track
                  ?.duration_ms || 0,

              spotifyUrl:
                item.track
                  ?.external_urls
                  ?.spotify || null,

              uri:
                item.track?.uri ||
                null,
            },

            playedAt:
              item.played_at,

            context: item.context
              ? {
                  type:
                    item.context
                      .type || null,

                  uri:
                    item.context.uri ||
                    null,

                  spotifyUrl:
                    item.context
                      .external_urls
                      ?.spotify ||
                    null,
                }
              : null,
          }),
        ),

      cursors:
        response.data.cursors || {},
    };
  }

  /**
   * Search Spotify.
   */
  async search(
    accessToken,
    query,
    limit = 20,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/search`,
      {
        params: {
          q: query,
          type:
            "track,artist,album,playlist",
          limit: Math.min(
            Number(limit),
            50,
          ),
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data;
  }

  /**
   * Get user's top tracks.
   */
  async getUserTopTracks(
    accessToken,
    limit = 20,
    timeRange = "medium_term",
  ) {
    const validRanges = [
      "short_term",
      "medium_term",
      "long_term",
    ];

    if (!validRanges.includes(timeRange)) {
      timeRange = "medium_term";
    }

    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me/top/tracks`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            50,
          ),
          time_range: timeRange,
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items;
  }

  /**
   * Get user's top artists.
   */
  async getUserTopArtists(
    accessToken,
    limit = 20,
    timeRange = "medium_term",
  ) {
    const validRanges = [
      "short_term",
      "medium_term",
      "long_term",
    ];

    if (!validRanges.includes(timeRange)) {
      timeRange = "medium_term";
    }

    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me/top/artists`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            50,
          ),
          time_range: timeRange,
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items;
  }

  /**
   * Get user's saved tracks.
   */
  async getUserSavedTracks(
    accessToken,
    limit = 50,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/me/tracks`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            50,
          ),
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items
      .filter((item) => item.track)
      .map((item) => ({
        id: item.track.id,
        name: item.track.name,

        artists:
          item.track.artists?.map(
            (artist) => ({
              id: artist.id,
              name: artist.name,
            }),
          ) || [],

        album: {
          id:
            item.track.album?.id ||
            null,

          name:
            item.track.album?.name ||
            "Unknown Album",

          image:
            item.track.album?.images?.[0]
              ?.url || null,
        },

        durationMs:
          item.track.duration_ms || 0,

        spotifyUrl:
          item.track.external_urls
            ?.spotify || null,

        uri:
          item.track.uri || null,
      }));
  }

  /**
   * Get a Spotify album's tracks.
   */
  async getAlbumTracks(
    accessToken,
    albumId,
    limit = 50,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/albums/${albumId}/tracks`,
      {
        params: {
          limit: Math.min(
            Number(limit),
            50,
          ),
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.items;
  }

  /**
   * Get a Spotify playlist.
   */
  async getPlaylist(
    accessToken,
    playlistId,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/playlists/${playlistId}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data;
  }

  /**
   * Get an artist's top tracks.
   */
  async getArtistTopTracks(
    accessToken,
    artistId,
  ) {
    const response = await axios.get(
      `${SPOTIFY_API_BASE}/artists/${artistId}/top-tracks`,
      {
        params: {
          market: "US",
        },

        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    return response.data.tracks;
  }
}

module.exports = SpotifyService;
