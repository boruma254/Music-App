
/**
 * Frontend Spotify Service
 * Communicates with backend Spotify API routes
 */

import { API_URL, apiFetch } from "./apiClient";

/** A playlist as Spotify returns it. */
export interface SpotifyPlaylist {
  id: string;
  name: string;
  description?: string | null;
  public?: boolean | null;
  tracks?: { total?: number } | null;
  images?: { url: string }[] | null;
}

/** A playlist track, normalized by the API server. */
export interface SpotifyTrack {
  id: string | null;
  name: string;
  artists: { id: string | null; name: string }[];
  album: { id: string | null; name: string; image?: string | null };
  durationMs?: number;
  spotifyUrl?: string | null;
  previewUrl?: string | null;
}

export const spotifyService = {
  /**
   * Get the Spotify authorization URL for the signed-in user. It carries a
   * one-time state that handleCallback must hand back.
   */
  async getAuthorizationUrl() {
    const response = await apiFetch("/api/spotify/auth-url");

    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({ error: "Failed to get auth URL" }));

      throw new Error(
        error.error ||
          "Failed to get auth URL. Make sure Spotify credentials are configured.",
      );
    }

    return response.json();
  },

  /**
   * Finish connecting Spotify to the signed-in account. The server keeps the
   * long-lived refresh token; this browser only gets a short-lived access
   * token for the Spotify screens.
   *
   * `state` is the value Spotify returned next to the code; the server
   * rejects the code unless it matches the one from getAuthorizationUrl.
   */
  async handleCallback(code: string, state: string | null) {
    const response = await apiFetch("/api/spotify/callback", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code, state }),
    });

    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({
          error: "Authentication failed",
        }));

      throw new Error(
        error.error || "Authentication failed",
      );
    }

    const data = await response.json();

    localStorage.setItem(
      "spotifyAccessToken",
      data.accessToken,
    );

    return data;
  },

  /**
   * Get current Spotify user profile
   */
  async getProfile(accessToken: string) {
    const response = await fetch(
      `${API_URL}/api/spotify/profile`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get profile");
    }

    return response.json();
  },

  /**
   * Get user's playlists
   */
  async getPlaylists(
    accessToken: string,
    limit: number = 20,
  ): Promise<SpotifyPlaylist[]> {
    const response = await fetch(
      `${API_URL}/api/spotify/playlists?limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get playlists");
    }

    const data = await response.json();

    return data.playlists;
  },

  /**
   * Get playlist tracks
   */
  async getPlaylistTracks(
    accessToken: string,
    playlistId: string,
    limit: number = 50,
  ): Promise<SpotifyTrack[]> {
    const response = await fetch(
      `${API_URL}/api/spotify/playlists/${playlistId}/tracks?limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get playlist tracks");
    }

    const data = await response.json();

    return data.tracks;
  },

  /**
   * Get recently played tracks
   *
   * Used by the analytics system to retrieve
   * recent Spotify listening activity.
   */
  async getRecentlyPlayed(
    accessToken: string,
    limit: number = 50,
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/recently-played?limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({
          error: "Failed to get recently played tracks",
        }));

      throw new Error(
        error.error ||
          "Failed to get recently played tracks",
      );
    }

    return response.json();
  },


  /**
   * Search Spotify
   */
  async search(
    accessToken: string,
    query: string,
    limit: number = 20,
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/search?query=${encodeURIComponent(
        query,
      )}&limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Search failed");
    }

    return response.json();
  },

  /**
   * Get user's top tracks
   */
  async getTopTracks(
    accessToken: string,
    limit: number = 20,
    timeRange: string = "medium_term",
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/top-tracks?limit=${limit}&timeRange=${timeRange}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get top tracks");
    }

    const data = await response.json();

    return data.tracks;
  },

  /**
   * Get user's top artists
   */
  async getTopArtists(
    accessToken: string,
    limit: number = 20,
    timeRange: string = "medium_term",
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/top-artists?limit=${limit}&timeRange=${timeRange}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get top artists");
    }

    const data = await response.json();

    return data.artists;
  },

  /**
   * Get user's saved tracks
   */
  async getSavedTracks(
    accessToken: string,
    limit: number = 50,
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/saved-tracks?limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get saved tracks");
    }

    const data = await response.json();

    return data.tracks;
  },

  /**
   * Get artist's top tracks
   */
  async getArtistTopTracks(
    accessToken: string,
    artistId: string,
  ) {
    const response = await fetch(
      `${API_URL}/api/spotify/artists/${artistId}/top-tracks`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (!response.ok) {
      throw new Error("Failed to get artist tracks");
    }

    const data = await response.json();

    return data.tracks;
  },

  /**
   * Get stored access token from localStorage
   */
  getStoredAccessToken(): string | null {
    if (typeof window === "undefined") {
      return null;
    }

    return localStorage.getItem("spotifyAccessToken");
  },

  /**
   * Clear stored tokens
   */
  clearTokens() {
    if (typeof window === "undefined") {
      return;
    }

    localStorage.removeItem("spotifyAccessToken");
    localStorage.removeItem("spotifyRefreshToken");
  },

  /**
   * Remove the Spotify connection from the server too, which stops the
   * background history sync. Saved history is kept.
   */
  /** Disconnects Spotify; the server deletes the plays synced from it. */
  async disconnect(): Promise<{ deletedPlays: number }> {
    const response = await apiFetch("/api/spotify/disconnect", {
      method: "POST",
    });

    if (!response.ok) {
      const error = await response
        .json()
        .catch(() => ({ error: "Failed to disconnect Spotify" }));

      throw new Error(error.error || "Failed to disconnect Spotify");
    }

    const { deletedPlays = 0 } = await response.json().catch(() => ({}));
    this.clearTokens();
    return { deletedPlays };
  },

  /**
   * Check if user is authenticated with Spotify
   */
  isAuthenticated(): boolean {
    return !!this.getStoredAccessToken();
  },
};
