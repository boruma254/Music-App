"use client";

import HomeTab from "./tabs/HomeTab";
import SearchTab from "./tabs/SearchTab";
import LibraryTab from "./tabs/LibraryTab";
import HistoryTab from "./tabs/HistoryTab";
import JournalTab from "./tabs/JournalTab";
import SettingsTab from "./tabs/SettingsTab";
import type { TabId } from "./navigation";
import type { AudioPlayerApi } from "@/hooks/useAudioPlayer";

interface MainContentProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  audioPlayer: AudioPlayerApi;
  userName: string;
  onLogout: () => void;
}

export default function MainContent({
  activeTab,
  setActiveTab,
  audioPlayer,
  userName,
  onLogout,
}: MainContentProps) {
  return (
    <div key={activeTab} className="h-full animate-fade-in overflow-y-auto">
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 md:px-8 md:pt-8">
        {activeTab === "home" && (
          <HomeTab
            audioPlayer={audioPlayer}
            userName={userName}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === "search" && <SearchTab audioPlayer={audioPlayer} />}
        {activeTab === "library" && <LibraryTab audioPlayer={audioPlayer} />}
        {activeTab === "history" && (
          <HistoryTab onNavigate={setActiveTab} audioPlayer={audioPlayer} />
        )}
        {activeTab === "journal" && <JournalTab onNavigate={setActiveTab} />}
        {activeTab === "settings" && (
          <SettingsTab userName={userName} onLogout={onLogout} />
        )}
      </div>
    </div>
  );
}
