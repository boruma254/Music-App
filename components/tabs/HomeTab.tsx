"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, ListMusic } from "lucide-react";
import { Playlist, Track } from "@/types";
import { musicService } from "@/services/musicService";
import { spotifyService, type SpotifyTrack } from "@/services/spotifyService";
import MediaCard, { CardGrid } from "../MediaCard";
import PlaylistDetail from "../PlaylistDetail";
import TrackList from "../TrackList";
import {
  Button,
  CardGridSkeleton,
  EmptyState,
  Skeleton,
  TrackListSkeleton,
  buttonClass,
} from "../ui/primitives";
import { playCollection } from "../playback";
import type { TabId } from "../navigation";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import { useLoad } from "@/hooks/useLoad";

interface HomeTabProps {
  audioPlayer: AudioPlayerApi;
  userName: string;
  onNavigate: (tab: TabId) => void;
}

function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 22) return "Good evening";
  return "Good night";
}

// The backend returns normalized Spotify tracks:
// { id, name, artists[], album: { name, image }, durationMs, spotifyUrl, previewUrl }
function fromSpotifyTrack(t: SpotifyTrack): Track {
  return {
    id: t.id ?? "",
    name: t.name,
    artist:
      t.artists
        ?.map((a) => a.name)
        .filter(Boolean)
        .join(", ") || "Unknown Artist",
    duration: Math.floor((t.durationMs || 0) / 1000),
    // Spotify only exposes playable audio as 30s previews, and it no longer
    // returns them for newer apps, so this is often undefined.
    url: t.previewUrl || undefined,
    album: t.album?.name || undefined,
    image: t.album?.image || undefined,
  };
}

const PLAYLIST_SHELF_SIZE = 10;
const SONG_SHELF_SIZE = 8;

export default function HomeTab({
  audioPlayer,
  userName,
  onNavigate,
}: HomeTabProps) {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [isSpotifyMode, setIsSpotifyMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openPlaylist, setOpenPlaylist] = useState<Playlist | null>(null);
  const songs = useLoad(() => musicService.getTracks());

  useEffect(() => {
    loadPlaylists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadLocalPlaylists = async () => {
    setIsSpotifyMode(false);
    setPlaylists(await musicService.getPlaylists());
  };

  const loadPlaylists = async () => {
    setLoading(true);
    setError(null);

    try {
      const spotifyToken = spotifyService.getStoredAccessToken();

      if (spotifyToken) {
        try {
          const spotifyPlaylists = await spotifyService.getPlaylists(
            spotifyToken,
            50,
          );
          setIsSpotifyMode(true);
          setPlaylists(
            spotifyPlaylists.map((p) => ({
              id: p.id,
              name: p.name,
              description: p.description || "",
              tracks: p.tracks?.total || 0,
              image: p.images?.[0]?.url || undefined,
            })),
          );
          return;
        } catch (err) {
          // Expired or revoked token: fall back to the local library.
          console.error("Error loading Spotify playlists:", err);
        }
      }

      await loadLocalPlaylists();
    } catch (err) {
      console.error("Error loading playlists:", err);
      setError(err instanceof Error ? err.message : "Something went wrong");
      setPlaylists([]);
    } finally {
      setLoading(false);
    }
  };

  const loadTracks = async (playlist: Playlist): Promise<Track[]> => {
    if (!isSpotifyMode) return musicService.getPlaylistTracks(playlist.id);

    const spotifyToken = spotifyService.getStoredAccessToken();
    if (!spotifyToken) return [];
    const spotifyTracks = await spotifyService.getPlaylistTracks(
      spotifyToken,
      playlist.id,
      50,
    );
    return spotifyTracks.filter((t) => t?.id).map(fromSpotifyTrack);
  };

  const playPlaylist = async (playlist: Playlist) => {
    try {
      if (!playCollection(audioPlayer, await loadTracks(playlist))) {
        setOpenPlaylist(playlist);
      }
    } catch {
      setOpenPlaylist(playlist);
    }
  };

  if (openPlaylist) {
    return (
      <PlaylistDetail
        playlist={openPlaylist}
        kind={isSpotifyMode ? "Spotify playlist" : "Playlist"}
        loadTracks={() => loadTracks(openPlaylist)}
        audioPlayer={audioPlayer}
        onBack={() => setOpenPlaylist(null)}
        backLabel="Home"
      />
    );
  }

  const firstName = userName.split(" ")[0] || userName;
  const songList = (songs.data ?? []).slice(0, SONG_SHELF_SIZE);

  return (
    <div className="space-y-12">
      {/* Greeting */}
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-fg md:text-4xl">
          {greeting()}, {firstName}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {loading ? (
            <Skeleton className="h-6 w-40 rounded-full" />
          ) : isSpotifyMode ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-success/10 px-3 py-1 font-medium text-success">
              <span className="size-1.5 rounded-full bg-success" />
              Connected to Spotify
            </span>
          ) : (
            <>
              <span className="text-muted">Showing your local library.</span>
              <button
                onClick={() => onNavigate("settings")}
                className="font-medium text-accent-text hover:underline"
              >
                Connect Spotify
              </button>
            </>
          )}
        </div>
      </header>

      {/* Playlists */}
      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <h2 className="text-xl font-bold tracking-tight text-fg">
            {isSpotifyMode ? "Your Spotify playlists" : "Your playlists"}
          </h2>
          {!isSpotifyMode && playlists.length > 0 && (
            <button
              onClick={() => onNavigate("library")}
              className="inline-flex items-center gap-1 text-sm font-medium text-muted transition hover:text-fg"
            >
              Show all <ArrowRight className="size-4" />
            </button>
          )}
        </div>

        {loading ? (
          <CardGridSkeleton count={5} />
        ) : error ? (
          <EmptyState
            tone="error"
            icon={<CircleAlert className="size-5" />}
            title="Couldn't load your playlists"
            description={`${error}. Is the backend running on port 3001?`}
            action={
              <Button variant="secondary" onClick={loadPlaylists}>
                Try again
              </Button>
            }
          />
        ) : playlists.length === 0 ? (
          <EmptyState
            icon={<ListMusic className="size-5" />}
            title="No playlists yet"
            description="Import a Spotify playlist and it will show up here."
            action={
              <Link href="/import" className={buttonClass("primary")}>
                Import a playlist
              </Link>
            }
          />
        ) : (
          <CardGrid>
            {playlists.slice(0, PLAYLIST_SHELF_SIZE).map((playlist) => (
              <MediaCard
                key={playlist.id}
                title={playlist.name}
                subtitle={`${playlist.tracks} ${playlist.tracks === 1 ? "track" : "tracks"}`}
                image={playlist.image}
                seed={playlist.name}
                onOpen={() => setOpenPlaylist(playlist)}
                onPlay={
                  playlist.tracks > 0 ? () => playPlaylist(playlist) : undefined
                }
              />
            ))}
          </CardGrid>
        )}
      </section>

      {/* Songs */}
      {!isSpotifyMode && (songs.loading || songList.length > 0) && (
        <section>
          <h2 className="mb-4 text-xl font-bold tracking-tight text-fg">
            Songs in your library
          </h2>
          {songs.loading ? (
            <TrackListSkeleton rows={4} />
          ) : (
            <TrackList
              tracks={songList}
              currentTrackId={audioPlayer.currentTrack?.id}
              isPlaying={audioPlayer.isPlaying}
              onPlay={(track) => audioPlayer.play(track, songList)}
            />
          )}
        </section>
      )}
    </div>
  );
}
