import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { GifWriter } from "omggif";
import { canvasFont } from "./fonts";
import type { Lang, TimerOptions } from "./params";
import { FRAME_COUNT, frameSeconds, splitSeconds } from "./time";

const LABELS: Record<Lang, [string, string, string, string]> = {
  en: ["Days", "Hours", "Minutes", "Seconds"],
  de: ["Tage", "Stunden", "Minuten", "Sekunden"],
};

/**
 * Two ramps of 32 shades share one 64 color palette:
 * 0 to 31 blend bg into fg, 32 to 63 blend bg into accent.
 */
const SHADES = 32;
const ACCENT = SHADES;
const FRAME_DELAY = 100; // Hundredths of a second.

type Pixels = Uint8Array;
interface Rect { x: number; y: number; w: number; h: number }

function buildPalette({ bg, fg, accent }: TimerOptions): number[] {
  const channels = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const from = channels(bg);
  return [fg, accent].flatMap((hex) => {
    const to = channels(hex);
    return Array.from({ length: SHADES }, (_, shade) =>
      from.reduce(
        (rgb, c, i) => (rgb << 8) | Math.round(c + ((to[i]! - c) * shade) / (SHADES - 1)), 0,
      ),
    );
  });
}

/** Draws white on black and reduces the result to shades 0 to 31. */
function drawShades(w: number, h: number, draw: (ctx: SKRSContext2D) => void): Pixels {
  const ctx = createCanvas(w, h).getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  draw(ctx);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const shades = new Uint8Array(w * h);
  for (let i = 0; i < shades.length; i++) {
    shades[i] = Math.round((rgba[i * 4]! * (SHADES - 1)) / 255);
  }
  return shades;
}

