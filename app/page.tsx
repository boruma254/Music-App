"use client";

import { useState, useEffect, useRef } from "react";
import Sidebar from "@/components/Sidebar";
import MobileNav from "@/components/MobileNav";
import MainContent from "@/components/MainContent";
import LoginModal from "@/components/LoginModal";
import AudioPlayer from "@/components/AudioPlayer";
import { NAV_ITEMS, type TabId } from "@/components/navigation";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { usePlayerShortcuts } from "@/hooks/usePlayerShortcuts";
import { authService } from "@/services/authService";
import { AUTH_EXPIRED_EVENT, session } from "@/services/apiClient";
import { spotifyService } from "@/services/spotifyService";

export default function Home() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  // False until the stored session has been read. Rendering LoginModal before
  // then would flash the login screen and let its effect consume a Spotify
  // ?code= meant for the Settings tab.
  const [sessionChecked, setSessionChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [userName, setUserName] = useState("");
  const audioPlayer = useAudioPlayer();

  usePlayerShortcuts(audioPlayer, isLoggedIn);

  // Restore user session on mount. The backend checks the token on every
  // request; if it has expired, AUTH_EXPIRED_EVENT below signs the user out.
  useEffect(() => {
    if (!session.isSignedIn()) {
      // Sign-ins from before session tokens existed must log in again.
      session.clear();
    } else {
      // localStorage exists only in the browser, so this can't happen during
      // the server render; reading it once after hydration is intended.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUserName(session.getUserName() || "");
      setIsLoggedIn(true);

      // Returning from Spotify OAuth: the Settings tab exchanges the code and
      // syncs listening history, so open it directly.
      const params = new URLSearchParams(window.location.search);
      if (
        params.has("code") ||
        params.has("spotify_code") ||
        params.has("error")
      ) {
        setActiveTab("settings");
      } else {
        // Deep link from other pages, e.g. /?tab=settings
        const requested = params.get("tab");
        const match = NAV_ITEMS.find((item) => item.id === requested);
        if (match) {
          setActiveTab(match.id);
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    }

    setSessionChecked(true);
  }, []);

  const handleLogin = (name: string) => {
    setUserName(name);
    setIsLoggedIn(true);
  };

  // Back to the login screen, dropping Spotify tokens so the next person on
  // this browser can't use them.
  const leaveApp = () => {
    spotifyService.clearTokens();
    audioPlayer.pause();

    setActiveTab("home");
    setIsLoggedIn(false);
    setUserName("");
  };

  const handleLogout = () => {
    // Ends the session here at once (so a reload doesn't sign the user back
    // in) and on the server.
    authService.logout().catch(() => {});
    leaveApp();
  };

  // The backend rejected the session: it expired or was logged out elsewhere.
  const leaveAppRef = useRef(leaveApp);
  useEffect(() => {
    leaveAppRef.current = leaveApp;
  });
  useEffect(() => {
    const onExpired = () => leaveAppRef.current();
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  if (!sessionChecked) {
    return <div className="h-dvh bg-canvas" />;
  }

  if (!isLoggedIn) {
    return <LoginModal onLogin={handleLogin} />;
  }

  return (
    <div className="flex h-dvh flex-col bg-canvas text-fg">
      <div className="flex min-h-0 flex-1">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          userName={userName}
          onLogout={handleLogout}
        />
        <main className="min-w-0 flex-1">
          <MainContent
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            audioPlayer={audioPlayer}
            userName={userName}
            onLogout={handleLogout}
          />
        </main>
      </div>
      <AudioPlayer player={audioPlayer} />
      <MobileNav activeTab={activeTab} setActiveTab={setActiveTab} />
    </div>
  );
}
