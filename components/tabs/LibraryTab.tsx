"use client";

import { useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import PlaylistsTab from "./PlaylistsTab";
import AlbumsTab from "./AlbumsTab";
import ArtistsTab from "./ArtistsTab";
import PlaylistDetail from "../PlaylistDetail";
import { Chips, PageHeader, buttonClass } from "../ui/primitives";
import { musicService } from "@/services/musicService";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Playlist } from "@/types";

type LibraryView = "playlists" | "albums" | "artists";

const VIEWS: { value: LibraryView; label: string }[] = [
  { value: "playlists", label: "Playlists" },
  { value: "albums", label: "Albums" },
  { value: "artists", label: "Artists" },
];

export default function LibraryTab({
  audioPlayer,
}: {
  audioPlayer: AudioPlayerApi;
}) {
  const [view, setView] = useState<LibraryView>("playlists");
  const [openPlaylist, setOpenPlaylist] = useState<Playlist | null>(null);

  if (openPlaylist) {
    return (
      <PlaylistDetail
        playlist={openPlaylist}
        loadTracks={() => musicService.getPlaylistTracks(openPlaylist.id)}
        audioPlayer={audioPlayer}
        onBack={() => setOpenPlaylist(null)}
        backLabel="Library"
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Your Library"
        subtitle="Playlists you've made or imported, plus albums and artists."
      >
        <Link href="/import" className={buttonClass("secondary")}>
          <Download className="size-4" />
          Import from Spotify
        </Link>
      </PageHeader>

      <Chips
        label="Library sections"
        options={VIEWS}
        value={view}
        onChange={setView}
      />

      <div className="mt-6">
        {view === "playlists" && (
          <PlaylistsTab audioPlayer={audioPlayer} onOpen={setOpenPlaylist} />
        )}
        {view === "albums" && <AlbumsTab />}
        {view === "artists" && <ArtistsTab />}
      </div>
    </div>
  );
}
