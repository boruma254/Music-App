import { useState, useRef, useEffect, useCallback } from "react";
import { Track } from "@/types";

type RepeatMode = "off" | "one" | "all";

interface AudioPlayerState {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playlist: Track[];
  currentTrackIndex: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  error: string | null;
}

const startPlayback = (audio: HTMLAudioElement) => {
  audio.play().catch((err: DOMException) => {
    // AbortError just means a newer src/play() superseded this one.
    if (err.name !== "AbortError") {
      console.error("Playback error:", err);
    }
  });
};

export const useAudioPlayer = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<AudioPlayerState>({
    currentTrack: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    playlist: [],
    currentTrackIndex: -1,
    shuffle: false,
    repeatMode: "all",
    error: null,
  });

  // The audio element and its listeners live for the whole lifetime of the
  // hook, so handlers read the latest state through this ref instead of
  // re-creating the element whenever state changes.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const play = useCallback((track: Track, playlist: Track[] = [track]) => {
    const audio = audioRef.current;
    if (!audio) return;

    const trackIndex = Math.max(
      0,
      playlist.findIndex((t) => t.id === track.id),
    );

    setState((prev) => ({
      ...prev,
      currentTrack: track,
      playlist,
      currentTrackIndex: trackIndex,
      currentTime: 0,
      duration: 0,
      error: track.url ? null : "This track has no playable audio.",
    }));

    if (!track.url) {
      audio.pause();
      audio.removeAttribute("src");
      return;
    }

    audio.src = track.url;
    startPlayback(audio);
  }, []);

  const playNext = useCallback(
    (fromEnded: boolean = false) => {
      const { currentTrackIndex, playlist, shuffle, repeatMode } =
        stateRef.current;
      if (!playlist.length) return;

      // If repeat is off, stop at end when track finishes naturally
      if (
        fromEnded &&
        repeatMode === "off" &&
        currentTrackIndex === playlist.length - 1
      ) {
        setState((prev) => ({ ...prev, currentTime: 0 }));
        return;
      }

      let nextIndex: number;
      if (shuffle && playlist.length > 1) {
        do {
          nextIndex = Math.floor(Math.random() * playlist.length);
        } while (nextIndex === currentTrackIndex);
      } else {
        nextIndex = currentTrackIndex + 1;
        if (nextIndex >= playlist.length) {
          nextIndex = repeatMode === "all" ? 0 : playlist.length - 1;
        }
      }

      const nextTrack = playlist[nextIndex];
      if (nextTrack) play(nextTrack, playlist);
    },
    [play],
  );

  const playPrevious = useCallback(() => {
    const { currentTrackIndex, playlist, shuffle } = stateRef.current;
    if (!playlist.length) return;

    let prevIndex: number;
    if (shuffle && playlist.length > 1) {
      do {
        prevIndex = Math.floor(Math.random() * playlist.length);
      } while (prevIndex === currentTrackIndex);
    } else {
      prevIndex =
        currentTrackIndex <= 0 ? playlist.length - 1 : currentTrackIndex - 1;
    }

    const prevTrack = playlist[prevIndex];
    if (prevTrack) play(prevTrack, playlist);
  }, [play]);

  // Create the audio element once.
  useEffect(() => {
    const audio = new Audio();
    audio.volume = stateRef.current.volume;
    audioRef.current = audio;

    const handleTimeUpdate = () =>
      setState((prev) => ({ ...prev, currentTime: audio.currentTime }));

    const handleLoadedMetadata = () =>
      setState((prev) => ({ ...prev, duration: audio.duration }));

    // isPlaying mirrors the element, so a rejected play() never leaves the
    // UI showing "playing".
    const handlePlay = () => setState((prev) => ({ ...prev, isPlaying: true }));
    const handlePause = () =>
      setState((prev) => ({ ...prev, isPlaying: false }));

    const handleError = () =>
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        error: "This track could not be played.",
      }));

    const handleEnded = () => {
      if (stateRef.current.repeatMode === "one") {
        audio.currentTime = 0;
        startPlayback(audio);
        return;
      }
      playNext(true);
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("error", handleError);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("error", handleError);
      audio.removeEventListener("ended", handleEnded);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [playNext]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (audio?.src) startPlayback(audio);
  }, []);

  // Hardware media keys, headphone buttons and OS "now playing" controls.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => resume()],
      ["pause", () => pause()],
      ["nexttrack", () => playNext()],
      ["previoustrack", () => playPrevious()],
      [
        "seekto",
        (details) => {
          const audio = audioRef.current;
          if (audio && details.seekTime != null) {
            audio.currentTime = details.seekTime;
          }
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Action not supported by this browser.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [pause, resume, playNext, playPrevious]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !state.currentTrack) return;
    const { name, artist, album, image } = state.currentTrack;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: name,
      artist,
      album: album || "",
      artwork: image ? [{ src: image }] : [],
    });
  }, [state.currentTrack]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = state.currentTrack
      ? state.isPlaying
        ? "playing"
        : "paused"
      : "none";
  }, [state.isPlaying, state.currentTrack]);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(time)) return;
    audio.currentTime = time;
    setState((prev) => ({ ...prev, currentTime: time }));
  }, []);

  /** Relative seek that reads the element, so rapid repeats accumulate. */
  const seekBy = useCallback((delta: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const time = Math.max(0, Math.min(audio.duration, audio.currentTime + delta));
    audio.currentTime = time;
    setState((prev) => ({ ...prev, currentTime: time }));
  }, []);

  // Volume to restore when unmuting.
  const lastAudibleVolume = useRef(1);

  const setVolume = useCallback((volume: number) => {
    const normalized = Math.max(0, Math.min(1, volume));
    if (normalized > 0) lastAudibleVolume.current = normalized;
    if (audioRef.current) audioRef.current.volume = normalized;
    setState((prev) => ({ ...prev, volume: normalized }));
  }, []);

  const toggleMute = useCallback(() => {
    setVolume(stateRef.current.volume > 0 ? 0 : lastAudibleVolume.current);
  }, [setVolume]);

  const toggleShuffle = useCallback(() => {
    setState((prev) => ({ ...prev, shuffle: !prev.shuffle }));
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setState((prev) => {
      const next: RepeatMode =
        prev.repeatMode === "all"
          ? "one"
          : prev.repeatMode === "one"
            ? "off"
            : "all";
      return { ...prev, repeatMode: next };
    });
  }, []);

  return {
    ...state,
    play,
    pause,
    resume,
    playNext,
    playPrevious,
    seek,
    seekBy,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
  };
};

export type AudioPlayerApi = ReturnType<typeof useAudioPlayer>;
