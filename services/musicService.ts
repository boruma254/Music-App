import { Playlist, Album, Artist, Track } from "@/types";
import { apiFetch } from "./apiClient";

// Imported Spotify tracks store the open.spotify.com page as `url`, which an
// <audio> element can't play. Prefer a preview file and skip web-page links.
const playableUrl = (track: any): string | undefined => {
  const candidate = track.previewUrl || track.url;
  return candidate && !candidate.includes("open.spotify.com")
    ? candidate
    : undefined;
};

const toTrack = (track: any): Track => ({
  id: track._id,
  name: track.title,
  artist: track.artist,
  duration: Math.floor(track.duration / 1000) || 0,
  url: playableUrl(track),
  album: track.album || undefined,
  image: track.image || undefined,
});

async function getJson(path: string, what: string) {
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
    const data = await getJson("/api/playlists", "playlists");
    return data.map((playlist: any) => ({
      id: playlist._id,
      name: playlist.name,
      description: playlist.description || "",
      tracks: playlist.trackIds?.length || 0,
      image:
        playlist.image ||
        playlist.trackIds?.find((t: any) => t?.image)?.image ||
        undefined,
    }));
  },

  async getAlbums(): Promise<Album[]> {
    const data = await getJson("/api/albums", "albums");
    return data.map((album: any) => ({
      id: album._id,
      title: album.title,
      artist: album.artist,
      tracks: album.trackIds?.length || 0,
      image: album.image || undefined,
    }));
  },

  async getArtists(): Promise<Artist[]> {
    const data = await getJson("/api/artists", "artists");
    return data.map((artist: any) => ({
      id: artist._id,
      name: artist.name,
      albums: artist.albumIds?.length || 0,
      image: artist.image || undefined,
    }));
  },

  async getTracks(): Promise<Track[]> {
    const data = await getJson("/api/tracks", "tracks");
    return data.map(toTrack);
  },

  async getPlaylistTracks(playlistId: string): Promise<Track[]> {
    const data = await getJson(
      `/api/playlists/${encodeURIComponent(playlistId)}`,
      "playlist tracks",
    );
    return (data.trackIds || []).filter(Boolean).map(toTrack);
  },
};
