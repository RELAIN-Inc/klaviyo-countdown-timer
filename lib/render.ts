import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { GifWriter } from "omggif";
import { loadCustomFont } from "./custom-font";
import { fontStack } from "./fonts";
import { MAX_IMAGE_WIDTH, unitList, type Lang, type Style } from "./style";
import { FRAME_COUNT, frameSeconds, splitUnits, type Unit } from "./time";
import type { TimerInput } from "./timer";

const LABELS: Record<Lang, Record<Unit, string>> = {
  en: { d: "Days", h: "Hours", m: "Minutes", s: "Seconds" },
  de: { d: "Tage", h: "Stunden", m: "Minuten", s: "Sekunden" },
};

const FRAME_DELAY = 100; // Hundredths of a second.

/**
 * The palette holds five color ramps. Each one blends from the color below an edge to the
 * color above it, which gives smooth edges without any color search per pixel.
 */
const RAMPS = {
  digit: { start: 0, shades: 32 },
  label: { start: 32, shades: 32 },
  separator: { start: 64, shades: 16 },
  outer: { start: 80, shades: 16 }, // Background to card edge.
  inner: { start: 96, shades: 16 }, // Card edge to card surface.
} as const;
const PALETTE_SIZE = 128;
type RampName = keyof typeof RAMPS;

type Pixels = Uint8Array;
interface Rect { x: number; y: number; w: number; h: number }

function buildPalette(style: Style): number[] {
  const surface = style.layout === "plain" ? style.bg : style.cardColor;
  const behindSeparator = style.layout === "card" ? style.cardColor : style.bg;
  const edge = style.border > 0 ? style.borderColor : style.cardColor;
  const colors: Record<RampName, [string, string]> = {
    digit: [surface, style.digitColor],
    label: [surface, style.labelColor],
    separator: [behindSeparator, style.separatorColor],
    outer: [style.bg, edge],
    inner: [edge, style.cardColor],
  };
  const channels = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const palette = new Array<number>(PALETTE_SIZE).fill(0);
  for (const name of Object.keys(RAMPS) as RampName[]) {
    const { start, shades } = RAMPS[name];
    const [from, to] = colors[name].map(channels) as [number[], number[]];
    for (let shade = 0; shade < shades; shade++) {
      palette[start + shade] = from.reduce(
        (rgb, c, i) => (rgb << 8) | Math.round(c + ((to[i]! - c) * shade) / (shades - 1)), 0,
      );
    }
  }
  return palette;
}

/** Maps 0 to 255 coverage to a palette index of a ramp. */
function rampIndex(name: RampName, coverage: number): number {
  const { start, shades } = RAMPS[name];
  return start + Math.round((coverage * (shades - 1)) / 255);
}

function drawRgba(w: number, h: number, draw: (ctx: SKRSContext2D) => void): Uint8ClampedArray {
  const ctx = createCanvas(w, h).getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  draw(ctx);
  return ctx.getImageData(0, 0, w, h).data;
}

interface Geometry {
  width: number;
  height: number;
  columns: { center: number; card: Rect }[];
  cards: Rect[];
  separators: number[];
  radius: number;
  border: number;
  inset: number;
  digitFont: string;
  labelFont: string;
  labels: string[];
  digitHeight: number;
  digitBaseline: number;
  digitDescent: number;
  labelBaseline: number;
  dotRadius: number;
  advance: number;
}

type FontOf = (size: number) => string;

