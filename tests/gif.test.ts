import { GifReader } from "omggif";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/timer.gif/route";
import { imageSize, renderTimerGif } from "@/lib/render";
import { BUNDLED_FONTS } from "@/lib/style";
import { timerFromQuery } from "@/lib/timer";
import { NOW } from "./demo";

async function render(query: string, at = NOW) {
  return Buffer.from(await renderTimerGif(timerFromQuery(new URLSearchParams(query), NOW).input, at));
}

/** Composes all frames the way a player does. */
function play(gif: Buffer): string[] {
  const reader = new GifReader(gif);
  const canvas = Buffer.alloc(reader.width * reader.height * 4);
  return Array.from({ length: reader.numFrames() }, (_, i) => {
    reader.decodeAndBlitFrameRGBA(i, canvas);
    return canvas.toString("base64");
  });
}

const END = "end=2026-12-20T12:00:00Z";

it.each(["", "layout=cards&border=2&width=401", "labels=0&padding=30", "digitsize=90&font=oswald"])(
  "knows the display size without rendering: %s", async (query) => {
    const { style } = timerFromQuery(new URLSearchParams(`${query}&scale=1`), NOW).input;
    const { width, height } = new GifReader(await render(`${END}&${query}&scale=1`));
    expect(await imageSize(style)).toEqual({ width, height });
    expect(await imageSize({ ...style, scale: 2, bg: "ff0000" })).toEqual({ width, height });
  },
);

describe("renderTimerGif", () => {
  it("has 60 frames of one second and does not loop", async () => {
    const gif = await render(END);
    const reader = new GifReader(gif);
    expect([reader.width, reader.numFrames()]).toEqual([1200, 60]);
    for (let i = 0; i < 60; i++) expect(reader.frameInfo(i).delay).toBe(100);
    expect(gif.includes("NETSCAPE")).toBe(false);
    expect(new Set(play(gif)).size).toBe(60);
  });

  it.each(["plain", "card&border=3", "cards&border=1&sep=none", "cards&units=ms&lang=de&scale=1&width=300"])(
    "plays exactly what a fresh render shows later: layout=%s", async (layout) => {
      const query = `end=2026-12-18T10:28:00Z&layout=${layout}`;
      const frames = play(await render(query));
      for (const second of [8, 9, 59]) {
        expect(frames[second] === play(await render(query, NOW + second * 1000))[0]).toBe(true);
      }
    },
  );

  it("switches to the expired state during playback and stays there", async () => {
    for (const rest of ["", "&expired=Closed", "&expired=Closed&layout=cards&border=2"]) {
      const frames = play(await render(`end=2026-12-18T09:28:02Z${rest}`));
      const expired = play(await render(`end=2020-01-01T00:00:00Z${rest}`))[0]!;
      expect(frames[9] === expired).toBe(false);
      expect(frames.slice(10).every((frame) => frame === expired)).toBe(true);
    }
  });

  it("shows placeholders instead of 00 for an invalid deadline", async () => {
    expect(play(await render("end=nope"))[0] === play(await render("end=2020-01-01T00:00:00Z"))[0]).toBe(false);
  });

  it("keeps its height when the number of days grows", async () => {
    const height = async (query: string) => new GifReader(await render(query)).height;
    const expected = await height(END);
    expect(await height("end=2028-12-20T12:00:00Z")).toBe(expected);
    expect(await height("end=2020-01-01T00:00:00Z&expired=Closed")).toBe(expected);
  });

  it("draws a different image for each font", async () => {
    const images = await Promise.all(BUNDLED_FONTS.map(async (font) => play(await render(`${END}&labels=0&font=${font}`))[0]));
    expect(new Set(images).size).toBe(BUNDLED_FONTS.length);
  });

  it("doubles the resolution but never exceeds 1200 pixels", async () => {
    const width = async (query: string) => new GifReader(await render(`${END}&${query}`)).width;
    expect(await width("width=500")).toBe(1000);
    expect(await width("width=500&scale=1")).toBe(500);
    expect(await width("width=800&scale=2")).toBe(1200);
    expect(await width("width=1200&scale=2")).toBe(1200);
  });

  it("stays small and renders at the limits of every setting", async () => {
    const max = "radius=100&border=20&gap=80&padding=80&digitsize=200&labelsize=60&scale=2&layout=cards";
    for (const query of [`width=1200&${max}`, `width=240&${max}`, "width=240&padding=0&gap=0&radius=0&digitsize=10&labelsize=8", "units=s"]) {
      const gif = await render(`${END}&${query}`);
      expect(gif.length, query).toBeLessThan(250_000);
      const { width, height } = new GifReader(gif);
      expect(width * height, query).toBeLessThanOrEqual(1200 * 600);
    }
  });
});

describe("GET /api/timer.gif", () => {
  it("always returns a valid GIF with the caching headers", async () => {
    for (const query of [
      "", "end=", "end=%00&width=NaN&bg=%23", "end=2026-12-20T12:00:00+01:00&width=1e99",
      "end=2020-01-01T00:00:00Z&expired=%F0%9F%98%A2", "end=9999-12-31T23:59:59Z&lang=__proto__&font=constructor",
      "expired=%E0%A4%A&end=a&end=b", "units=&layout=cards&t=nope", "fonturl=https%3A%2F%2F127.0.0.1%2Fa.ttf",
    ]) {
      const response = await GET(new Request(`https://timer.example.com/api/timer.gif?${query}`));
      expect(response.status, query).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/gif");
      expect(response.headers.get("vercel-cdn-cache-control")).toBe("public, s-maxage=1");
      expect(response.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate, max-age=0");
      const reader = new GifReader(Buffer.from(await response.arrayBuffer()));
      expect([reader.width, reader.numFrames()], query).toEqual([1200, 60]);
    }
  });
});
