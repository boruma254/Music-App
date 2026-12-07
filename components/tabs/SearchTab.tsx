"use client";

import { useMemo, useState } from "react";
import { CircleAlert, Search, SearchX, X } from "lucide-react";
import MediaCard, { CardGrid } from "../MediaCard";
import PlaylistDetail from "../PlaylistDetail";
import TrackList from "../TrackList";
import {
  Button,
  EmptyState,
  PageHeader,
  TrackListSkeleton,
} from "../ui/primitives";
import { musicService } from "@/services/musicService";
import { useLoad } from "@/hooks/useLoad";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Playlist } from "@/types";

interface SearchTabProps {
  audioPlayer: AudioPlayerApi;
}

/** Searches the local library (songs, playlists, albums, artists) as you type. */
export default function SearchTab({ audioPlayer }: SearchTabProps) {
  const [query, setQuery] = useState("");
  const [openPlaylist, setOpenPlaylist] = useState<Playlist | null>(null);

  const library = useLoad(async () => {
    const [tracks, playlists, albums, artists] = await Promise.all([
      musicService.getTracks(),
      musicService.getPlaylists(),
      musicService.getAlbums(),
      musicService.getArtists(),
    ]);
    return { tracks, playlists, albums, artists };
  });

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    const data = library.data;
    if (!data) return null;
    const has = (...fields: (string | undefined)[]) =>
      fields.some((field) => field?.toLowerCase().includes(q));
    return {
      tracks: data.tracks.filter((t) => has(t.name, t.artist, t.album)),
      playlists: data.playlists.filter((p) => has(p.name, p.description)),
      albums: data.albums.filter((a) => has(a.title, a.artist)),
      artists: data.artists.filter((a) => has(a.name)),
    };
  }, [library.data, q]);

  if (openPlaylist) {
    return (
      <PlaylistDetail
        playlist={openPlaylist}
        loadTracks={() => musicService.getPlaylistTracks(openPlaylist.id)}
        audioPlayer={audioPlayer}
        onBack={() => setOpenPlaylist(null)}
        backLabel="Search"
      />
    );
  }

  const total = results
    ? results.tracks.length +
      results.playlists.length +
      results.albums.length +
      results.artists.length
    : 0;

  return (
    <div>
      <PageHeader title="Search" subtitle="Find songs, playlists, albums and artists in your library." />

      <div className="relative mb-8 max-w-xl">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-subtle" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What do you want to listen to?"
          aria-label="Search your library"
          className="w-full rounded-full border border-line bg-surface py-3 pl-12 pr-12 text-fg placeholder:text-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-subtle transition hover:bg-elevated hover:text-fg"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {library.loading ? (
        <TrackListSkeleton />
      ) : library.error ? (
        <EmptyState
          tone="error"
          icon={<CircleAlert className="size-5" />}
          title="Couldn't load your library"
          description={library.error}
          action={
            <Button variant="secondary" onClick={library.reload}>
              Try again
            </Button>
          }
        />
      ) : !results ? null : q && total === 0 ? (
        <EmptyState
          icon={<SearchX className="size-5" />}
          title={`No results for “${query.trim()}”`}
          description="Check the spelling, or try an artist or album name."
        />
      ) : (
        <div className="space-y-10">
          {results.tracks.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-bold tracking-tight text-fg">
                {q ? "Songs" : "All songs"}
              </h2>
              <TrackList
                tracks={results.tracks}
                currentTrackId={audioPlayer.currentTrack?.id}
                isPlaying={audioPlayer.isPlaying}
                onPlay={(track) => audioPlayer.play(track, results.tracks)}
              />
            </section>
          )}

          {q && results.playlists.length > 0 && (
            <ResultShelf title="Playlists">
              {results.playlists.map((playlist) => (
                <MediaCard
                  key={playlist.id}
                  title={playlist.name}
                  subtitle="Playlist"
                  image={playlist.image}
                  seed={playlist.name}
                  onOpen={() => setOpenPlaylist(playlist)}
                />
              ))}
            </ResultShelf>
          )}

          {q && results.albums.length > 0 && (
            <ResultShelf title="Albums">
              {results.albums.map((album) => (
                <MediaCard
                  key={album.id}
                  title={album.title}
                  subtitle={album.artist}
                  image={album.image}
                  seed={album.title}
                />
              ))}
            </ResultShelf>
          )}

          {q && results.artists.length > 0 && (
            <ResultShelf title="Artists">
              {results.artists.map((artist) => (
                <MediaCard
                  key={artist.id}
                  title={artist.name}
                  subtitle="Artist"
                  image={artist.image}
                  seed={artist.name}
                  shape="circle"
                />
              ))}
            </ResultShelf>
          )}
        </div>
      )}
    </div>
  );
}

function ResultShelf({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 text-xl font-bold tracking-tight text-fg">{title}</h2>
      <CardGrid>{children}</CardGrid>
    </section>
  );
}
