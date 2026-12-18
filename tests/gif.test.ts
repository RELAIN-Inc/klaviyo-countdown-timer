import { GifReader } from "omggif";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/timer.gif/route";
import { parseParams } from "@/lib/params";
import { renderTimerGif } from "@/lib/render";

const now = Date.parse("2026-12-18T09:27:52Z");

function render(query: string) {
  const { options } = parseParams(new URLSearchParams(query), now);
  return Buffer.from(renderTimerGif(options, now));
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

describe("renderTimerGif", () => {
  it("has 60 frames of one second and does not loop", () => {
    const gif = render("end=2026-12-20T12:00:00Z");
    const reader = new GifReader(gif);
    expect([reader.width, reader.height, reader.numFrames()]).toEqual([600, 150, 60]);
    for (let i = 0; i < 60; i++) expect(reader.frameInfo(i).delay).toBe(100);
    expect(gif.includes("NETSCAPE")).toBe(false);
    expect(new Set(play(gif)).size).toBe(60);
  });

  it("ends on exactly the image that a fresh render would show at that time", () => {
    const query = "end=2026-12-18T10:28:00Z&font=montserrat&lang=de";
    const { options } = parseParams(new URLSearchParams(query), now);
    const frames = play(render(query));
    for (const second of [8, 9, 59]) {
      const fresh = play(Buffer.from(renderTimerGif(options, now + second * 1000)));
      expect(frames[second] === fresh[0]).toBe(true);
    }
  });

  it("switches to the expired state during playback and stays there", () => {
    for (const text of ["", "&expired=Closed"]) {
      const frames = play(render(`end=2026-12-18T09:28:02Z${text}`));
      const expired = play(render(`end=2020-01-01T00:00:00Z${text}`))[0]!;
      expect(frames[9] === expired).toBe(false);
      expect(frames.slice(10).every((frame) => frame === expired)).toBe(true);
    }
  });

  it("shows placeholders instead of 00 for an invalid deadline", () => {
    expect(play(render("end=nope"))[0] === play(render("end=2020-01-01T00:00:00Z"))[0]).toBe(false);
  });

  it("stays small at the maximum width", () => {
    expect(render("end=2026-12-20T12:00:00Z&width=1200").length).toBeLessThan(250_000);
  });
});

describe("GET /api/timer.gif", () => {
  it("always returns a valid GIF with the caching headers", async () => {
    for (const query of [
      "", "end=", "end=%00&width=NaN&bg=%23", "end=2026-12-20T12:00:00+01:00&width=1e99",
      "end=2020-01-01T00:00:00Z&expired=%F0%9F%98%A2", "end=9999-12-31T23:59:59Z&lang=__proto__",
      "expired=%E0%A4%A&end=a&end=b",
    ]) {
      const response = GET(new Request(`https://timer.example.com/api/timer.gif?${query}`));
      expect(response.status, query).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/gif");
      expect(response.headers.get("vercel-cdn-cache-control")).toBe("public, s-maxage=1");
      expect(response.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate, max-age=0");
      const reader = new GifReader(Buffer.from(await response.arrayBuffer()));
      expect([reader.width, reader.numFrames()], query).toEqual([600, 60]);
    }
  });
});
