"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  Headphones,
  Pause,
  Play as PlayIcon,
  RefreshCw,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import Artwork from "../ui/Artwork";
import EmbedPlayer, { canEmbed } from "../EmbedPlayer";
import { Equalizer } from "../TrackList";
import YouTubeImport from "../YouTubeImport";
import {
  Button,
  EmptyState,
  PageHeader,
  Skeleton,
  TrackListSkeleton,
  formatTotalDuration,
} from "../ui/primitives";
import type { TabId } from "../navigation";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";
import type { Track } from "@/types";
import {
  HistoryError,
  historyService,
  playerTrack,
  type HistorySummary,
  type Play,
  type PlaySource,
} from "@/services/historyService";

const SOURCES: Record<PlaySource, { label: string; color: string }> = {
  spotify: { label: "Spotify", color: "#1DB954" },
  youtube: { label: "YouTube", color: "#FF0033" },
};

/** Badge text and link for where a play happened. */
function playSource(play: Play) {
  const source = SOURCES[play.source] ?? SOURCES.spotify;

  if (play.source === "youtube") {
    const music = play.youtubeUrl?.startsWith("https://music.youtube.com/");
    const label = music ? "YouTube Music" : "YouTube";
    return {
      ...source,
      label,
      url: play.youtubeUrl,
      linkLabel: `Open in ${label}`,
    };
  }

  return { ...source, url: play.spotifyUrl, linkLabel: "Open in Spotify" };
}