/** Computes all positions in output pixels. Sizes shrink when they would not fit. */
function measureLayout(style: Style, digitCount: number, digitFont: FontOf, labelFont: FontOf): Geometry {
  const scale = Math.min(style.scale, MAX_IMAGE_WIDTH / style.width);
  const width = Math.round(style.width * scale);
  const units = unitList(style);
  const n = units.length;
  const isCards = style.layout === "cards";

  const border = style.layout === "plain" ? 0 : style.border * scale;
  const inset = border + style.padding * scale;
  const digitTarget = (style.digitSize || style.width * 0.14) * scale;
  const minGap = style.separator === "colon" ? digitTarget * 0.25 : 0;
  const gap = n > 1 ? Math.min(Math.max(style.gap * scale, minGap), (width * 0.4) / (n - 1)) : 0;

  const sideInset = isCards ? 0 : Math.min(inset, width * 0.2);
  const maxColumn = (width - 2 * sideInset - (n - 1) * gap) / n;
  const cardInset = isCards ? Math.min(inset, maxColumn * 0.3) : 0;
  const maxContent = maxColumn - 2 * cardInset;

  const ctx = createCanvas(1, 1).getContext("2d");
  ctx.font = digitFont(100);
  const digits = [..."0123456789"].map((digit) => ctx.measureText(digit));
  const widest = Math.max(1, ...digits.map((digit) => digit.width)) / 100;
  // Some fonts have digits that rise above or drop below the others, so measure all of them.
  const ascent = Math.max(30, ...digits.map((digit) => digit.actualBoundingBoxAscent)) / 100;
  const descent = Math.max(0, ...digits.map((digit) => digit.actualBoundingBoxDescent)) / 100;
  const fit = (digits: number) => Math.min(digitTarget, maxContent / (digits * widest));
  // The height depends on two digits only, so it stays the same when the day count grows.
  const digitHeight = fit(2) * (ascent + descent);
  const digitSize = fit(digitCount);

  const custom: Record<Unit, string> = {
    d: style.labelDays, h: style.labelHours, m: style.labelMinutes, s: style.labelSeconds,
  };
  const labels = style.labels ? units.map((unit) => custom[unit] || LABELS[style.lang][unit]) : [];
  ctx.font = labelFont(100);
  const longest = Math.max(1, ...labels.map((label) => ctx.measureText(label).width)) / 100;
  const labelSize = Math.min((style.labelSize || style.width * 0.036) * scale, maxContent / longest);

  const digitsWidth = digitCount * widest * digitSize;
  const content = Math.max(digitsWidth, 2 * widest * fit(2), labels.length ? longest * labelSize : 0);
  const column = Math.min(maxColumn, content * (isCards ? 1 : 1.15) + 2 * cardInset);
  const left = (width - n * column - (n - 1) * gap) / 2;

  const labelGap = Math.max(6 * scale, digitHeight * 0.22);
  const labelBlock = labels.length ? labelGap + labelSize * 0.95 : 0;
  const height = Math.max(1, Math.round(2 * inset + digitHeight + labelBlock));

  const columns = units.map((_, i) => {
    const x = left + i * (column + gap);
    return { center: x + column / 2, card: { x, y: 0, w: column, h: height } };
  });
  return {
    width,
    height,
    columns,
    cards:
      style.layout === "plain" ? [] : isCards ? columns.map(({ card }) => card) : [{ x: 0, y: 0, w: width, h: height }],
    separators: style.separator === "colon" ? columns.slice(1).map(({ card }) => card.x - gap / 2) : [],
    radius: style.radius * scale,
    border,
    inset,
    digitFont: digitFont(digitSize),
    labelFont: labelFont(labelSize),
    labels,
    digitHeight,
    digitBaseline: Math.round(inset + (digitHeight + digitSize * (ascent - descent)) / 2),
    digitDescent: Math.ceil(digitSize * descent),
    labelBaseline: Math.round(inset + digitHeight + labelGap + labelSize * 0.73),
    dotRadius: fit(2) * 0.05,
    advance: Math.ceil(widest * digitSize),
  };
}

function fillCard(ctx: SKRSContext2D, { x, y, w, h }: Rect, inset: number, radius: number): void {
  const innerW = w - 2 * inset;
  const innerH = h - 2 * inset;
  if (innerW <= 0 || innerH <= 0) return;
  ctx.beginPath();
  ctx.roundRect(x + inset, y + inset, innerW, innerH, Math.max(0, Math.min(radius - inset, innerW / 2, innerH / 2)));
  ctx.fill();
}

/**
 * Draws cards and one kind of text in a single pass. The red channel holds the card outline,
 * green the card surface and blue the text.
 */
