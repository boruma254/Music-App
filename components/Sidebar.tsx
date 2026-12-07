"use client";

import Link from "next/link";
import { AudioLines, Download, LogOut } from "lucide-react";
import Artwork from "./ui/Artwork";
import { NAV_ITEMS, type TabId } from "./navigation";

interface SidebarProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  userName: string;
  onLogout: () => void;
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-lg shadow-accent/25">
        <AudioLines className="size-5" />
      </span>
      <span className="text-lg font-bold tracking-tight text-fg">
        Music Browser
      </span>
    </span>
  );
}

/** Desktop navigation. Phones use MobileNav instead. */
export default function Sidebar({
  activeTab,
  setActiveTab,
  userName,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <div className="px-6 pb-6 pt-7">
        <Logo />
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 px-3">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-elevated text-fg"
                  : "text-muted hover:bg-elevated/60 hover:text-fg"
              }`}
            >
              {active && (
                <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" />
              )}
              <Icon className={`size-5 ${active ? "text-accent-text" : ""}`} />
              {label}
            </button>
          );
        })}

        <div className="!my-4 mx-3 h-px bg-line" />

        <Link
          href="/import"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-elevated/60 hover:text-fg"
        >
          <Download className="size-5" />
          Import playlist
        </Link>
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-lg px-3 py-2">
          <Artwork
            seed={userName}
            label={userName}
            shape="circle"
            className="size-8 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-fg">{userName}</p>
            <p className="text-xs text-subtle">Signed in</p>
          </div>
          <button
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
            className="rounded-md p-1.5 text-subtle transition hover:bg-elevated hover:text-fg"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
