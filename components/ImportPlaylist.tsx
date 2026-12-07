"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  CircleAlert,
  Download,
  Link2,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { spotifyService } from "@/services/spotifyService";
import { apiFetch } from "@/services/apiClient";
import { messageOf } from "@/services/errors";
import { Button } from "./ui/primitives";

export default function ImportPlaylist() {
  const [spotifyUrl, setSpotifyUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const router = useRouter();

  /**
   * Extract playlist ID from a Spotify URL.
   *
   * Example:
   * https://open.spotify.com/playlist/37i9dQZF1DX...
   *
   * Returns:
   * 37i9dQZF1DX...
   */
  const extractPlaylistId = (url: string): string | null => {
    try {
      const cleanUrl = url.trim();

      // Support Spotify URI:
      // spotify:playlist:37i9dQZF1DX...
      if (cleanUrl.startsWith("spotify:playlist:")) {
        return cleanUrl.replace("spotify:playlist:", "").split("?")[0];
      }

      const parsedUrl = new URL(cleanUrl);

      if (parsedUrl.hostname !== "open.spotify.com") {
        return null;
      }

      const parts = parsedUrl.pathname.split("/").filter(Boolean);

      if (parts[0] !== "playlist" || !parts[1]) {
        return null;
      }

      return parts[1];
    } catch {
      return null;
    }
  };

  const importPlaylist = async () => {
    setMessage(null);

    // Check URL
    if (!spotifyUrl.trim()) {
      setMessage("Please paste a Spotify playlist URL.");
      return;
    }

    // Extract playlist ID
    const playlistId = extractPlaylistId(spotifyUrl);

    if (!playlistId) {
      setMessage(
        "Invalid Spotify playlist URL. Please paste a link such as https://open.spotify.com/playlist/...",
      );
      return;
    }

    // Get Spotify access token
    const token = spotifyService.getStoredAccessToken();

    if (!token) {
      setMessage("Please connect your Spotify account in Settings first.");
      return;
    }

    setLoading(true);

    try {
      /**
       * Get the user's Spotify playlists.
       *
       * This is currently used to find the playlist
       * and get its name/description.
       */
      const playlists = await spotifyService.getPlaylists(token, 50);

      const playlist = playlists.find((item) => item.id === playlistId);

      if (!playlist) {
        throw new Error(
          "This playlist could not be found in your connected Spotify account.",
        );
      }

      /**
       * Get tracks from Spotify.
       */
      const tracks = await spotifyService.getPlaylistTracks(
        token,
        playlistId,
        100,
      );

      if (!tracks || tracks.length === 0) {
        throw new Error(
          "This playlist does not contain any importable tracks.",
        );
      }

      /**
       * Convert Spotify tracks to your application's format.
       *
       * The backend already normalizes Spotify's response to
       * { id, name, artists[], album: { name, image }, durationMs, spotifyUrl, previewUrl }.
       */
      const formattedTracks = tracks
        .filter((track) => track && track.name)
        .map((track) => ({
          title: track.name,

          artist:
            track.artists
              ?.map((artist) => artist.name)
              .filter(Boolean)
              .join(", ") || "Unknown Artist",

          album: track.album?.name || "Unknown Album",

          duration: track.durationMs || 0,

          url:
            track.spotifyUrl ||
            (track.id ? `https://open.spotify.com/track/${track.id}` : ""),

          previewUrl: track.previewUrl || "",

          image: track.album?.image || "",
        }))
        // Local files in a Spotify playlist have no id or URL and can't be imported.
        .filter((track) => track.url);

      if (formattedTracks.length === 0) {
        throw new Error(
          "No valid tracks could be imported from this playlist.",
        );
      }

      /**
       * Send playlist to your backend. It's saved to the signed-in account.
       */
      const payload = {
        name: playlist.name || "Imported Spotify Playlist",

        description: playlist.description || "",

        isPublic: playlist.public || false,

        tracks: formattedTracks,
      };

      const response = await apiFetch("/api/playlists/import", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));

        throw new Error(errorData.error || "Failed to save the playlist.");
      }

      const data = await response.json();

      const importedCount = data.trackIds?.length ?? 0;

      setMessage(
        `Successfully imported "${data.name}" with ${importedCount} tracks.`,
      );

      /**
       * Return to home after successful import.
       */
      setTimeout(() => {
        router.push("/");
      }, 2000);
    } catch (error) {
      console.error("Spotify playlist import error:", error);

      setMessage(messageOf(error, "Failed to import Spotify playlist."));
    } finally {
      setLoading(false);
    }
  };

  const [isSpotifyConnected, setIsSpotifyConnected] = useState(true);
  useEffect(() => {
    setIsSpotifyConnected(!!spotifyService.getStoredAccessToken());
  }, []);

  const isSuccess = !!message?.toLowerCase().includes("successfully");

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-2xl shadow-black/10 sm:p-8">
      <div className="flex size-12 items-center justify-center rounded-xl bg-accent/15 text-accent-text">
        <Download className="size-6" />
      </div>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-fg">
        Import a Spotify playlist
      </h1>
      <p className="mt-1 text-sm text-muted">
        Paste a Spotify playlist link below to import the playlist into your
        Music App.
      </p>

      {!isSpotifyConnected && (
        <div className="mt-6 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <p>
            Connect your Spotify account in{" "}
            <Link href="/?tab=settings" className="font-semibold underline">
              Settings
            </Link>{" "}
            before importing a playlist.
          </p>
        </div>
      )}

      <label
        htmlFor="spotify-url"
        className="mb-1.5 mt-6 block text-sm font-medium text-fg"
      >
        Spotify playlist URL
      </label>
      <div className="relative">
        <Link2 className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        <input
          id="spotify-url"
          type="url"
          value={spotifyUrl}
          onChange={(e) => setSpotifyUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              importPlaylist();
            }
          }}
          placeholder="https://open.spotify.com/playlist/..."
          disabled={loading}
          className="w-full rounded-lg border border-line bg-canvas py-3 pl-10 pr-4 text-fg placeholder:text-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
        />
      </div>

      <Button
        onClick={importPlaylist}
        disabled={loading || !spotifyUrl.trim()}
        className="mt-4 w-full"
      >
        {loading && <LoaderCircle className="size-4 animate-spin" />}
        {loading ? "Importing playlist…" : "Import playlist"}
      </Button>

      {message && (
        <div
          role="status"
          className={`mt-5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
            isSuccess
              ? "border-success/30 bg-success/10 text-success"
              : "border-danger/30 bg-danger/10 text-danger"
          }`}
        >
          {isSuccess ? (
            <Check className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {message}
        </div>
      )}

      <div className="mt-8 border-t border-line pt-6">
        <p className="text-sm font-semibold text-fg">
          How to get your playlist link
        </p>
        <ol className="mt-3 space-y-2 text-sm text-muted">
          {[
            "Open Spotify.",
            "Open the playlist you want to import.",
            "Click the three dots (•••).",
            "Choose Share → Copy link to playlist.",
            "Paste the link above.",
          ].map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-elevated text-xs font-semibold text-fg">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
