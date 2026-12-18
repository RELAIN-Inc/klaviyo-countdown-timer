import { GifReader } from "omggif";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/timer.gif/route";
import { imageSize, renderTimerGif } from "@/lib/render";
import { BUNDLED_FONTS } from "@/lib/style";
import { timerFromQuery } from "@/lib/timer";
import { NOW } from "./demo";

async function render(query: string, at = NOW) {
  return Buffer.from(await renderTimerGif(timerFromQuery(new URLSearchParams(query), NOW).input, at));
}

/** Composes all frames the way a player does and returns what is on screen at the end of each second. */
function play(gif: Buffer): string[] {
  const reader = new GifReader(gif);
  const canvas = Buffer.alloc(reader.width * reader.height * 4);
  const seconds: string[] = [];
  let time = 0;
  for (let i = 0; i < reader.numFrames(); i++) {
    const { x, y, width, height, delay, disposal } = reader.frameInfo(i);
    reader.decodeAndBlitFrameRGBA(i, canvas);
    time += delay;
    if (time % 100 === 0) seconds.push(canvas.toString("base64"));
    if (disposal !== 2) continue;
    for (let row = y; row < y + height; row++) {
      canvas.fill(0, (row * reader.width + x) * 4, (row * reader.width + x + width) * 4);
    }
  }
  return seconds;
}

/** The first frame with a function that reads one pixel as "rrggbb", or "" if it is transparent. */
function look(gif: Buffer) {
  const reader = new GifReader(gif);
  const rgba = Buffer.alloc(reader.width * reader.height * 4);
  reader.decodeAndBlitFrameRGBA(0, rgba);
  const at = (x: number, y: number) => {
    const i = (Math.round(y) * reader.width + Math.round(x)) * 4;
    return rgba[i + 3] === 0 ? "" : rgba.subarray(i, i + 3).toString("hex");
  };
  const colors = new Set<string>();
  for (let y = 0; y < reader.height; y++) for (let x = 0; x < reader.width; x++) colors.add(at(x, y));
  return { width: reader.width, height: reader.height, at, colors };
}

const END = "end=2026-12-20T12:00:00Z";

it.each(["", "layout=cards&border=2&width=401", "labels=0&padding=30", "digitsize=90&font=oswald", "layout=cards&outer=24&transparent=1"])(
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

  it.each(["plain", "card&border=3", "cards&border=1&sep=none", "cards&units=ms&lang=de&scale=1&width=300",
    "plain&transparent=1&outer=24", "plain&transparent=1&edges=smooth&units=hms", "cards&transparent=1&outer=24"])(
    "plays exactly what a fresh render shows later: layout=%s", async (layout) => {
      const query = `end=2026-12-18T10:28:00Z&layout=${layout}`;
      const frames = play(await render(query));
      for (const second of [8, 9, 59]) {
        expect(frames[second] === play(await render(query, NOW + second * 1000))[0]).toBe(true);
      }
    },
  );

  it("switches to the expired state during playback and stays there", async () => {
    for (const rest of [
      "", "&expired=Closed", "&expired=Closed&layout=cards&border=2", "&expired=Closed&transparent=1",
      "&expired=Closed&transparent=1&layout=cards&radius=100&units=dhms", "&expired=Closed&transparent=1&units=dh",
    ]) {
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
    for (const query of [`width=1200&${max}`, `width=240&${max}`, "width=240&padding=0&gap=0&radius=0&digitsize=10&labelsize=8", "units=s", `width=1200&${max}&outer=100&transparent=1`, "width=240&outer=100&padding=80&transparent=1&edges=smooth"]) {
      const gif = await render(`${END}&${query}`);
      expect(gif.length, query).toBeLessThan(250_000);
      const { width, height } = new GifReader(gif);
      expect(width * height, query).toBeLessThanOrEqual(1200 * 600);
    }
  });
});

