"use client";

import { useEffect } from "react";

export type Theme = "dark" | "light";

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("light", theme === "light");
  root.classList.toggle("dark", theme !== "light");
  root.style.colorScheme = theme;
}

export function applyMotion(showAnimations: boolean) {
  document.documentElement.classList.toggle("reduce-motion", !showAnimations);
}

export default function ThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    // Load theme and motion preference from localStorage on app start
    const savedTheme = localStorage.getItem("appTheme");
    applyTheme(savedTheme === "light" ? "light" : "dark");

    try {
      const settings = JSON.parse(
        localStorage.getItem("musicAppSettings") || "{}",
      );
      applyMotion(settings.showAnimations !== false);
    } catch {
      applyMotion(true);
    }
  }, []);

  return <>{children}</>;
}
