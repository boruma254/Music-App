import { describe, expect, it } from "vitest";
import { parseTakeout, TakeoutError } from "./youtubeTakeout";

const watch = (
  title: string,
  channel: string,
  id: string,
  extra: Record<string, unknown> = {},
) => ({
  header: "YouTube",
  title: `Watched ${title}`,
  titleUrl: `https://www.youtube.com/watch?v=${id}`,
  subtitles: [{ name: channel }],
  time: "2026-11-30T20:15:00.000Z",
  ...extra,
});

const parse = (entries: unknown[]) => parseTakeout(JSON.stringify(entries));

describe("parseTakeout", () => {
  it("takes the artist from an artist's Topic channel", () => {
    const { music } = parse([watch("Midnight City", "M83 - Topic", "aaaaaaaaaaa")]);

    expect(music).toEqual([
      expect.objectContaining({
        videoId: "aaaaaaaaaaa",
        title: "Midnight City",
        artist: "M83",
        playedAt: "2026-11-30T20:15:00.000Z",
      }),
    ]);
  });

  it("splits 'Artist - Song (Official Video)' and drops the marker", () => {
    const { music } = parse([
      watch("Adele - Hello (Official Music Video)", "AdeleVEVO", "bbbbbbbbbbb"),
    ]);

    expect(music[0]).toMatchObject({ title: "Hello", artist: "Adele" });
  });

  it("reads 'Song - Artist' when the channel is the artist", () => {
    const { music } = parse([
      watch("Hello - Adele (Lyrics)", "Adele", "ccccccccccc"),
    ]);

    expect(music[0]).toMatchObject({ title: "Hello", artist: "Adele" });
  });

  it("sorts other videos apart and skips ads and removed videos", () => {
    const scan = parse([
      watch("How to bake bread", "Kitchen Channel", "ddddddddddd"),
      watch("An advert", "Brand", "eeeeeeeeeee", { details: [{ name: "From Google Ads" }] }),
      { header: "YouTube", title: "Watched a video that has been removed", time: "2026-11-30T20:15:00.000Z" },
    ]);

    expect(scan.music).toEqual([]);
    expect(scan.other).toEqual([
      expect.objectContaining({ title: "How to bake bread", artist: "Kitchen Channel" }),
    ]);
    expect(scan.skipped).toBe(2);
  });

  it("marks plays from YouTube Music", () => {
    const { music } = parse([
      watch("Song", "Band - Topic", "fffffffffff", {
        header: "YouTube Music",
        titleUrl: "https://music.youtube.com/watch?v=fffffffffff",
      }),
    ]);

    expect(music[0]).toMatchObject({ youtubeMusic: true });
  });

  it("explains a zip, an HTML export and the wrong file", () => {
    expect(() => parseTakeout("PK\u0003\u0004")).toThrow(TakeoutError);
    expect(() => parseTakeout("<html></html>")).toThrow(/JSON/);
    expect(() => parseTakeout("{}")).toThrow(/watch-history\.json/);
    expect(() => parse([])).toThrow(/No YouTube plays/);
  });
});
