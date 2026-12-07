"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileJson, LoaderCircle, Trash2, X } from "lucide-react";
import { Button, Toggle } from "./ui/primitives";
import {
  historyService,
  type YouTubeImportResult,
  type YouTubeImports,
} from "@/services/historyService";
import {
  readTakeoutFile,
  TakeoutError,
  type TakeoutPlay,
  type TakeoutScan,
} from "@/services/youtubeTakeout";

// Takeout with only YouTube selected.
const TAKEOUT_URL =
  "https://takeout.google.com/settings/takeout/custom/youtube";
const YOUTUBE_RED = "#FF0033";

type Step =
  | { name: "pick" }
  | { name: "reading" }
  | { name: "ready"; scan: TakeoutScan; fileName: string }
  | { name: "importing"; total: number; saved: number }
  | { name: "done"; result: YouTubeImportResult };

type Message = { tone: "error" | "info"; text: string };

function count(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function monthYear(iso: string) {
  return new Date(iso).toLocaleDateString([], {
    month: "short",
    year: "numeric",
  });
}

/** "Mar 2019 – Dec 2026" for plays listed newest first. */
function dateRange(plays: TakeoutPlay[]) {
  if (plays.length === 0) return "";
  const from = monthYear(plays[plays.length - 1].playedAt);
  const to = monthYear(plays[0].playedAt);
  return from === to ? from : `${from} – ${to}`;
}

function newestFirst(a: TakeoutPlay, b: TakeoutPlay) {
  return b.playedAt.localeCompare(a.playedAt);
}

export default function YouTubeImport({
  imports,
  onChange,
  onClose,
}: {
  /** What has been imported before, from the history summary. */
  imports?: YouTubeImports;
  /** Called after plays were added or removed, to reload the history. */
  onChange: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ name: "pick" });
  const [includeOther, setIncludeOther] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<AbortController | null>(null);

  // Closing the History tab stops an import; what was saved stays.
  useEffect(() => () => importRef.current?.abort(), []);

  const readFile = async (file: File | undefined) => {
    if (!file) return;

    setMessage(null);
    setConfirmRemove(false);
    setStep({ name: "reading" });

    try {
      const scan = await readTakeoutFile(file);
      setIncludeOther(false);
      setStep({ name: "ready", scan, fileName: file.name });
    } catch (err) {
      setStep({ name: "pick" });
      setMessage({
        tone: "error",
        text:
          err instanceof TakeoutError
            ? err.message
            : "Couldn't read that file. Choose watch-history.json.",
      });
    }
  };

  const startImport = async (scan: TakeoutScan, fileName: string) => {
    const plays = includeOther
      ? [...scan.music, ...scan.other].sort(newestFirst)
      : scan.music;
    const controller = new AbortController();
    importRef.current = controller;

    setMessage(null);
    setStep({ name: "importing", total: plays.length, saved: 0 });

    try {
      const result = await historyService.importYouTube(plays, {
        signal: controller.signal,
        onProgress: (saved) =>
          setStep({ name: "importing", total: plays.length, saved }),
      });
      setStep({ name: "done", result });
    } catch (err) {
      if (controller.signal.aborted) {
        setStep({ name: "pick" });
        setMessage({
          tone: "info",
          text: "Import stopped. Plays saved so far are kept; import the same file again to add the rest.",
        });
      } else {
        setStep({ name: "ready", scan, fileName });
        setMessage({
          tone: "error",
          text: `${err instanceof Error ? err.message : "Import failed"}. Plays saved so far are kept; try again to add the rest.`,
        });
      }
    } finally {
      importRef.current = null;
      onChange();
    }
  };

  const remove = async () => {
    setRemoving(true);
    setMessage(null);

    try {
      const { removed } = await historyService.removeYouTube();
      setConfirmRemove(false);
      setStep({ name: "pick" });
      setMessage({
        tone: "info",
        text: `Removed ${count(removed, "YouTube play")}.`,
      });
      onChange();
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Couldn't remove them",
      });
    } finally {
      setRemoving(false);
    }
  };

  const pickAgain = () => {
    setMessage(null);
    setStep({ name: "pick" });
    inputRef.current?.click();
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    readFile(event.dataTransfer.files[0]);
  };

  const importing = step.name === "importing";

  return (
    <section
      aria-labelledby="youtube-import-title"
      className="mb-8 rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `${YOUTUBE_RED}1f`, color: YOUTUBE_RED }}
          >
            <FileJson className="size-4" />
          </span>
          <div>
            <h2 id="youtube-import-title" className="font-semibold text-fg">
              Import your YouTube history
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              YouTube doesn&apos;t share watch history with apps, so it comes
              from a Google Takeout file. The file is read on this device; only
              the plays you choose are saved.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={importing}
          aria-label="Close YouTube import"
          className="shrink-0 rounded-full p-2 text-subtle transition hover:bg-elevated hover:text-fg disabled:opacity-40"
        >
          <X className="size-4" />
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          readFile(event.target.files?.[0]);
          // Let the same file be picked again after a failed read.
          event.target.value = "";
        }}
      />

      {step.name === "pick" && (
        <>
          <ol className="mb-5 list-decimal space-y-1.5 pl-5 text-sm text-muted marker:text-subtle">
            <li>
              Open{" "}
              <a
                href={TAKEOUT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-text underline-offset-2 hover:underline"
              >
                Google Takeout
              </a>{" "}
              (only YouTube is selected).
            </li>
            <li>
              In <span className="text-fg">All YouTube data included</span>,
              keep only <span className="text-fg">history</span>. In{" "}
              <span className="text-fg">Multiple formats</span>, set History to{" "}
              <span className="text-fg">JSON</span>.
            </li>
            <li>Create the export, then download and unzip it.</li>
            <li>
              Choose <span className="text-fg">watch-history.json</span> from
              the <span className="text-fg">YouTube and YouTube Music</span> ›{" "}
              <span className="text-fg">history</span> folder.
            </li>
          </ol>
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
            className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-6 text-center"
          >
            <Button onClick={() => inputRef.current?.click()}>
              Choose watch-history.json
            </Button>
            <p className="text-xs text-subtle">or drop it here</p>
          </div>
        </>
      )}

      {step.name === "reading" && (
        <p
          role="status"
          className="flex items-center gap-2 py-6 text-sm text-muted"
        >
          <LoaderCircle className="size-4 animate-spin" />
          Reading your file…
        </p>
      )}

      {step.name === "ready" && (
        <ReadyStep
          scan={step.scan}
          fileName={step.fileName}
          includeOther={includeOther}
          onIncludeOther={setIncludeOther}
          onImport={() => startImport(step.scan, step.fileName)}
          onPickAgain={pickAgain}
        />
      )}

      {step.name === "importing" && (
        <div>
          <div className="mb-2 flex justify-between gap-4 text-sm">
            <span className="text-fg">Saving your plays…</span>
            <span className="tabular-nums text-muted">
              {step.saved.toLocaleString()} of {step.total.toLocaleString()}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Import progress"
            aria-valuemin={0}
            aria-valuemax={step.total}
            aria-valuenow={step.saved}
            className="h-2 overflow-hidden rounded-full bg-elevated"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width]"
              style={{ width: `${(step.saved / step.total) * 100}%` }}
            />
          </div>
          <Button
            variant="ghost"
            className="mt-4"
            onClick={() => importRef.current?.abort()}
          >
            Stop
          </Button>
        </div>
      )}

      {step.name === "done" && (
        <div>
          <p className="font-medium text-fg" role="status">
            {step.result.added > 0
              ? `Added ${count(step.result.added, "play")} to your history.`
              : "Everything in this file was already in your history."}
          </p>
          {step.result.added > 0 && step.result.skipped > 0 && (
            <p className="mt-0.5 text-sm text-muted">
              {count(step.result.skipped, "play was", "plays were")} already
              there.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={onClose}>Done</Button>
            <Button variant="ghost" onClick={pickAgain}>
              Import another file
            </Button>
          </div>
        </div>
      )}

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={`mt-4 text-sm ${
            message.tone === "error" ? "text-danger" : "text-muted"
          }`}
        >
          {message.text}
        </p>
      )}

      {imports &&
        imports.plays > 0 &&
        (step.name === "pick" || step.name === "done") && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
            {confirmRemove ? (
              <>
                <p className="text-fg">
                  Remove all {count(imports.plays, "imported YouTube play")}?
                  Your Spotify history stays.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    className="!py-1.5"
                    onClick={remove}
                    disabled={removing}
                  >
                    {removing ? "Removing…" : "Remove"}
                  </Button>
                  <Button
                    variant="ghost"
                    className="!py-1.5"
                    onClick={() => setConfirmRemove(false)}
                    disabled={removing}
                  >
                    Keep
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-muted">
                  {count(imports.plays, "YouTube play")} imported
                  {imports.latestPlayAt
                    ? `, up to ${new Date(
                        imports.latestPlayAt,
                      ).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}`
                    : ""}
                  .
                </p>
                <Button
                  variant="ghost"
                  className="!py-1.5"
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 className="size-4" />
                  Remove them
                </Button>
              </>
            )}
          </div>
        )}
    </section>
  );
}

