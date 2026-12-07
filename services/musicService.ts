import { Playlist, Album, Artist, Track } from "@/types";
import { apiFetch } from "./apiClient";

/* The documents the API server sends, as far as these screens use them. */
interface ApiTrack {
  _id: string;
  title: string;
  artist: string;
  duration?: number;
  url?: string;
  previewUrl?: string;
  album?: string;
  image?: string;
}

interface ApiPlaylist {
  _id: string;
  name: string;
  description?: string;
  image?: string;
  /** Track ids, or the tracks themselves when the server fills them in. */
  trackIds?: (string | { image?: string } | null)[];
}

interface ApiAlbum {
  _id: string;
  title: string;
  artist: string;
  image?: string;
  trackIds?: unknown[];
}

interface ApiArtist {
  _id: string;
  name: string;
  image?: string;
  albumIds?: unknown[];
}

// Imported Spotify tracks store the open.spotify.com page as `url`, which an
// <audio> element can't play. Prefer a preview file and skip web-page links.
const playableUrl = (track: ApiTrack): string | undefined => {
  const candidate = track.previewUrl || track.url;
  return candidate && !candidate.includes("open.spotify.com")
    ? candidate
    : undefined;
};

const toTrack = (track: ApiTrack): Track => ({
  id: track._id,
  name: track.title,
  artist: track.artist,
  duration: Math.floor((track.duration ?? 0) / 1000) || 0,
  url: playableUrl(track),
  album: track.album || undefined,
  image: track.image || undefined,
});

async function getJson<T>(path: string, what: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${what} (HTTP ${response.status})`);
  }
  return response.json();
}

// Errors are thrown rather than replaced with sample data, so screens can
// show a real "couldn't load" state instead of fake playlists.
export const musicService = {
  /** The signed-in user's playlists. */
  async getPlaylists(): Promise<Playlist[]> {
    const data = await getJson<ApiPlaylist[]>("/api/playlists", "playlists");
    return data.map((playlist) => ({
      id: playlist._id,
      name: playlist.name,
      description: playlist.description || "",
      tracks: playlist.trackIds?.length || 0,
      image:
        playlist.image ||
        playlist.trackIds
          ?.map((t) => (typeof t === "object" ? t?.image : undefined))
          .find(Boolean) ||
        undefined,
    }));
  },

  async getAlbums(): Promise<Album[]> {
    const data = await getJson<ApiAlbum[]>("/api/albums", "albums");
    return data.map((album) => ({
      id: album._id,
      title: album.title,
      artist: album.artist,
      tracks: album.trackIds?.length || 0,
      image: album.image || undefined,
    }));
  },

  async getArtists(): Promise<Artist[]> {
    const data = await getJson<ApiArtist[]>("/api/artists", "artists");
    return data.map((artist) => ({
      id: artist._id,
      name: artist.name,
      albums: artist.albumIds?.length || 0,
      image: artist.image || undefined,
    }));
  },

  async getTracks(): Promise<Track[]> {
    const data = await getJson<ApiTrack[]>("/api/tracks", "tracks");
    return data.map(toTrack);
  },

  async getPlaylistTracks(playlistId: string): Promise<Track[]> {
    const data = await getJson<{ trackIds?: (ApiTrack | null)[] }>(
      `/api/playlists/${encodeURIComponent(playlistId)}`,
      "playlist tracks",
    );
    return (data.trackIds || [])
      .filter((track): track is ApiTrack => Boolean(track))
      .map(toTrack);
  },
};
