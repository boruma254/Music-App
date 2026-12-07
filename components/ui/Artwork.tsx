"use client";

import { useState, type ReactNode } from "react";

export function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** A stable hue (0-359) for anything without real artwork. */
export function seedHue(seed: string): number {
  return hashString(seed) % 360;
}

export function seedColor(seed: string, lightness = 55): string {
  return `hsl(${seedHue(seed)} 65% ${lightness}%)`;
}

function initials(label: string): string {
  return label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

interface ArtworkProps {
  /** Real image URL; falls back to a generated cover when missing or broken. */
  src?: string | null;
  /** Drives the generated colours, so the same item always looks the same. */
  seed: string;
  /** Shown as initials on generated covers. */
  label?: string;
  /** Shown instead of initials on generated covers. */
  icon?: ReactNode;
  className?: string;
  shape?: "square" | "circle";
}

export default function Artwork({
  src,
  seed,
  label,
  icon,
  className = "",
  shape = "square",
}: ArtworkProps) {
  const [failed, setFailed] = useState(false);
  const radius = shape === "circle" ? "rounded-full" : "rounded-md";

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={`aspect-square object-cover ${radius} ${className}`}
      />
    );
  }

  const hue = seedHue(seed);

  return (
    <div
      aria-hidden
      className={`relative aspect-square overflow-hidden ${radius} ${className}`}
      style={{
        containerType: "inline-size",
        background: `linear-gradient(140deg, hsl(${hue} 68% 58%), hsl(${(hue + 48) % 360} 62% 30%))`,
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at 78% 18%, hsl(${(hue + 24) % 360} 95% 78% / 0.55), transparent 48%)`,
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center text-white/85">
        {icon ??
          (label ? (
            <span
              className="font-semibold tracking-tight"
              style={{ fontSize: "34cqw" }}
            >
              {initials(label)}
            </span>
          ) : null)}
      </div>
    </div>
  );
}
