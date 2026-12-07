"use client";

import Link from "next/link";
import { CircleAlert, ListMusic } from "lucide-react";
import MediaCard, { CardGrid } from "../MediaCard";
import {
  Button,
  CardGridSkeleton,
  EmptyState,
  buttonClass,
} from "../ui/primitives";
import { playCollection } from "../playback";
import { musicService } from "@/services/musicService";
import { useLoad } from "@/hooks/useLoad";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Playlist } from "@/types";

interface PlaylistsTabProps {
  audioPlayer: AudioPlayerApi;
  onOpen: (playlist: Playlist) => void;
}

export default function PlaylistsTab({ audioPlayer, onOpen }: PlaylistsTabProps) {
  const { data, error, loading, reload } = useLoad(() =>
    musicService.getPlaylists(),
  );

  const playPlaylist = async (playlist: Playlist) => {
    try {
      const tracks = await musicService.getPlaylistTracks(playlist.id);
      if (!playCollection(audioPlayer, tracks)) onOpen(playlist);
    } catch {
      onOpen(playlist);
    }
  };

  if (loading) return <CardGridSkeleton />;

  if (error) {
    return (
      <EmptyState
        tone="error"
        icon={<CircleAlert className="size-5" />}
        title="Couldn't load your playlists"
        description={`${error}. Is the backend running on port 3001?`}
        action={
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      />
    );
  }

  if (!data?.length) {
    return (
      <EmptyState
        icon={<ListMusic className="size-5" />}
        title="No playlists yet"
        description="Import one of your Spotify playlists to get started."
        action={
          <Link href="/import" className={buttonClass("primary")}>
            Import a playlist
          </Link>
        }
      />
    );
  }

  return (
    <CardGrid>
      {data.map((playlist) => (
        <MediaCard
          key={playlist.id}
          title={playlist.name}
          subtitle={
            playlist.description ||
            `${playlist.tracks} ${playlist.tracks === 1 ? "track" : "tracks"}`
          }
          image={playlist.image}
          seed={playlist.name}
          onOpen={() => onOpen(playlist)}
          onPlay={playlist.tracks > 0 ? () => playPlaylist(playlist) : undefined}
        />
      ))}
    </CardGrid>
  );
}
