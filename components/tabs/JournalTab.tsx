"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  LoaderCircle,
  Moon,
  RefreshCw,
} from "lucide-react";
import Artwork, { seedHue } from "../ui/Artwork";
import {
  Button,
  EmptyState,
  Skeleton,
  buttonClass,
  formatTotalDuration,
} from "../ui/primitives";
import type { TabId } from "../navigation";
import { useLoad } from "@/hooks/useLoad";
import { historyService } from "@/services/historyService";
import {
  MOODS,
  PLACES,
  fromDateKey,
  journalService,
  shiftDateKey,
  toDateKey,
  type DayTotals,
  type Journal,
  type JournalPlay,
  type JournalSession,
  type Memory,
  type MemoryRange,
  type PlaySource,
  type SessionChanges,
  type SourceType,
} from "@/services/journalService";

const SOURCE_LABELS: Record<SourceType, { many: string; one: string }> = {
  playlist: { many: "Playlists", one: "Playlist" },
  album: { many: "Albums", one: "Album" },
  artist: { many: "Artist pages", one: "Artist" },
  collection: { many: "Liked Songs", one: "Liked Songs" },
  youtube: { many: "YouTube", one: "YouTube" },
  other: { many: "Search & other", one: "Search & other" },
};

const RANGES: { value: MemoryRange; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

const SONGS_SHOWN = 6;
const NOTE_SAVE_DELAY_MS = 1000;
const CARD = "space-y-4 rounded-2xl border border-line bg-surface p-5";
const ICON_BUTTON =
  "grid size-10 place-items-center rounded-full border border-line bg-surface text-muted transition hover:text-fg disabled:opacity-40 disabled:hover:text-muted";

type SaveState = "idle" | "saving" | "saved" | "error";

/* ---------- Formatting ---------- */

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function percent(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 100) : 0;
}

function longListening(ms: number) {
  return formatTotalDuration(ms / 1000);
}