function ReadyStep({
  scan,
  fileName,
  includeOther,
  onIncludeOther,
  onImport,
  onPickAgain,
}: {
  scan: TakeoutScan;
  fileName: string;
  includeOther: boolean;
  onIncludeOther: (include: boolean) => void;
  onImport: () => void;
  onPickAgain: () => void;
}) {
  const chosen = includeOther
    ? [...scan.music, ...scan.other].sort(newestFirst)
    : scan.music;

  return (
    <div>
      <div className="rounded-xl bg-elevated/60 px-4 py-3">
        <p className="font-medium text-fg">
          {scan.music.length > 0
            ? `${count(scan.music.length, "song or music video", "songs and music videos")}`
            : "No music found in this file"}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted">
          {[dateRange(scan.music), fileName].filter(Boolean).join(" · ")}
        </p>
      </div>

      {scan.other.length > 0 && (
        <div className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3">
          <div>
            <p className="text-sm font-medium text-fg">
              Also import {count(scan.other.length, "other video")}
            </p>
            <p className="text-xs text-muted">
              Videos that don&apos;t look like music, such as vlogs and
              tutorials.
            </p>
          </div>
          <Toggle
            checked={includeOther}
            onChange={onIncludeOther}
            label="Also import other videos"
          />
        </div>
      )}

      {scan.skipped > 0 && (
        <p className="mt-3 text-xs text-subtle">
          {count(scan.skipped, "ad or removed video", "ads and removed videos")}{" "}
          left out.
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={onImport} disabled={chosen.length === 0}>
          Import {count(chosen.length, "play")}
        </Button>
        <Button variant="ghost" onClick={onPickAgain}>
          Choose another file
        </Button>
      </div>
    </div>
  );
}
