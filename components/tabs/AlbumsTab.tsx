"use client";

import { CircleAlert, Disc3 } from "lucide-react";
import MediaCard, { CardGrid } from "../MediaCard";
import { Button, CardGridSkeleton, EmptyState } from "../ui/primitives";
import { musicService } from "@/services/musicService";
import { useLoad } from "@/hooks/useLoad";

export default function AlbumsTab() {
  const { data, error, loading, reload } = useLoad(() =>
    musicService.getAlbums(),
  );

  if (loading) return <CardGridSkeleton />;

  if (error) {
    return (
      <EmptyState
        tone="error"
        icon={<CircleAlert className="size-5" />}
        title="Couldn't load albums"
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
        icon={<Disc3 className="size-5" />}
        title="No albums yet"
        description="Albums will appear here as your library grows."
      />
    );
  }

  return (
    <CardGrid>
      {data.map((album) => (
        <MediaCard
          key={album.id}
          title={album.title}
          subtitle={album.artist}
          image={album.image}
          seed={album.title}
        />
      ))}
    </CardGrid>
  );
}