function drawBackground(
  geometry: Geometry, cards: Rect[], textRamp: RampName, drawText: (ctx: SKRSContext2D) => void,
): Pixels {
  const { width, height, radius, border } = geometry;
  const rgba = drawRgba(width, height, (ctx) => {
    ctx.fillStyle = "#f00";
    for (const card of cards) fillCard(ctx, card, 0, radius);
    ctx.fillStyle = "#0f0";
    for (const card of cards) fillCard(ctx, card, border, radius);
    ctx.fillStyle = "#00f";
    drawText(ctx);
  });
  const pixels = new Uint8Array(width * height);
  const surface: number = RAMPS.digit.start;
  for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
    const text = rgba[p + 2]!;
    if (text > 4) {
      pixels[i] = rampIndex(textRamp, text);
    } else if (cards.length === 0 || rgba[p + 1] === 255) {
      pixels[i] = surface;
    } else if (rgba[p] === 255) {
      pixels[i] = rampIndex("inner", rgba[p + 1]!);
    } else {
      pixels[i] = rampIndex("outer", rgba[p]!);
    }
  }
  return pixels;
}

interface Sprite { w: number; h: number; pixels: Pixels }

function makeSprite(w: number, h: number, ramp: RampName, draw: (ctx: SKRSContext2D) => void): Sprite {
  const rgba = drawRgba(w, h, (ctx) => {
    ctx.fillStyle = "#fff";
    draw(ctx);
  });
  const pixels = new Uint8Array(w * h);
  for (let i = 0; i < pixels.length; i++) {
    // 255 marks pixels that stay as they are. It is not a valid palette index.
    pixels[i] = rgba[i * 4]! > 4 ? rampIndex(ramp, rgba[i * 4]!) : 255;
  }
  return { w, h, pixels };
}

function stamp(target: Pixels, width: number, height: number, sprite: Sprite, left: number, top: number): void {
  for (let y = Math.max(0, -top); y < sprite.h && top + y < height; y++) {
    for (let x = Math.max(0, -left); x < sprite.w && left + x < width; x++) {
      const value = sprite.pixels[y * sprite.w + x]!;
      if (value !== 255) target[(top + y) * width + left + x] = value;
    }
  }
}

/** Returns a function that paints groups of digits onto a copy of the static background. */
function createClockFace(geometry: Geometry) {
  const { width, height, columns, digitHeight, digitBaseline, digitDescent, advance } = geometry;
  const background = drawBackground(geometry, geometry.cards, "label", (ctx) => {
    ctx.font = geometry.labelFont;
    geometry.labels.forEach((label, i) => ctx.fillText(label, columns[i]!.center, geometry.labelBaseline));
  });

  if (geometry.separators.length > 0) {
    const size = Math.ceil(geometry.dotRadius * 2) + 2;
    const dot = makeSprite(size, size, "separator", (ctx) => {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, geometry.dotRadius, 0, Math.PI * 2);
      ctx.fill();
    });
    for (const x of geometry.separators) {
      for (const level of [0.3, 0.7]) {
        const y = geometry.inset + digitHeight * level;
        stamp(background, width, height, dot, Math.round(x - size / 2), Math.round(y - size / 2));
      }
    }
  }

  // Each character is rasterized once and then copied into every frame that needs it.
  const spriteW = advance + 4;
  const spriteBelow = digitDescent + 4;
  const spriteH = Math.ceil(digitHeight) + spriteBelow + 4;
  const sprites = new Map<string, Sprite>();
  const spriteOf = (char: string): Sprite => {
    let sprite = sprites.get(char);
    if (!sprite) {
      sprite = makeSprite(spriteW, spriteH, "digit", (ctx) => {
        ctx.font = geometry.digitFont;
        ctx.fillText(char, spriteW / 2, spriteH - spriteBelow);
      });
      sprites.set(char, sprite);
    }
    return sprite;
  };

  return (groups: string[]): Pixels => {
    const pixels = background.slice();
    groups.forEach((group, i) => {
      const left = Math.round(columns[i]!.center - (group.length * advance) / 2) - 2;
      [...group].forEach((char, position) =>
        stamp(pixels, width, height, spriteOf(char), left + position * advance, digitBaseline + spriteBelow - spriteH),
      );
    });
    return pixels;
  };
}

