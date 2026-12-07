"use client";

import { useState, useEffect, type CSSProperties, type ReactNode } from "react";
import { Check, Info, LoaderCircle, LogOut, Moon, Sun } from "lucide-react";
import { spotifyService } from "@/services/spotifyService";
import { historyService } from "@/services/historyService";
import { messageOf } from "@/services/errors";
import { applyMotion, applyTheme } from "../ThemeProvider";
import Artwork from "../ui/Artwork";
import { Button, PageHeader, Toggle } from "../ui/primitives";

interface SettingsTabProps {
  settings?: {
    shuffleMode: boolean;
    repeatMode: "off" | "all" | "one";
    autoplayNextTrack: boolean;
    showAnimations: boolean;
    defaultVolume: number;
    theme: "dark" | "light";
  };
  onSettingsChange?: (settings: SettingsTabProps["settings"]) => void;
  userName?: string;
  onLogout?: () => void;
}

export default function SettingsTab({
  settings: initialSettings,
  onSettingsChange,
  userName,
  onLogout,
}: SettingsTabProps) {
  const [settings, setSettings] = useState(
    initialSettings || {
      shuffleMode: false,
      repeatMode: "off" as const,
      autoplayNextTrack: true,
      showAnimations: true,
      defaultVolume: 70,
      theme: "dark" as const,
    },
  );

  const [saved, setSaved] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyMessage, setSpotifyMessage] = useState("");
  // Disconnecting deletes the synced plays, so it asks first.
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  useEffect(() => {
    const savedSettings = localStorage.getItem("musicAppSettings");

    if (savedSettings) {
      try {
        setSettings(JSON.parse(savedSettings));
      } catch (err) {
        console.error("Failed to load settings:", err);
      }
    }

    // Check Spotify connection
    setSpotifyConnected(spotifyService.isAuthenticated());

    // Check if we just returned from Spotify
    const params = new URLSearchParams(window.location.search);

    // /api/auth/spotify/callback forwards these as ?spotify_code= and
    // ?spotify_state=; a redirect straight to the app uses Spotify's names.
    const code = params.get("code") || params.get("spotify_code");
    const state = params.get("state") || params.get("spotify_state");
    const error = params.get("error");

    if (error) {
      setSpotifyMessage("Spotify authorization was cancelled.");

      // Remove query parameters
      window.history.replaceState({}, "", window.location.pathname);

      return;
    }

    if (code) {
      handleSpotifyCallback(code, state);

      // Remove query parameters
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleSpotifyCallback = async (code: string, state: string | null) => {
    setSpotifyLoading(true);
    setSpotifyMessage("");

    try {
      // Link Spotify to the signed-in account (the server keeps the tokens)
      await spotifyService.handleCallback(code, state);

      setSpotifyConnected(true);

      try {
        // Automatically sync recent listening history
        const syncResult = await historyService.syncSpotify();

        const syncedCount = syncResult?.synced ?? 0;

        if (syncedCount > 0) {
          setSpotifyMessage(
            `Spotify connected successfully! ${syncedCount} listening records synced.`,
          );
        } else {
          setSpotifyMessage(
            "Spotify connected successfully! Listening history is up to date.",
          );
        }
      } catch (syncError) {
        // Spotify connection should still succeed even if history sync fails
        console.error("Spotify listening history sync error:", syncError);

        setSpotifyMessage(
          "Spotify connected successfully! Listening history sync will be retried later.",
        );
      }
    } catch (error) {
      console.error("Spotify callback error:", error);

      // A rejected link leaves any existing connection as it was.
      setSpotifyConnected(spotifyService.isAuthenticated());

      setSpotifyMessage(messageOf(error, "Failed to connect Spotify."));
    } finally {
      setSpotifyLoading(false);
    }
  };

  const handleConnectSpotify = async () => {
    setSpotifyLoading(true);
    setSpotifyMessage("");

    try {
      const data = await spotifyService.getAuthorizationUrl();

      if (!data?.authUrl) {
        throw new Error("Spotify authorization URL was not returned.");
      }

      window.location.href = data.authUrl;
    } catch (error) {
      console.error("Spotify connection error:", error);

      setSpotifyMessage(messageOf(error, "Failed to connect to Spotify."));

      setSpotifyLoading(false);
    }
  };

  const handleDisconnectSpotify = async () => {
    setSpotifyLoading(true);
    setSpotifyMessage("");

    try {
      // The server stops syncing and deletes the plays synced from Spotify.
      const { deletedPlays } = await spotifyService.disconnect();

      setSpotifyConnected(false);
      setConfirmingDisconnect(false);

      setSpotifyMessage(
        `Spotify disconnected successfully. ${deletedPlays === 1 ? "1 play" : `${deletedPlays} plays`} synced from Spotify ${deletedPlays === 1 ? "was" : "were"} deleted.`,
      );
    } catch (error) {
      console.error("Spotify disconnect error:", error);

      setSpotifyMessage(messageOf(error, "Failed to disconnect Spotify."));
    } finally {
      setSpotifyLoading(false);
    }
  };

  const handleSettingChange = <K extends keyof typeof settings>(
    key: K,
    value: (typeof settings)[K],
  ) => {
    const newSettings = {
      ...settings,
      [key]: value,
    };

    setSettings(newSettings);
    setSaved(false);

    if (key === "theme") {
      applyTheme(newSettings.theme);
    }
  };

  const handleSaveSettings = () => {
    localStorage.setItem("musicAppSettings", JSON.stringify(settings));

    localStorage.setItem("appTheme", settings.theme);

    applyTheme(settings.theme);

    applyMotion(settings.showAnimations);

    onSettingsChange?.(settings);

    setSaved(true);

    setTimeout(() => setSaved(false), 2000);
  };

  const handleResetSettings = () => {
    const defaultSettings = {
      shuffleMode: false,
      repeatMode: "off" as const,
      autoplayNextTrack: true,
      showAnimations: true,
      defaultVolume: 70,
      theme: "dark" as const,
    };

    setSettings(defaultSettings);

    localStorage.removeItem("musicAppSettings");

    localStorage.removeItem("appTheme");

    applyTheme("dark");

    applyMotion(true);

    setSaved(false);
  };

  const spotifyMessageIsSuccess = spotifyMessage
    .toLowerCase()
    .includes("successfully");

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Settings"
        subtitle="Your account, connections, playback and appearance."
      />

      <div className="space-y-6">
        {/* Account */}
        {userName && (
          <SettingsCard title="Account">
            <div className="flex flex-wrap items-center gap-4">
              <Artwork
                seed={userName}
                label={userName}
                shape="circle"
                className="size-12 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-fg">{userName}</p>
                <p className="text-sm text-muted">Signed in on this browser</p>
              </div>
              {onLogout && (
                <Button variant="secondary" onClick={onLogout}>
                  <LogOut className="size-4" />
                  Log out
                </Button>
              )}
            </div>
          </SettingsCard>
        )}

        {/* Spotify */}
        <SettingsCard
          title="Spotify"
          description="Connect your Spotify account to import playlists and analyze your listening history."
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className={`flex size-10 items-center justify-center rounded-full ${
                  spotifyConnected
                    ? "bg-success/15 text-success"
                    : "bg-elevated text-subtle"
                }`}
              >
                <SpotifyGlyph />
              </span>
              <div>
                <p className="font-medium text-fg">
                  {spotifyConnected ? "Connected" : "Not connected"}
                </p>
                <p className="text-sm text-muted">
                  {spotifyConnected
                    ? "Your Spotify account is connected."
                    : "Your Spotify account is not connected."}
                </p>
              </div>
            </div>

            {spotifyConnected ? (
              !confirmingDisconnect && (
                <Button
                  variant="danger"
                  onClick={() => setConfirmingDisconnect(true)}
                  disabled={spotifyLoading}
                >
                  Disconnect
                </Button>
              )
            ) : (
              <Button onClick={handleConnectSpotify} disabled={spotifyLoading}>
                {spotifyLoading && (
                  <LoaderCircle className="size-4 animate-spin" />
                )}
                {spotifyLoading ? "Connecting…" : "Connect Spotify"}
              </Button>
            )}
          </div>

          {spotifyConnected && confirmingDisconnect && (
            <div className="mt-5 rounded-lg border border-line bg-elevated p-4">
              <p className="text-sm text-fg">
                Disconnecting deletes every play synced from Spotify, from
                History and the Journal. Your YouTube history and what you
                wrote in the Journal stay.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  onClick={handleDisconnectSpotify}
                  disabled={spotifyLoading}
                >
                  {spotifyLoading && (
                    <LoaderCircle className="size-4 animate-spin" />
                  )}
                  Disconnect and delete
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setConfirmingDisconnect(false)}
                  disabled={spotifyLoading}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {spotifyMessage && (
            <div
              role="status"
              className={`mt-5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                spotifyMessageIsSuccess
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-line bg-elevated text-muted"
              }`}
            >
              {spotifyMessageIsSuccess ? (
                <Check className="mt-0.5 size-4 shrink-0" />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0" />
              )}
              {spotifyMessage}
            </div>
          )}
        </SettingsCard>

        {/* Playback */}
        <SettingsCard title="Playback">
          <SettingRow label="Shuffle mode" description="Randomize track order">
            <Toggle
              label="Shuffle mode"
              checked={settings.shuffleMode}
              onChange={(value) => handleSettingChange("shuffleMode", value)}
            />
          </SettingRow>

          <SettingRow label="Repeat mode" description="How tracks repeat">
            <select
              value={settings.repeatMode}
              onChange={(e) =>
                handleSettingChange(
                  "repeatMode",
                  e.target.value as "off" | "all" | "one",
                )
              }
              aria-label="Repeat mode"
              className="rounded-lg border border-line bg-elevated px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            >
              <option value="off">Off</option>
              <option value="all">Repeat all</option>
              <option value="one">Repeat one</option>
            </select>
          </SettingRow>

          <SettingRow
            label="Autoplay next track"
            description="Auto-play the next track"
          >
            <Toggle
              label="Autoplay next track"
              checked={settings.autoplayNextTrack}
              onChange={(value) =>
                handleSettingChange("autoplayNextTrack", value)
              }
            />
          </SettingRow>

          <SettingRow label="Default volume" description="Initial volume">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min="0"
                max="100"
                value={settings.defaultVolume}
                onChange={(e) =>
                  handleSettingChange("defaultVolume", parseInt(e.target.value))
                }
                aria-label="Default volume"
                className="range w-32"
                style={{ "--fill": `${settings.defaultVolume}%` } as CSSProperties}
              />
              <span className="w-10 text-right text-sm tabular-nums text-muted">
                {settings.defaultVolume}%
              </span>
            </div>
          </SettingRow>
        </SettingsCard>

        {/* Appearance */}
        <SettingsCard title="Appearance">
          <SettingRow label="Theme" description="Choose dark or light mode">
            <div
              role="radiogroup"
              aria-label="Theme"
              className="flex rounded-full bg-elevated p-1"
            >
              {(
                [
                  { value: "dark", label: "Dark", icon: Moon },
                  { value: "light", label: "Light", icon: Sun },
                ] as const
              ).map(({ value, label, icon: Icon }) => {
                const active = settings.theme === value;
                return (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSettingChange("theme", value)}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-surface text-fg shadow"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </SettingRow>

          <SettingRow
            label="Show animations"
            description="Motion in lists, cards and transitions"
          >
            <Toggle
              label="Show animations"
              checked={settings.showAnimations}
              onChange={(value) => handleSettingChange("showAnimations", value)}
            />
          </SettingRow>
        </SettingsCard>

        {/* Keyboard shortcuts */}
        <SettingsCard title="Keyboard shortcuts">
          <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Play / pause", ["Space"]],
              ["Seek 5 seconds", ["←", "→"]],
              ["Previous / next track", ["Shift", "← / →"]],
              ["Mute", ["M"]],
            ].map(([action, keys]) => (
              <div
                key={action as string}
                className="flex items-center justify-between gap-4"
              >
                <dt className="text-muted">{action}</dt>
                <dd className="flex gap-1">
                  {(keys as string[]).map((key) => (
                    <kbd
                      key={key}
                      className="rounded-md border border-line bg-elevated px-2 py-0.5 font-mono text-xs text-fg"
                    >
                      {key}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </SettingsCard>

        {/* About */}
        <SettingsCard title="About">
          <p className="text-sm text-fg">
            <span className="font-semibold">Music Browser</span>{" "}
            <span className="text-muted">v1.0.0</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            A modern music player built with Next.js
          </p>
        </SettingsCard>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button onClick={handleSaveSettings}>
            {saved && <Check className="size-4" />}
            {saved ? "Settings saved" : "Save settings"}
          </Button>
          <Button variant="ghost" onClick={handleResetSettings}>
            Reset to defaults
          </Button>
        </div>
      </div>
    </div>
  );
}

function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className={description ? "mt-5" : "mt-4"}>{children}</div>
    </section>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line py-4 first:pt-0 last:border-0 last:pb-0">
      <div>
        <p className="font-medium text-fg">{label}</p>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function SpotifyGlyph() {
  return (
    <svg className="size-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.42 1.56-.299.421-1.02.599-1.56.3z" />
    </svg>
  );
}