/** Builds a function that paints four groups of digits onto a copy of the static background. */
function createClockFace(options: TimerOptions, height: number, dayDigits: number) {
  const { width, font, lang } = options;
  const column = (width * 0.94) / 4;
  const centerOf = (index: number) => width * 0.03 + column * (index + 0.5);

  const measure = createCanvas(1, 1).getContext("2d");
  measure.font = canvasFont(font, "digit", 100);
  const widest = Math.max(..."0123456789".split("").map((d) => measure.measureText(d).width)) / 100;
  const digitSize = Math.min(width * 0.15, (column * 0.74) / (dayDigits * widest));
  const digitHeight = (measure.measureText("0").actualBoundingBoxAscent / 100) * digitSize;
  const labelSize = width * 0.036;
  const gap = width * 0.03;

  const baseline = Math.round((height - digitHeight - gap - labelSize * 0.75) / 2 + digitHeight);
  const labelBaseline = Math.round(baseline + gap + labelSize * 0.75);

  const background = drawShades(width, height, (ctx) => {
    ctx.font = canvasFont(font, "label", labelSize);
    LABELS[lang].forEach((label, i) => ctx.fillText(label, centerOf(i), labelBaseline));
    for (let i = 1; i < 4; i++) {
      for (const level of [0.3, 0.7]) {
        ctx.beginPath();
        ctx.arc(width * 0.03 + column * i, baseline - digitHeight * level, width * 0.007, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }).map((shade) => (shade === 0 ? 0 : shade + ACCENT));

  // Each character is rasterized once and then copied into every frame that needs it.
  const advance = Math.ceil(widest * digitSize);
  const spriteW = advance + 4;
  const spriteH = Math.ceil(digitHeight) + 6;
  const sprites = new Map<string, Pixels>();
  const sprite = (char: string): Pixels => {
    let shades = sprites.get(char);
    if (!shades) {
      shades = drawShades(spriteW, spriteH, (ctx) => {
        ctx.font = canvasFont(font, "digit", digitSize);
        ctx.fillText(char, spriteW / 2, spriteH - 3);
      });
      sprites.set(char, shades);
    }
    return shades;
  };

  return (groups: string[]): Pixels => {
    const pixels = background.slice();
    groups.forEach((group, index) => {
      const left = Math.round(centerOf(index) - (group.length * advance) / 2) - 2;
      const top = baseline + 3 - spriteH;
      [...group].forEach((char, position) => {
        const shades = sprite(char);
        for (let y = 0; y < spriteH; y++) {
          const row = (top + y) * width + left + position * advance;
          for (let x = 0; x < spriteW; x++) {
            const shade = shades[y * spriteW + x]!;
            if (shade > 0) pixels[row + x] = shade;
          }
        }
      });
    });
    return pixels;
  };
}

function drawExpiredText(options: TimerOptions, height: number): Pixels {
  const { width, font, expired } = options;
  return drawShades(width, height, (ctx) => {
    ctx.font = canvasFont(font, "digit", 100);
    const size = Math.min(width * 0.08, (width * 0.9 * 100) / ctx.measureText(expired).width);
    ctx.font = canvasFont(font, "digit", size);
    ctx.fillText(expired, width / 2, Math.round(height / 2 + size * 0.36));
  });
}

/** Smallest rectangle that covers every changed pixel. GIF frames need at least one pixel. */
function changedRect(previous: Pixels, next: Pixels, width: number, height: number): Rect {
  let top = -1, bottom = 0, left = width, right = 0;
  for (let y = 0; y < height; y++) {
    const start = y * width;
    let x = 0;
    while (x < width && previous[start + x] === next[start + x]) x++;
    if (x === width) continue;
    let end = width - 1;
    while (previous[start + end] === next[start + end]) end--;
    if (top < 0) top = y;
    bottom = y;
    left = Math.min(left, x);
    right = Math.max(right, end);
  }
  if (top < 0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function crop(pixels: Pixels, width: number, { x, y, w, h }: Rect): Pixels {
  const out = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) {
    const start = (y + row) * width + x;
    out.set(pixels.subarray(start, start + w), row * w);
  }
  return out;
}

export function timerHeight(width: number): number {
  return Math.round(width * 0.25);
}

/** Renders 60 frames, one per second, that play once and stop on the last frame. */
export function renderTimerGif(options: TimerOptions, nowMs: number): Uint8Array<ArrayBuffer> {
  const { width, endMs } = options;
  const height = timerHeight(width);

  const pad = (value: number) => String(value).padStart(2, "0");
  const seconds = endMs === null ? null : frameSeconds(endMs, nowMs);
  const groupsAt = (total: number) => {
    const { days, hours, minutes, seconds } = splitSeconds(total);
    return [days, hours, minutes, seconds].map(pad);
  };

  let face: ReturnType<typeof createClockFace> | undefined;
  const drawGroups = (groups: string[]) => {
    face ??= createClockFace(options, height, groups[0]!.length);
    return face(groups);
  };
  const drawFrame = (index: number): Pixels => {
    // Without a valid deadline, neutral placeholders avoid claiming that time is up.
    if (seconds === null) return drawGroups(["--", "--", "--", "--"]);
    const total = seconds[index]!;
    if (total === 0 && options.expired) return drawExpiredText(options, height);
    return drawGroups(groupsAt(total));
  };

  let current = drawFrame(0);
  const frames: { rect: Rect; pixels: Pixels }[] = [
    { rect: { x: 0, y: 0, w: width, h: height }, pixels: current },
  ];
  for (let i = 1; i < FRAME_COUNT; i++) {
    const changed = seconds !== null && seconds[i] !== seconds[i - 1];
    const next = changed ? drawFrame(i) : current;
    const rect = changed ? changedRect(current, next, width, height) : { x: 0, y: 0, w: 1, h: 1 };
    frames.push({ rect, pixels: crop(next, width, rect) });
    current = next;
  }

  // LZW needs at most 12 bits per pixel, so two bytes per pixel is a safe upper bound.
  const capacity = frames.reduce((sum, { pixels }) => sum + pixels.length * 2 + 64, 1024);
  const buffer = new Uint8Array(capacity);
  // No loop option: without a loop extension, players stop on the last frame.
  const writer = new GifWriter(buffer as unknown as Buffer, width, height, {
    palette: buildPalette(options),
  });
  for (const { rect, pixels } of frames) {
    writer.addFrame(rect.x, rect.y, rect.w, rect.h, pixels as unknown as number[], {
      delay: FRAME_DELAY,
      disposal: 1,
    });
  }
  return buffer.slice(0, writer.end());
}
