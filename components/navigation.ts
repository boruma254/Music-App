import {
  BookOpen,
  History,
  House,
  Library,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type TabId = "home" | "search" | "library" | "history" | "journal" | "settings";

export const NAV_ITEMS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "search", label: "Search", icon: Search },
  { id: "library", label: "Library", icon: Library },
  { id: "history", label: "History", icon: History },
  { id: "journal", label: "Journal", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];
