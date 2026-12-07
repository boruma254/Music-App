"use client";

import { CircleAlert, MicVocal } from "lucide-react";
import MediaCard, { CardGrid } from "../MediaCard";
import { Button, CardGridSkeleton, EmptyState } from "../ui/primitives";
import { musicService } from "@/services/musicService";
import { useLoad } from "@/hooks/useLoad";

export default function ArtistsTab() {
  const { data, error, loading, reload } = useLoad(() =>
    musicService.getArtists(),
  );

  if (loading) return <CardGridSkeleton />;

  if (error) {
    return (
      <EmptyState
        tone="error"
        icon={<CircleAlert className="size-5" />}
        title="Couldn't load artists"
        description={error}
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
        icon={<MicVocal className="size-5" />}
        title="No artists yet"
        description="Artists will appear here as your library grows."
      />
    );
  }

  return (
    <CardGrid>
      {data.map((artist) => (
        <MediaCard
          key={artist.id}
          title={artist.name}
          subtitle="Artist"
          image={artist.image}
          seed={artist.name}
          shape="circle"
        />
      ))}
    </CardGrid>
  );
}