describe("outer spacing", () => {
  const CARDS = `${END}&layout=cards&bg=dbfbe4&cardcolor=14432a&radius=0&scale=1&width=600`;

  it("surrounds the timer with the background on all sides and keeps the width", async () => {
    const { width, height, at } = look(await render(`${CARDS}&outer=24`));
    expect(width).toBe(600);
    const middle = height / 2;
    for (let i = 0; i < 24; i++) {
      for (const [x, y] of [[i, middle], [width - 1 - i, middle], [60, i], [60, height - 1 - i]] as const) {
        expect(at(x, y)).toBe("dbfbe4");
      }
    }
    expect([at(60, 24), at(60, height - 25)]).toEqual(["14432a", "14432a"]);
  });

  it("makes the cards smaller", async () => {
    const heightOfCards = async (outer: number) => (await imageSize(timerFromQuery(new URLSearchParams(`${CARDS}&outer=${outer}`), NOW).input.style)).height - 2 * outer;
    expect(await heightOfCards(24)).toBeLessThan(await heightOfCards(0));
  });

  it("changes nothing at 0 and is the same as a timer from an earlier version", async () => {
    const before = await render(CARDS);
    expect((await render(`${CARDS}&outer=0&transparent=0&edges=smooth&emailbg=ff0000`)).equals(before)).toBe(true);
    expect((await render(`${CARDS}&outer=24`)).equals(before)).toBe(false);
  });
});

describe("transparent background", () => {
  const CARDS = `${END}&layout=cards&bg=ff0000&cardcolor=14432a&digitcolor=ffffff&labelcolor=ffffff&sepcolor=00aa00&radius=30&outer=20&transparent=1`;

  it("shows only cards, text and separators", async () => {
    const { width, height, at, colors } = look(await render(CARDS));
    // Outside, the rounded corner of the first card, and the gap in the middle between two cards.
    for (const [x, y] of [[0, 0], [10, height / 2], [42, 42], [width / 2, 42], [width / 2, height - 42], [width - 1, height - 1]] as const) {
      expect(at(x, y), `${x},${y}`).toBe("");
    }
    expect(at(60, height / 2)).toBe("14432a");
    expect(colors.has("00aa00")).toBe(true);
    expect(colors.has("ff0000")).toBe(false);
  });

  it("uses no mixed colors at sharp edges", async () => {
    const { colors } = look(await render(`${END}&transparent=1&digitcolor=14432a&labelcolor=14432a&sepcolor=14432a`));
    expect([...colors].sort()).toEqual(["", "14432a"]);
  });

  it("blends smooth edges into the color of the email only", async () => {
    const query = `${END}&transparent=1&edges=smooth&digitcolor=000000&labelcolor=000000&sepcolor=000000`;
    const { colors } = look(await render(`${query}&emailbg=00ff00`));
    expect(colors.size).toBeGreaterThan(10);
    for (const color of colors) if (color) expect(color).toMatch(/^00..00$/);
    expect((await render(`${query}&emailbg=00ff00`)).equals(await render(`${query}&emailbg=0000ff`))).toBe(false);
  });

  it("lasts 60 seconds and starts with a complete image", async () => {
    const gif = await render(`${END}&transparent=1`);
    const reader = new GifReader(gif);
    const total = Array.from({ length: reader.numFrames() }, (_, i) => reader.frameInfo(i).delay).reduce((a, b) => a + b);
    expect(total).toBe(6000);
    expect(new Set(play(gif)).size).toBe(60);
    expect(reader.frameInfo(reader.numFrames() - 1).disposal).toBe(1);
    expect(gif.length).toBeLessThan(150_000);
  });
});

// Who may load which address is covered in endpoint.test.ts.
describe("GET /api/timer.gif in local development", () => {
  afterEach(() => void vi.unstubAllEnvs());

  it("returns a valid GIF for any settings", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");
    for (const query of [
      "", "end=", "end=%00&width=NaN&bg=%23", "end=2026-12-20T12:00:00+01:00&width=1e99",
      "end=2020-01-01T00:00:00Z&expired=%F0%9F%98%A2", "end=9999-12-31T23:59:59Z&lang=__proto__&font=constructor",
      "expired=%E0%A4%A&end=a&end=b", "units=&layout=cards&t=nope", "fonturl=https%3A%2F%2F127.0.0.1%2Fa.ttf",
    ]) {
      const response = await GET(new Request(`https://timer.example.com/api/timer.gif?${query}`));
      expect(response.status, query).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/gif");
      const reader = new GifReader(Buffer.from(await response.arrayBuffer()));
      expect([reader.width, reader.numFrames()], query).toEqual([1200, 60]);
    }
  });
});