function drawExpiredText(geometry: Geometry, style: Style, text: string, digitFont: FontOf): Pixels {
  const { width, height, columns, cards } = geometry;
  // One card replaces the row of cards and keeps its outline.
  const first = columns[0]!.card;
  const last = columns.at(-1)!.card;
  const row = { x: first.x, y: 0, w: last.x + last.w - first.x, h: height };
  const area = style.layout === "cards" ? row : (cards[0] ?? { x: 0, y: 0, w: width, h: height });
  return drawBackground(geometry, cards.length > 0 ? [area] : [], "digit", (ctx) => {
    ctx.font = digitFont(100);
    const room = area.w - 2 * Math.min(Math.max(geometry.inset, area.w * 0.05), area.w * 0.2);
    const size = Math.min(width * 0.08, height * 0.5, (room * 100) / Math.max(1, ctx.measureText(text).width));
    ctx.font = digitFont(size);
    ctx.fillText(text, area.x + area.w / 2, Math.round(height / 2 + size * 0.36));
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

/** Loads the fonts of a style and returns functions that build canvas font strings. */
async function fontsOf(style: Style) {
  const usesCustomFont = style.fontUrl && [style.digitFont, style.labelFont].includes("custom");
  const customFamily = usesCustomFont ? await loadCustomFont(style.fontUrl) : null;
  return {
    digitFont: fontStack(style.digitFont, style.digitWeight, customFamily),
    labelFont: fontStack(style.labelFont, style.labelWeight, customFamily),
  };
}

/** Display size of the image. It depends on the style only, not on the deadline. */
export async function imageSize(style: Style): Promise<{ width: number; height: number }> {
  const { digitFont, labelFont } = await fontsOf(style);
  // Measured without the scale, because only the display size matters for the HTML.
  const { width, height } = measureLayout({ ...style, scale: 1 }, 2, digitFont, labelFont);
  return { width, height };
}

/** Renders 60 frames, one per second, that play once and stop on the last frame. */
export async function renderTimerGif(
  { style, endMs, expired }: TimerInput, nowMs: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const { digitFont, labelFont } = await fontsOf(style);
  const units = unitList(style);
  // Without a valid deadline, neutral placeholders avoid claiming that time is up.
  const states: string[][] =
    endMs === null
      ? Array<string[]>(FRAME_COUNT).fill(units.map(() => "--"))
      : frameSeconds(endMs, nowMs).map((total) =>
          total === 0 && expired ? [] : splitUnits(total, units).map((value) => String(value).padStart(2, "0")),
        );

  const digitCount = Math.max(2, ...states.flat().map((group) => group.length));
  const geometry = measureLayout(style, digitCount, digitFont, labelFont);
  const { width, height } = geometry;

  let face: ReturnType<typeof createClockFace> | undefined;
  const drawState = (groups: string[]): Pixels => {
    if (groups.length === 0) return drawExpiredText(geometry, style, expired, digitFont);
    face ??= createClockFace(geometry);
    return face(groups);
  };

  let current = drawState(states[0]!);
  const frames: { rect: Rect; pixels: Pixels }[] = [
    { rect: { x: 0, y: 0, w: width, h: height }, pixels: current },
  ];
  for (let i = 1; i < FRAME_COUNT; i++) {
    const changed = states[i]!.join() !== states[i - 1]!.join();
    const next = changed ? drawState(states[i]!) : current;
    const rect = changed ? changedRect(current, next, width, height) : { x: 0, y: 0, w: 1, h: 1 };
    frames.push({ rect, pixels: crop(next, width, rect) });
    current = next;
  }

  // LZW needs at most 12 bits per pixel, so two bytes per pixel is a safe upper bound.
  const capacity = frames.reduce((sum, { pixels }) => sum + pixels.length * 2 + 64, 1024);
  const buffer = new Uint8Array(capacity);
  // No loop option: without a loop extension, players stop on the last frame.
  const writer = new GifWriter(buffer as unknown as Buffer, width, height, { palette: buildPalette(style) });
  for (const { rect, pixels } of frames) {
    writer.addFrame(rect.x, rect.y, rect.w, rect.h, pixels as unknown as number[], {
      delay: FRAME_DELAY,
      disposal: 1,
    });
  }
  return buffer.slice(0, writer.end());
}