/** "2h 05m" for the day strip. */
function shortListening(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function longDate(key: string, withYear = false) {
  return fromDateKey(key).toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function shortDate(key: string) {
  return fromDateKey(key).toLocaleDateString([], {
    day: "numeric",
    month: "short",
  });
}

function weekday(key: string) {
  return fromDateKey(key).toLocaleDateString([], { weekday: "long" });
}

function openLabel(source: PlaySource) {
  return source === "youtube" ? "Watch on YouTube" : "Open in Spotify";
}

/** Listening time, or the number of plays when their length isn't known. */
function amount(listeningMs: number, plays: number) {
  if (listeningMs) return longListening(listeningMs);
  return plays ? plural(plays, "play") : "No listening";
}

function partOfDay(iso: string) {
  const hour = new Date(iso).getHours();
  if (hour < 5) return "Late night";
  if (hour < 10) return "Morning";
  if (hour < 12) return "Late morning";
  if (hour < 17) return "Afternoon";
  if (hour < 21) return "Evening";
  return "Night";
}

/** The albums these plays came from, most played first, each once. */
function albumsOf(plays: JournalPlay[]) {
  const albums = new Map<
    string,
    { image: string | null; name: string; plays: number }
  >();

  for (const play of plays) {
    // YouTube plays have no album; the video stands in for one.
    const name = play.albumName || play.trackName;
    const key = play.albumImage || name;
    const album = albums.get(key) ?? {
      image: play.albumImage,
      name,
      plays: 0,
    };
    album.plays += 1;
    albums.set(key, album);
  }

  return [...albums.values()].sort((a, b) => b.plays - a.plays);
}

/* ---------- The tab ---------- */

export default function JournalTab({
  onNavigate,
}: {
  onNavigate: (tab: TabId) => void;
}) {
  const today = useMemo(() => toDateKey(new Date()), []);
  // The strip shows the 7 days ending at `end`; `date` is the one open.
  const [end, setEnd] = useState(today);
  const [date, setDate] = useState(today);
  const { data, error, loading, reload } = useLoad(
    () => journalService.get(date, end),
    `${date}|${end}`,
  );
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const sync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const result = await historyService.syncSpotify();
      if (result.synced > 0) reload();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const showWeekEnding = (newEnd: string) => {
    setEnd(newEnd);
    setDate(newEnd);
  };

  const syncButton = (
    <Button variant="ghost" onClick={sync} disabled={syncing}>
      {syncing ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : (
        <RefreshCw className="size-4" />
      )}
      {syncing ? "Syncing…" : "Sync now"}
    </Button>
  );

  if (!data) {
    if (error) {
      return (
        <EmptyState
          tone="error"
          icon={<CircleAlert className="size-6" />}
          title="Couldn't load your journal"
          description={error}
          action={
            <Button variant="secondary" onClick={() => reload()}>
              Try again
            </Button>
          }
        />
      );
    }
    return <JournalSkeleton />;
  }

  if (!data.historyStartsAt) {
    return data.spotifyConnected ? (
      <EmptyState
        icon={<BookOpen className="size-6" />}
        title="Nothing here yet"
        description="Songs you play on Spotify show up here within half an hour."
        action={syncButton}
      />
    ) : (
      <EmptyState
        icon={<BookOpen className="size-6" />}
        title="Your journal fills itself in"
        description="Connect Spotify and every song you play is saved here, grouped into listening sessions you can write about."
        action={
          <Button onClick={() => onNavigate("settings")}>
            Connect Spotify
          </Button>
        }
      />
    );
  }

  const { day } = data;
  const isToday = data.date === today;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-accent-text">
            Listening journal{isToday ? " · Today" : ""}
          </p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-fg md:text-4xl">
            {longDate(data.date)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.spotifyConnected && syncButton}
          <div className="flex items-center gap-1">
            <button
              aria-label="Previous week"
              onClick={() => showWeekEnding(shiftDateKey(end, -7))}
              className={ICON_BUTTON}
            >
              <ChevronLeft className="size-5" />
            </button>
            <span className="min-w-28 text-center text-sm tabular-nums text-muted">
              {shortDate(data.week[0].date)} – {shortDate(data.end)}
            </span>
            <button
              aria-label="Next week"
              disabled={end >= today}
              onClick={() => {
                const next = shiftDateKey(end, 7);
                showWeekEnding(next > today ? today : next);
              }}
              className={ICON_BUTTON}
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
        </div>
      </header>

      {!data.spotifyConnected && (
        <Notice>
          Spotify isn&apos;t connected, so new plays aren&apos;t being saved.{" "}
          <button
            onClick={() => onNavigate("settings")}
            className="font-semibold text-accent-text hover:underline"
          >
            Connect it in Settings
          </button>
        </Notice>
      )}
      {(error || syncError) && <Notice tone="error">{error || syncError}</Notice>}

      <WeekStrip week={data.week} selected={date} onSelect={setDate} />

      <div
        aria-busy={loading}
        className={`grid items-start gap-6 transition-opacity xl:grid-cols-[minmax(0,1fr)_20rem] ${
          loading ? "opacity-60" : ""
        }`}
      >
        <div className="min-w-0 space-y-6">
          <DaySummary key={data.date} date={data.date} day={day} />

          <section aria-labelledby="sessions-heading" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2
                id="sessions-heading"
                className="text-lg font-semibold text-fg"
              >
                Sessions
              </h2>
              <p className="text-sm text-muted">
                A new session starts after 30 minutes of quiet.
              </p>
            </div>
            {day.sessions.length === 0 ? (
              <QuietDay date={data.date} />
            ) : (
              <SessionList key={data.date} sessions={day.sessions} />
            )}
          </section>
        </div>

        <aside className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          <OnThisDay
            key={data.date}
            memories={data.onThisDay}
            historyStartsAt={data.historyStartsAt}
          />
          <Sources date={data.date} isToday={isToday} day={day} />
          <ExplorerScore
            date={data.date}
            day={day}
            week={data.week}
            historyStartsAt={data.historyStartsAt}
          />
        </aside>
      </div>
    </div>
  );
}

/* ---------- Pieces ---------- */

function Notice({
  children,
  tone = "warning",
}: {
  children: ReactNode;
  tone?: "warning" | "error";
}) {
  return (
    <p
      role={tone === "error" ? "alert" : undefined}
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-4 py-3 text-sm text-fg ${
        tone === "error"
          ? "border-danger/30 bg-danger/10"
          : "border-warning/30 bg-warning/10"
      }`}
    >
      <CircleAlert
        className={`size-4 shrink-0 ${tone === "error" ? "text-danger" : "text-warning"}`}
      />
      {children}
    </p>
  );
}

function WeekStrip({
  week,
  selected,
  onSelect,
}: {
  week: DayTotals[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  // Bars count plays, which works for YouTube plays too (they have no length).
  const most = Math.max(1, ...week.map((d) => d.plays));

  return (
    <div
      role="group"
      aria-label="Days this week"
      className="grid grid-cols-7 gap-1.5 sm:gap-2"
    >
      {week.map((d) => {
        const active = d.date === selected;
        const day = fromDateKey(d.date);

        return (
          <button
            key={d.date}
            onClick={() => onSelect(d.date)}
            aria-pressed={active}
            aria-label={`${longDate(d.date)}: ${
              d.plays ? amount(d.listeningMs, d.plays) : "nothing played"
            }`}
            className={`flex flex-col items-center gap-1.5 rounded-2xl border px-1 pb-2.5 pt-3 transition ${
              active
                ? "border-accent bg-elevated"
                : "border-line bg-surface hover:border-subtle"
            }`}
          >
            <span
              className={`text-xs font-semibold ${active ? "text-accent-text" : "text-muted"}`}
            >
              {day.toLocaleDateString([], { weekday: "short" })}
            </span>
            <span className="text-lg font-medium tabular-nums text-fg">
              {day.getDate()}
            </span>
            <span aria-hidden className="flex h-10 items-end">
              <span
                className={`w-4 rounded ${
                  !d.plays ? "bg-line" : active ? "bg-accent" : "bg-accent/40"
                }`}
                style={{
                  height: d.plays
                    ? Math.max(6, Math.round((d.plays / most) * 40))
                    : 3,
                }}
              />
            </span>
            <span className="font-mono text-[11px] tabular-nums text-muted">
              {d.listeningMs || !d.plays
                ? shortListening(d.listeningMs)
                : `${d.plays}×`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  return (
    <span aria-live="polite" className="text-xs text-muted">
      {state === "saving" && "Saving…"}
      {state === "saved" && (
        <span className="inline-flex items-center gap-1">
          <Check className="size-3.5 text-success" /> Saved
        </span>
      )}
      {state === "error" && (
        <span className="text-danger">Couldn&apos;t save. Try again.</span>
      )}
    </span>
  );
}

/** A cover for the day: the artwork of its most-played albums. */
function DayCover({
  date,
  plays,
  listeningMs,
}: {
  date: string;
  plays: JournalPlay[];
  listeningMs: number;
}) {
  const albums = useMemo(() => albumsOf(plays), [plays]);
  const images = albums.flatMap((album) => (album.image ? [album.image] : []));
  const tiles = images.length >= 4 ? images.slice(0, 4) : images.slice(0, 1);

  // Without artwork, blend colours generated from the albums' names.
  const hues = albums.slice(0, 3).map((album) => seedHue(album.name));
  const generated = hues.length
    ? `radial-gradient(circle at 20% 15%, hsl(${hues[0]} 80% 60%), transparent 55%), radial-gradient(circle at 85% 40%, hsl(${hues[1] ?? hues[0] + 60} 70% 50%), transparent 50%), radial-gradient(circle at 35% 95%, hsl(${hues[2] ?? hues[0] + 140} 75% 45%), transparent 60%), rgb(var(--elevated))`
    : undefined;

  return (
    <div
      role="img"
      aria-label={`Cover for ${longDate(date)}${
        albums.length ? ", made from the artwork of what you played" : ""
      }`}
      className="relative aspect-square w-32 shrink-0 self-start overflow-hidden rounded-xl bg-elevated sm:w-40"
      style={tiles.length ? undefined : { background: generated }}
    >
      {tiles.length > 0 && (
        <div
          className={`grid size-full ${tiles.length === 4 ? "grid-cols-2" : ""}`}
        >
          {tiles.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" className="size-full object-cover" />
          ))}
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/25" />
      <div className="absolute inset-0 flex flex-col justify-between p-3 text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.5)]">
        <span className="font-mono text-xs uppercase tracking-wider">
          {shortDate(date)}
        </span>
        <span>
          <span className="block text-lg font-bold tracking-tight sm:text-xl">
            {weekday(date)}
          </span>
          <span className="font-mono text-xs">
            {amount(listeningMs, plays.length)}
          </span>
        </span>
      </div>
    </div>
  );
}

function DaySummary({ date, day }: { date: string; day: Journal["day"] }) {
  const [title, setTitle] = useState(day.title);
  const [savedTitle, setSavedTitle] = useState(day.title);
  const [state, setState] = useState<SaveState>("idle");
  const plays = useMemo(
    () => day.sessions.flatMap((session) => session.plays),
    [day.sessions],
  );

  const save = async () => {
    const next = title.trim();
    if (next === savedTitle) return;
    setState("saving");
    try {
      const result = await journalService.saveTitle(date, next);
      setSavedTitle(result.title);
      setTitle(result.title);
      setState("saved");
    } catch {
      setState("error");
    }
  };

  const stats = [
    { label: "Listening", value: day.listeningMs ? longListening(day.listeningMs) : day.plays ? "–" : "0 min" },
    { label: "Songs played", value: String(day.plays) },
    { label: "First listens", value: String(day.firstListens) },
    { label: "Sessions", value: String(day.sessions.length) },
  ];

  return (
    <section
      aria-label="Day summary"
      className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:flex-row"
    >
      <DayCover date={date} plays={plays} listeningMs={day.listeningMs} />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="journal-day-title"
              className="text-xs font-semibold text-muted"
            >
              Name this day
            </label>
            <SaveStatus state={state} />
          </div>
          <input
            id="journal-day-title"
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              setState("idle");
            }}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            placeholder="Give it a title"
            className="mt-1 w-full border-0 border-b border-dashed border-line bg-transparent pb-2 pt-1 text-2xl font-bold tracking-tight text-fg placeholder:text-muted focus:border-solid focus:border-accent focus:outline-none"
          />
        </div>
        <dl className="flex flex-wrap gap-x-7 gap-y-3">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted">{stat.label}</dt>
              <dd className="font-mono text-xl font-medium tabular-nums text-fg">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function QuietDay({ date }: { date: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <Moon className="size-6 text-muted" aria-hidden />
      <p className="font-semibold text-fg">Nothing played on {weekday(date)}</p>
      <p className="max-w-sm text-sm text-muted">
        Quiet days stay in the journal too. Give this one a title if you want
        to remember it.
      </p>
    </div>
  );
}

function SessionList({ sessions }: { sessions: JournalSession[] }) {
  const [openId, setOpenId] = useState<string | null>(sessions[0]?.id ?? null);

  return (
    <ol>
      {sessions.map((session, i) => (
        <SessionCard
          key={session.id}
          session={session}
          open={session.id === openId}
          last={i === sessions.length - 1}
          onToggle={() =>
            setOpenId((current) => (current === session.id ? null : session.id))
          }
        />
      ))}
    </ol>
  );
}

function Pill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "success";
}) {
  const tones = {
    neutral: "bg-elevated text-muted",
    accent: "bg-accent/15 text-accent-text",
    success: "bg-success/10 text-success",
  };

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

function ChipGroup<T extends string>({
  legend,
  options,
  value,
  onPick,
}: {
  legend: string;
  options: readonly T[];
  value: T | "";
  onPick: (option: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xs font-semibold text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = option === value;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(option)}
              className={`min-h-10 rounded-full border px-3.5 text-[13px] font-medium transition ${
                on
                  ? "border-accent bg-accent/20 text-fg"
                  : "border-line text-muted hover:border-subtle hover:text-fg"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PlayRow({ play }: { play: JournalPlay }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <Artwork
        src={play.albumImage}
        seed={play.albumName || play.trackName}
        label={play.albumName || play.trackName}
        className="size-9 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">
          {play.trackName}
        </span>
        <span className="block truncate text-[13px] text-muted">
          {play.artistName}
        </span>
      </span>
      {play.firstListen && (
        <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent-text">
          First listen
        </span>
      )}
      <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
        {clock(play.playedAt)}
      </span>
      {play.url ? (
        <a
          href={play.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${play.trackName}: ${openLabel(play.source)}`}
          className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-elevated hover:text-fg"
        >
          <ExternalLink className="size-4" />
        </a>
      ) : (
        <span aria-hidden className="size-8 shrink-0" />
      )}
    </li>
  );
}

function SessionCard({
  session,
  open,
  last,
  onToggle,
}: {
  session: JournalSession;
  open: boolean;
  last: boolean;
  onToggle: () => void;
}) {
  const [note, setNote] = useState(session.note);
  const [mood, setMood] = useState(session.mood);
  const [place, setPlace] = useState(session.place);
  const [state, setState] = useState<SaveState>("idle");
  const [showAll, setShowAll] = useState(false);

  // The note saves a moment after typing stops, on blur, and on unmount.
  const latestNote = useRef(session.note);
  const savedNote = useRef(session.note);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = async (changes: SessionChanges) => {
    setState("saving");
    try {
      await journalService.saveSession(session.id, changes);
      if (changes.note !== undefined) savedNote.current = changes.note;
      setState("saved");
    } catch {
      setState("error");
    }
  };

  const flushNote = () => {
    if (noteTimer.current) {
      clearTimeout(noteTimer.current);
      noteTimer.current = null;
    }
    if (latestNote.current !== savedNote.current) {
      void save({ note: latestNote.current });
    }
  };

  const flushRef = useRef(flushNote);
  useEffect(() => {
    flushRef.current = flushNote;
  });
  useEffect(() => () => flushRef.current(), []);

  const albums = albumsOf(session.plays).slice(0, 3);
  const { type, name } = session.context;
  const source = SOURCE_LABELS[type].one;
  const sourceLabel = name && type !== "collection" ? `${source} · ${name}` : source;
  const visible = showAll ? session.plays : session.plays.slice(0, SONGS_SHOWN);
  const panelId = `session-${session.id}`;

  return (
    <li className="flex gap-3.5">
      <div aria-hidden className="flex w-3 shrink-0 flex-col items-center">
        <span
          className={`mt-[1.6rem] size-2.5 rounded-full ${open ? "bg-accent" : "bg-subtle"}`}
        />
        {!last && <span className="mt-1 w-0.5 flex-1 bg-line" />}
      </div>

      <article
        className={`mb-3 min-w-0 flex-1 rounded-2xl border transition ${
          open ? "border-accent/40 bg-elevated/40" : "border-line bg-surface"
        }`}
      >
        <button
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-2xl px-4 py-3.5 text-left"
        >
          <span aria-hidden className="flex shrink-0">
            {albums.map((album, i) => (
              <Artwork
                key={album.image || album.name}
                src={album.image}
                seed={album.name}
                label={album.name}
                className={`size-9 ring-2 ring-surface ${i > 0 ? "-ml-3" : ""}`}
              />
            ))}
          </span>
          <span className="min-w-48 flex-1">
            <span className="block font-semibold text-fg">
              {partOfDay(session.startedAt)}
              <span className="ml-2 font-mono text-[13px] font-normal text-muted">
                {clock(session.startedAt)}–{clock(session.endedAt)}
              </span>
            </span>
            <span className="mt-0.5 block text-[13px] text-muted">
              {session.listeningMs > 0 &&
                `${longListening(session.listeningMs)} · `}
              {plural(session.plays.length, "song")}
              {session.firstListens > 0 &&
                ` · ${plural(session.firstListens, "first listen")}`}
            </span>
          </span>
          <span className="flex flex-wrap gap-1.5">
            <Pill>{sourceLabel}</Pill>
            {mood && <Pill tone="accent">{mood}</Pill>}
            {place && <Pill tone="success">{place}</Pill>}
          </span>
        </button>

        {!open && note && (
          <p className="mx-4 mb-3.5 rounded-lg bg-elevated px-3 py-2.5 text-[13px] leading-relaxed text-fg/85">
            {note}
          </p>
        )}

        {open && (
          <div id={panelId} className="space-y-5 border-t border-line p-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor={`${panelId}-note`}
                  className="text-xs font-semibold text-muted"
                >
                  Note
                </label>
                <SaveStatus state={state} />
              </div>
              <textarea
                id={`${panelId}-note`}
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  latestNote.current = e.target.value;
                  setState("idle");
                  if (noteTimer.current) clearTimeout(noteTimer.current);
                  noteTimer.current = setTimeout(flushNote, NOTE_SAVE_DELAY_MS);
                }}
                onBlur={flushNote}
                placeholder="What was going on? Where were you?"
                className="w-full resize-y rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm leading-relaxed text-fg placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
            </div>

            <ChipGroup
              legend="Mood"
              options={MOODS}
              value={mood}
              onPick={(option) => {
                const next = option === mood ? "" : option;
                setMood(next);
                void save({ mood: next });
              }}
            />
            <ChipGroup
              legend="Place"
              options={PLACES}
              value={place}
              onPick={(option) => {
                const next = option === place ? "" : option;
                setPlace(next);
                void save({ place: next });
              }}
            />

            <div>
              <h3 className="mb-1 text-xs font-semibold text-muted">
                Songs in this session
              </h3>
              <ol>
                {visible.map((play) => (
                  <PlayRow key={play.id} play={play} />
                ))}
              </ol>
              {session.plays.length > SONGS_SHOWN && (
                <button
                  onClick={() => setShowAll((all) => !all)}
                  className="mt-1 text-sm font-medium text-accent-text hover:underline"
                >
                  {showAll
                    ? "Show fewer"
                    : `Show all ${session.plays.length} songs`}
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    </li>
  );
}

function hasContent(memory: Memory) {
  return memory.plays > 0 || !!memory.title || !!memory.note;
}

function OnThisDay({
  memories,
  historyStartsAt,
}: {
  memories: Journal["onThisDay"];
  historyStartsAt: string;
}) {
  // Open on the furthest-back day that has something to show.
  const [range, setRange] = useState<MemoryRange>(
    () =>
      (["year", "month", "week"] as const).find((r) => hasContent(memories[r])) ??
      "week",
  );
  const memory = memories[range];
  const historyStart = toDateKey(new Date(historyStartsAt));
  const top = memory.topTrack;

  let body: ReactNode;

  if (memory.date < historyStart) {
    body = (
      <p className="text-sm leading-relaxed text-muted">
        Your history starts on {longDate(historyStart, true)}, so there&apos;s
        nothing from this day yet.
      </p>
    );
  } else if (!hasContent(memory)) {
    body = <p className="text-sm text-muted">Nothing played that day.</p>;
  } else {
    body = (
      <>
        {memory.title && (
          <p className="text-sm text-fg">
            You called it <span className="font-semibold">“{memory.title}”</span>
          </p>
        )}
        {top && (
          <>
            <div className="flex items-center gap-3">
              <Artwork
                src={top.albumImage}
                seed={top.trackName}
                label={top.trackName}
                className="size-14 shrink-0"
              />
              <div className="min-w-0">
                <p className="truncate font-semibold text-fg">{top.trackName}</p>
                <p className="truncate text-sm text-muted">{top.artistName}</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-fg/85">
              {top.plays > 1
                ? `Most played that day: ${top.plays} of your ${plural(memory.plays, "play")}.`
                : `One of ${plural(memory.plays, "song")} you played that day.`}
            </p>
          </>
        )}
        {memory.note && (
          <blockquote className="rounded-lg bg-elevated px-3 py-2.5 text-sm leading-relaxed text-fg">
            <span className="mb-0.5 block text-xs text-muted">You wrote</span>
            {memory.note}
          </blockquote>
        )}
        {top?.url && (
          <a
            href={top.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("secondary", "w-fit")}
          >
            <ExternalLink className="size-4" />
            {openLabel(top.source)}
          </a>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="on-this-day-heading" className={CARD}>
      <h2 id="on-this-day-heading" className="text-base font-semibold text-fg">
        On this day
      </h2>
      <div
        role="group"
        aria-label="How far back"
        className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1"
      >
        {RANGES.map((option) => {
          const on = option.value === range;
          return (
            <button
              key={option.value}
              aria-pressed={on}
              onClick={() => setRange(option.value)}
              className={`min-h-9 rounded-lg text-[13px] font-medium transition ${
                on ? "bg-elevated text-fg" : "text-muted hover:text-fg"
              }`}
            >
              A {option.label.toLowerCase()} ago
            </button>
          );
        })}
      </div>
      <p className="font-mono text-xs text-muted">
        {longDate(memory.date, true)}
      </p>
      {body}
    </section>
  );
}

function Sources({
  date,
  isToday,
  day,
}: {
  date: string;
  isToday: boolean;
  day: Journal["day"];
}) {
  const top = day.sources[0];
  const when = isToday ? "today" : `on ${weekday(date)}`;

  return (
    <section aria-labelledby="sources-heading" className={CARD}>
      <div>
        <h2 id="sources-heading" className="text-base font-semibold text-fg">
          How you found it
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {top
            ? `${SOURCE_LABELS[top.type].many} gave you the most songs ${when}.`
            : `Nothing played ${when}.`}
        </p>
      </div>
      {day.sources.length > 0 && (
        <ul className="space-y-3">
          {day.sources.map((source) => {
            const share = percent(source.plays, day.plays);
            return (
              <li key={source.type}>
                <div className="mb-1.5 flex justify-between gap-2 text-[13px]">
                  <span className="text-fg">{SOURCE_LABELS[source.type].many}</span>
                  <span className="font-mono tabular-nums text-muted">
                    {plural(source.plays, "song")} · {share}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-elevated">
                  <div
                    className="h-1.5 rounded-full bg-accent"
                    style={{ width: `${share}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ExplorerScore({
  date,
  day,
  week,
  historyStartsAt,
}: {
  date: string;
  day: Journal["day"];
  week: DayTotals[];
  historyStartsAt: string;
}) {
  const score = percent(day.firstListens, day.plays);
  const weekPlays = week.reduce((sum, d) => sum + d.plays, 0);
  const weekScore = percent(
    week.reduce((sum, d) => sum + d.firstListens, 0),
    weekPlays,
  );
  // Half your plays being new already counts as fully exploring.
  const position = (value: number) => `${Math.min(value * 2, 100)}%`;
  const label = score < 8 ? "Comfort zone" : score < 20 ? "Balanced" : "Explorer";
  const historyStart = toDateKey(new Date(historyStartsAt));
  const historyIsNew = shiftDateKey(historyStart, 14) > date;

  return (
    <section aria-labelledby="explorer-heading" className={CARD}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="explorer-heading" className="text-base font-semibold text-fg">
          Explorer score
        </h2>
        {day.plays > 0 && (
          <span className="text-sm font-semibold text-accent-text">{label}</span>
        )}
      </div>
      <p className="flex items-baseline gap-2">
        <span className="font-mono text-4xl font-medium tracking-tight text-fg">
          {day.plays ? `${score}%` : "–"}
        </span>
        <span className="text-sm text-muted">first listens</span>
      </p>
      <div aria-hidden>
        <div className="relative h-2 rounded-full bg-elevated">
          {weekPlays > 0 && (
            <span
              className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 bg-muted"
              style={{ left: position(weekScore) }}
            />
          )}
          {day.plays > 0 && (
            <span
              className="absolute -top-[5px] size-[18px] -translate-x-1/2 rounded-full border-[3px] border-surface bg-accent"
              style={{ left: position(score) }}
            />
          )}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted">
          <span>Comfort zone</span>
          <span>Explorer</span>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-fg/85">
        {day.plays
          ? `${day.firstListens} of your ${plural(day.plays, "play")} ${
              day.firstListens === 1 ? "was a song" : "were songs"
            } you'd never played before. `
          : "Nothing played, so no score for this day. "}
        {weekPlays > 0 && `The line marks your 7-day average of ${weekScore}%.`}
      </p>
      {historyIsNew && (
        <p className="text-xs leading-relaxed text-muted">
          First listens count from {longDate(historyStart, true)}, when your
          history starts, so the first days look more adventurous than they
          were.
        </p>
      )}
    </section>
  );
}

function JournalSkeleton() {
  return (
    <div className="space-y-6" aria-busy aria-label="Loading your journal">
      <Skeleton className="h-16 w-72" />
      <div className="grid grid-cols-7 gap-2">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