function longDate(iso: string) {
  return new Date(iso).toLocaleDateString([], {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

function dayLabel(date: Date): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";

  return date.toLocaleDateString([], {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

function groupByDay(plays: Play[]) {
  const groups: { key: string; label: string; plays: Play[] }[] = [];

  for (const play of plays) {
    const date = new Date(play.playedAt);
    const key = date.toDateString();
    const last = groups[groups.length - 1];

    if (last?.key === key) {
      last.plays.push(play);
    } else {
      groups.push({ key, label: dayLabel(date), plays: [play] });
    }
  }

  return groups;
}

export default function HistoryTab({
  onNavigate,
  audioPlayer,
}: {
  onNavigate: (tab: TabId) => void;
  audioPlayer: AudioPlayerApi;
}) {
  const [summary, setSummary] = useState<HistorySummary | null>(null);
  const [plays, setPlays] = useState<Play[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  // The play whose YouTube or Spotify player is open, if any.
  const [embedPlayId, setEmbedPlayId] = useState<string | null>(null);

  // The first load and a post-sync reload can overlap; keep only the newest.
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const [nextSummary, page] = await Promise.all([
      historyService.getSummary(),
      historyService.getHistory(),
    ]);

    if (seq !== loadSeq.current) return;

    setSummary(nextSummary);
    setPlays(page.items);
    setNextBefore(page.nextBefore);
    setLoadError(null);
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);

    try {
      const result = await historyService.syncSpotify();

      setSummary((current) =>
        current ? { ...current, spotify: result.spotify } : current,
      );

      if (result.synced > 0) {
        await load();
      }
    } catch (err) {
      if (err instanceof HistoryError && err.code === "not_connected") {
        // The page shows the connect prompt from the refreshed status.
        await load().catch(() => {});
      } else {
        setSyncError(errorMessage(err));
      }
    } finally {
      setSyncing(false);
    }
  }, [load]);

  // Show saved plays straight away, then pull new ones from Spotify.
  useEffect(() => {
    load()
      .catch((err) => setLoadError(errorMessage(err)))
      .finally(() => setLoading(false));

    sync();
  }, [load, sync]);

  // Songs the app has, in history order and each once: the queue when you
  // play one of them.
  const queue = useMemo(() => {
    const seen = new Set<string>();
    const tracks: Track[] = [];

    for (const play of plays) {
      const track = playerTrack(play);
      if (track && !seen.has(track.id)) {
        seen.add(track.id);
        tracks.push(track);
      }
    }

    return tracks;
  }, [plays]);

  const playHere = (play: Play) => {
    const track = playerTrack(play);
    if (!track) return;

    if (audioPlayer.currentTrack?.id === track.id) {
      if (audioPlayer.isPlaying) audioPlayer.pause();
      else audioPlayer.resume();
      return;
    }

    audioPlayer.play(track, queue);
  };

  const toggleEmbed = (play: Play) => {
    if (embedPlayId === play.id) {
      setEmbedPlayId(null);
      return;
    }

    if (audioPlayer.isPlaying) audioPlayer.pause();
    setEmbedPlayId(play.id);
  };

  // Never two songs at once: the app's player starting closes an open
  // YouTube or Spotify player.
  useEffect(() => {
    if (audioPlayer.isPlaying) setEmbedPlayId(null);
  }, [audioPlayer.isPlaying]);

  const loadMore = async () => {
    if (!nextBefore) return;

    setLoadingMore(true);

    try {
      const page = await historyService.getHistory(nextBefore);
      setPlays((current) => [...current, ...page.items]);
      setNextBefore(page.nextBefore);
    } catch (err) {
      setSyncError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const spotify = summary?.spotify;
  const youtube = summary?.youtube;
  const connected = !!spotify?.connected;

  const header = (
    <PageHeader
      title="History"
      subtitle="What you've been playing on Spotify and YouTube, newest first."
    >
      <div className="flex flex-wrap items-center gap-3">
        {connected && (
          <>
            <span className="text-sm text-muted" aria-live="polite">
              {syncing
                ? "Syncing…"
                : spotify?.lastSyncedAt
                  ? `Synced ${timeAgo(spotify.lastSyncedAt)}`
                  : "Not synced yet"}
            </span>
            <Button variant="secondary" onClick={sync} disabled={syncing}>
              <RefreshCw
                className={`size-4 ${syncing ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
          </>
        )}
        {/* An empty history offers the import in its own call to action. */}
        {!loading && !loadError && (connected || plays.length > 0) && (
          <Button
            variant="secondary"
            onClick={() => setShowImport(true)}
            disabled={showImport}
          >
            <Upload className="size-4" />
            Import from YouTube
          </Button>
        )}
      </div>
    </PageHeader>
  );

  const importPanel = showImport && (
    <YouTubeImport
      imports={youtube}
      onChange={() => {
        load().catch(() => {});
      }}
      onClose={() => setShowImport(false)}
    />
  );

  if (loading) {
    return (
      <div>
        {header}
        <div className="mb-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <TrackListSkeleton rows={8} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div>
        {header}
        <EmptyState
          tone="error"
          icon={<TriangleAlert className="size-5" />}
          title="Couldn't load your history"
          description={loadError}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setLoading(true);
                load()
                  .catch((err) => setLoadError(errorMessage(err)))
                  .finally(() => setLoading(false));
              }}
            >
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  if (!connected && plays.length === 0) {
    return (
      <div>
        {header}
        {importPanel || (
          <EmptyState
            icon={<Headphones className="size-5" />}
            title="Start your listening history"
            description={
              spotify?.lastSyncError ||
              "Connect Spotify and we'll save what you play every 30 minutes. You can also bring in everything you've played on YouTube."
            }
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button onClick={() => onNavigate("settings")}>
                  Connect Spotify
                </Button>
                <Button variant="secondary" onClick={() => setShowImport(true)}>
                  Import from YouTube
                </Button>
              </div>
            }
          />
        )}
      </div>
    );
  }

  const problem = connected
    ? syncError || spotify?.lastSyncError
    : spotify?.lastSyncError;

  return (
    <div>
      {header}

      {importPanel}

      {!connected && !problem && (
        <div className="mb-8 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
          <Headphones className="size-4 shrink-0" />
          <p className="flex-1">
            Connect Spotify to save what you play there automatically.
          </p>
          <Button
            variant="secondary"
            className="!py-1.5"
            onClick={() => onNavigate("settings")}
          >
            Connect Spotify
          </Button>
        </div>
      )}

      {problem && (
        <div
          role="status"
          className="mb-8 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-fg"
        >
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          <p className="flex-1">
            {connected ? `Last sync didn't work: ${problem}` : problem}
          </p>
          {!connected && (
            <Button
              variant="secondary"
              className="!py-1.5"
              onClick={() => onNavigate("settings")}
            >
              Connect Spotify
            </Button>
          )}
        </div>
      )}

      {summary && summary.plays > 0 && <WeekSummary summary={summary} />}

      {plays.length === 0 ? (
        <EmptyState
          icon={<Headphones className="size-5" />}
          title="No plays yet"
          description="Play something on Spotify, then refresh. Spotify can take a few minutes to report a play. Or import what you've played on YouTube."
        />
      ) : (
        groupByDay(plays).map((group) => (
          <section key={group.key} className="mb-8">
            <h2 className="mb-2 px-3 text-sm font-semibold text-muted">
              {group.label}
            </h2>
            <ol className="space-y-0.5">
              {group.plays.map((play) => {
                const current =
                  !!play.catalogTrack &&
                  audioPlayer.currentTrack?.id === play.catalogTrack.id;

                return (
                  <PlayRow
                    key={play.id}
                    play={play}
                    nowPlaying={
                      current
                        ? audioPlayer.isPlaying
                          ? "playing"
                          : "paused"
                        : null
                    }
                    embedOpen={embedPlayId === play.id}
                    onPlay={() => playHere(play)}
                    onToggleEmbed={() => toggleEmbed(play)}
                  />
                );
              })}
            </ol>
          </section>
        ))
      )}

      {nextBefore && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Show older plays"}
          </Button>
        </div>
      )}

      <div className="mt-10 space-y-1 text-center text-xs text-subtle">
        <p>
          Spotify only shares your last 50 plays, so Spotify history here starts
          {spotify?.connectedAt
            ? ` on ${longDate(spotify.connectedAt)}, when you connected.`
            : " when you connect."}
        </p>
        <p>
          {youtube?.latestPlayAt
            ? `YouTube plays run up to ${longDate(youtube.latestPlayAt)}, the end of your last Takeout file. Import a newer one to add recent plays; nothing is added twice.`
            : "YouTube plays come from a Google Takeout file you import."}
        </p>
      </div>
    </div>
  );
}

function WeekSummary({ summary }: { summary: HistorySummary }) {
  const topArtist = summary.topArtists[0];
  const topTrack = summary.topTracks[0];
  const youtubePlays = summary.playsBySource?.youtube ?? 0;
  const spotifyPlays = summary.plays - youtubePlays;

  return (
    <section className="mb-10" aria-labelledby="history-summary">
      <h2 id="history-summary" className="mb-3 text-lg font-semibold text-fg">
        Last {summary.days} days
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Plays"
          value={summary.plays.toLocaleString()}
          detail={
            youtubePlays > 0
              ? `${spotifyPlays.toLocaleString()} Spotify · ${youtubePlays.toLocaleString()} YouTube`
              : undefined
          }
        />
        {spotifyPlays > 0 && (
          <Stat
            label="Listening time"
            value={formatTotalDuration(summary.listeningMs / 1000)}
            detail={youtubePlays > 0 ? "Spotify only" : undefined}
          />
        )}
        {topArtist && (
          <Stat
            label="Top artist"
            value={topArtist.name}
            detail={`${topArtist.plays} ${topArtist.plays === 1 ? "play" : "plays"}`}
          />
        )}
        {topTrack && (
          <Stat
            label="Top track"
            value={topTrack.trackName}
            detail={`${topTrack.artistName} · ${topTrack.plays} ${
              topTrack.plays === 1 ? "play" : "plays"
            }`}
          />
        )}
      </div>
    </section>
  );
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="mt-1 truncate text-xl font-semibold text-fg" title={value}>
        {value}
      </p>
      {detail && (
        <p className="mt-0.5 truncate text-xs text-subtle" title={detail}>
          {detail}
        </p>
      )}
    </div>
  );
}

function PlayRow({
  play,
  nowPlaying,
  embedOpen,
  onPlay,
  onToggleEmbed,
}: {
  play: Play;
  /** Set when this row's song is the app player's current track. */
  nowPlaying: "playing" | "paused" | null;
  embedOpen: boolean;
  onPlay: () => void;
  onToggleEmbed: () => void;
}) {
  const source = playSource(play);
  const playedAt = new Date(play.playedAt);
  const playsHere = !!play.catalogTrack;
  const embeddable = !playsHere && canEmbed(play);
  const active = nowPlaying !== null || embedOpen;

  const actionLabel = playsHere
    ? `${nowPlaying === "playing" ? "Pause" : "Play"} ${play.trackName}`
    : embedOpen
      ? `Close the ${source.label} player`
      : `Play ${play.trackName} in ${source.label}'s player`;

  const song = (
    <>
      <span className="relative size-11 shrink-0">
        <Artwork
          src={play.albumImage}
          seed={play.albumName || play.trackName}
          label={play.albumName || play.trackName}
          className="size-11"
        />
        {(playsHere || embeddable) && (
          <span
            aria-hidden
            className={`absolute inset-0 flex items-center justify-center rounded-md bg-black/55 text-white transition ${
              active
                ? "opacity-100"
                : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
            }`}
          >
            {nowPlaying === "playing" ? (
              <Pause className="size-4 fill-current" />
            ) : embedOpen ? (
              <X className="size-4" />
            ) : (
              <PlayIcon className="size-4 fill-current" />
            )}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`flex items-center gap-2 font-medium ${
            nowPlaying ? "text-accent-text" : "text-fg"
          }`}
        >
          {nowPlaying === "playing" && <Equalizer className="shrink-0" />}
          <span className="truncate">{play.trackName}</span>
        </span>
        <span className="block truncate text-sm text-muted">
          {play.artistName}
          {play.albumName && (
            <span className="hidden md:inline"> · {play.albumName}</span>
          )}
          {playsHere && (
            <span className="text-accent-text sm:hidden"> · Plays here</span>
          )}
        </span>
      </span>
    </>
  );

  return (
    <li
      className={`rounded-lg transition ${active ? "bg-elevated" : "hover:bg-elevated"}`}
    >
      <div className="flex items-center gap-3 px-3 py-2 md:gap-4">
        {playsHere || embeddable ? (
          <button
            type="button"
            onClick={playsHere ? onPlay : onToggleEmbed}
            aria-label={actionLabel}
            aria-expanded={embeddable ? embedOpen : undefined}
            title={actionLabel}
            className="group flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-accent md:gap-4"
          >
            {song}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3 md:gap-4">
            {song}
          </div>
        )}
        {playsHere && (
          <span className="hidden shrink-0 rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-medium text-accent-text sm:inline-flex">
            Plays here
          </span>
        )}
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-elevated px-2.5 py-1 text-[11px] font-medium text-muted sm:inline-flex">
          <span
            className="size-1.5 rounded-full"
            style={{ backgroundColor: source.color }}
          />
          {source.label}
        </span>
        <time
          dateTime={play.playedAt}
          className="w-16 shrink-0 text-right text-xs tabular-nums text-subtle"
        >
          {playedAt.toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}
        </time>
        {source.url ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${source.linkLabel}: ${play.trackName}`}
            title={source.linkLabel}
            className="shrink-0 rounded-full p-2 text-subtle transition hover:bg-surface hover:text-fg"
          >
            <ExternalLink className="size-4" />
          </a>
        ) : (
          <span className="w-8 shrink-0" />
        )}
      </div>
      {embedOpen && (
        <div className="px-3 pb-3 md:pl-[4.75rem]">
          <EmbedPlayer play={play} />
        </div>
      )}
    </li>
  );
}
