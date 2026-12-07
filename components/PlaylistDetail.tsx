"use client";

import { ChevronLeft, CircleAlert, ListMusic } from "lucide-react";
import CollectionHeader from "./CollectionHeader";
import TrackList from "./TrackList";
import { Button, EmptyState, TrackListSkeleton } from "./ui/primitives";
import { playCollection } from "./playback";
import { useLoad } from "@/hooks/useLoad";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Playlist, Track } from "@/types";

interface PlaylistDetailProps {
  playlist: Playlist;
  loadTracks: () => Promise<Track[]>;
  audioPlayer: AudioPlayerApi;
  onBack: () => void;
  backLabel: string;
  kind?: string;
}

export default function PlaylistDetail({
  playlist,
  loadTracks,
  audioPlayer,
  onBack,
  backLabel,
  kind = "Playlist",
}: PlaylistDetailProps) {
  const { data, error, loading, reload } = useLoad(loadTracks, playlist.id);
  const tracks = data ?? [];

  return (
    <div>
      <CollectionHeader
        kind={kind}
        title={playlist.name}
        description={playlist.description}
        image={playlist.image}
        seed={playlist.name}
        tracks={tracks}
        onPlay={() => playCollection(audioPlayer, tracks)}
        onShuffle={() => playCollection(audioPlayer, tracks, { shuffle: true })}
      >
        <button
          onClick={onBack}
          className="mb-6 inline-flex items-center gap-1 rounded-full bg-canvas/40 py-1.5 pl-2 pr-3 text-sm font-medium text-fg backdrop-blur transition hover:bg-canvas/70"
        >
          <ChevronLeft className="size-4" />
          {backLabel}
        </button>
      </CollectionHeader>

      {loading ? (
        <TrackListSkeleton />
      ) : error ? (
        <EmptyState
          tone="error"
          icon={<CircleAlert className="size-5" />}
          title="Couldn't load these tracks"
          description={error}
          action={
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          }
        />
      ) : tracks.length === 0 ? (
        <EmptyState
          icon={<ListMusic className="size-5" />}
          title="This playlist is empty"
          description="Tracks you add or import will show up here."
        />
      ) : (
        <TrackList
          tracks={tracks}
          currentTrackId={audioPlayer.currentTrack?.id}
          isPlaying={audioPlayer.isPlaying}
          onPlay={(track) => audioPlayer.play(track, tracks)}
        />
      )}
    </div>
  );
}
