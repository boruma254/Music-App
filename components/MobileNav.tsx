"use client";

import { NAV_ITEMS, type TabId } from "./navigation";

/** Bottom tab bar for small screens; the sidebar takes over from md up. */
export default function MobileNav({
  activeTab,
  setActiveTab,
}: {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
}) {
  return (
    <nav
      aria-label="Main"
      className="grid grid-cols-6 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition ${
              active ? "text-fg" : "text-subtle"
            }`}
          >
            <Icon className={`size-5 ${active ? "text-accent-text" : ""}`} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
