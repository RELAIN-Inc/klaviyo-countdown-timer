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
const SHORT_DELAY = 2; // Shorter delays are slowed down by many programs.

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
const TRANSPARENT = 112;
const PALETTE_SIZE = 128;
type RampName = keyof typeof RAMPS;

/** Ramps whose lower color is the image background. These edges meet transparent pixels. */
function rampsOnBackground(style: Style): RampName[] {
  if (style.layout === "plain") return ["digit", "label", "separator"];
  return style.layout === "cards" ? ["separator", "outer"] : ["outer"];
}

type Pixels = Uint8Array;
interface Rect { x: number; y: number; w: number; h: number }

function buildPalette(style: Style): number[] {
  // With a transparent background, edges blend into the color of the email instead.
  const bg = style.transparent ? style.emailBg : style.bg;
  const surface = style.layout === "plain" ? bg : style.cardColor;
  const behindSeparator = style.layout === "card" ? style.cardColor : bg;
  const edge = style.border > 0 ? style.borderColor : style.cardColor;
  const colors: Record<RampName, [string, string]> = {
    digit: [surface, style.digitColor],
    label: [surface, style.labelColor],
    separator: [behindSeparator, style.separatorColor],
    outer: [bg, edge],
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
  // Programs without support for transparency show this color.
  if (style.transparent) palette[TRANSPARENT] = palette[RAMPS.outer.start]!;
  return palette;
}

/** Maps 0 to 255 coverage to a palette index of a ramp. */
type IndexOf = (name: RampName, coverage: number) => number;

/** A GIF pixel is either transparent or opaque, so partly covered edge pixels need a decision. */
function pixelIndex(style: Style): IndexOf {
  const open = new Set(style.transparent ? rampsOnBackground(style) : []);
  // Almost empty pixels would only add a faint outline, so smooth edges skip them.
  const threshold = style.edges === "sharp" ? 128 : 24;
  return (name, coverage) => {
    const { start, shades } = RAMPS[name];
    if (open.has(name)) {
      if (coverage < threshold) return TRANSPARENT;
      if (style.edges === "sharp") return start + shades - 1;
    }
    return start + Math.round((coverage * (shades - 1)) / 255);
  };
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
  /** The image without its outer spacing. */
  area: Rect;
  indexOf: IndexOf;
  /** Palette index where nothing is drawn and there are no cards. */
  blank: number;
  columns: { center: number; card: Rect }[];
  cards: Rect[];
  separators: number[];
  radius: number;
  border: number;
  inset: number;
  /** Top of the digits. */
  top: number;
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
  const fullWidth = Math.round(style.width * scale);
  const outer = Math.round(Math.min(style.outerSpacing * scale, fullWidth * 0.2));
  // Everything below is laid out in the area inside the outer spacing.
  const width = fullWidth - 2 * outer;
  const autoBase = style.width * (width / fullWidth);
  const units = unitList(style);
  const n = units.length;
  const isCards = style.layout === "cards";

  const border = style.layout === "plain" ? 0 : style.border * scale;
  const inset = border + style.padding * scale;
  const digitTarget = (style.digitSize || autoBase * 0.14) * scale;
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
  const labelSize = Math.min((style.labelSize || autoBase * 0.036) * scale, maxContent / longest);

  const digitsWidth = digitCount * widest * digitSize;
  const content = Math.max(digitsWidth, 2 * widest * fit(2), labels.length ? longest * labelSize : 0);
  const column = Math.min(maxColumn, content * (isCards ? 1 : 1.15) + 2 * cardInset);
  const left = outer + (width - n * column - (n - 1) * gap) / 2;

  const labelGap = Math.max(6 * scale, digitHeight * 0.22);
  const labelBlock = labels.length ? labelGap + labelSize * 0.95 : 0;
  const height = Math.max(1, Math.round(2 * inset + digitHeight + labelBlock));

  const area = { x: outer, y: outer, w: width, h: height };
  const top = outer + inset;

  const columns = units.map((_, i) => {
    const x = left + i * (column + gap);
    return { center: x + column / 2, card: { x, y: outer, w: column, h: height } };
  });
  return {
    width: fullWidth,
    height: height + 2 * outer,
    area,
    indexOf: pixelIndex(style),
    blank: style.transparent && style.layout === "plain" ? TRANSPARENT : RAMPS.digit.start,
    columns,
    cards:
      style.layout === "plain" ? [] : isCards ? columns.map(({ card }) => card) : [area],
    separators: style.separator === "colon" ? columns.slice(1).map(({ card }) => card.x - gap / 2) : [],
    radius: style.radius * scale,
    border,
    inset,
    top,
    digitFont: digitFont(digitSize),
    labelFont: labelFont(labelSize),
    labels,
    digitHeight,
    digitBaseline: Math.round(top + (digitHeight + digitSize * (ascent - descent)) / 2),
    digitDescent: Math.ceil(digitSize * descent),
    labelBaseline: Math.round(top + digitHeight + labelGap + labelSize * 0.73),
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
  const { width, height, radius, border, indexOf, blank } = geometry;
  const rgba = drawRgba(width, height, (ctx) => {
    ctx.fillStyle = "#f00";
    for (const card of cards) fillCard(ctx, card, 0, radius);
    ctx.fillStyle = "#0f0";
    for (const card of cards) fillCard(ctx, card, border, radius);
    ctx.fillStyle = "#00f";
    drawText(ctx);
  });
  const pixels = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
    const text = rgba[p + 2]!;
    if (text > 4) {
      pixels[i] = indexOf(textRamp, text);
    } else if (cards.length === 0 || rgba[p + 1] === 255) {
      pixels[i] = blank;
    } else if (rgba[p] === 255) {
      pixels[i] = indexOf("inner", rgba[p + 1]!);
    } else {
      pixels[i] = indexOf("outer", rgba[p]!);
    }
  }
  return pixels;
}

interface Sprite { w: number; h: number; pixels: Pixels }

function makeSprite(
  indexOf: IndexOf, w: number, h: number, ramp: RampName, draw: (ctx: SKRSContext2D) => void,
): Sprite {
  const rgba = drawRgba(w, h, (ctx) => {
    ctx.fillStyle = "#fff";
    draw(ctx);
  });
  const pixels = new Uint8Array(w * h);
  for (let i = 0; i < pixels.length; i++) {
    // 255 marks pixels that stay as they are. It is not a valid palette index.
    const index = rgba[i * 4]! > 4 ? indexOf(ramp, rgba[i * 4]!) : TRANSPARENT;
    pixels[i] = index === TRANSPARENT ? 255 : index;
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
  const { width, height, columns, digitHeight, digitBaseline, digitDescent, advance, indexOf } = geometry;
  const background = drawBackground(geometry, geometry.cards, "label", (ctx) => {
    ctx.font = geometry.labelFont;
    geometry.labels.forEach((label, i) => ctx.fillText(label, columns[i]!.center, geometry.labelBaseline));
  });

  if (geometry.separators.length > 0) {
    const size = Math.ceil(geometry.dotRadius * 2) + 2;
    const dot = makeSprite(indexOf, size, size, "separator", (ctx) => {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, geometry.dotRadius, 0, Math.PI * 2);
      ctx.fill();
    });
    for (const x of geometry.separators) {
      for (const level of [0.3, 0.7]) {
        const y = geometry.top + digitHeight * level;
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
      sprite = makeSprite(indexOf, spriteW, spriteH, "digit", (ctx) => {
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
  const { columns, cards } = geometry;
  // One card replaces the row of cards and keeps its outline.
  const first = columns[0]!.card;
  const last = columns.at(-1)!.card;
  const row = { ...first, w: last.x + last.w - first.x };
  const area = style.layout === "cards" ? row : geometry.area;
  return drawBackground(geometry, cards.length > 0 ? [area] : [], "digit", (ctx) => {
    ctx.font = digitFont(100);
    const room = area.w - 2 * Math.min(Math.max(geometry.inset, area.w * 0.05), area.w * 0.2);
    const size = Math.min(geometry.area.w * 0.08, area.h * 0.5, (room * 100) / Math.max(1, ctx.measureText(text).width));
    ctx.font = digitFont(size);
    ctx.fillText(text, area.x + area.w / 2, Math.round(area.y + area.h / 2 + size * 0.36));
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

interface Frame {
  rect: Rect;
  pixels: Pixels;
  delay: number;
  /** Clears the area of this frame before the next one appears. */
  isRemoved: boolean;
}

const union = (a: Rect | null, b: Rect | null): Rect | null => {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Turns one image per second into GIF frames that contain as few pixels as possible. */
function buildFrames(images: Pixels[], width: number, height: number): Frame[] {
  const full: Rect = { x: 0, y: 0, w: width, h: height };
  const frame = (image: Pixels, rect: Rect, isRemoved = false, delay = FRAME_DELAY): Frame =>
    ({ rect, pixels: crop(image, width, rect), delay, isRemoved });
  const still = (image: Pixels) => frame(image, { x: 0, y: 0, w: 1, h: 1 });

  // The area that changes on the way to the next second.
  const changes = images.map((image, i) => {
    const next = images[i + 1];
    return next && next !== image ? changedRect(image, next, width, height) : null;
  });
  const isCleared = images.some((image, i) => {
    const rect = changes[i];
    if (!rect) return false;
    const before = crop(image, width, rect);
    const after = crop(images[i + 1]!, width, rect);
    return before.some((value, p) => value !== TRANSPARENT && after[p] === TRANSPARENT);
  });
  if (!isCleared) {
    return images.map((image, i) => {
      if (i === 0) return frame(image, full);
      const rect = changes[i - 1];
      return rect ? frame(image, rect) : still(image);
    });
  }

  // A frame cannot erase single pixels, it can only be removed as a whole. So each second draws
  // the area that has to disappear next, and removes it. The area grows once more digits change.
  const frames = [frame(images[0]!, full, changes[0] !== null)];
  let area: Rect | null = null;
  for (let i = 1; i < images.length; i++) {
    const image = images[i]!;
    const wasCleared = changes[i - 1] !== null;
    area = union(area, changes[i]!);
    let delay = FRAME_DELAY;
    if (i === 1 && wasCleared) {
      // The first image is complete, as some programs show nothing else. Removing it removes
      // everything, so a very short frame puts back the parts that stay.
      const rest = image.slice();
      if (area) {
        for (let y = area.y; y < area.y + area.h; y++) {
          rest.fill(TRANSPARENT, y * width + area.x, y * width + area.x + area.w);
        }
        delay -= SHORT_DELAY;
      }
      frames.push(frame(rest, full, false, area ? SHORT_DELAY : FRAME_DELAY));
      if (!area) continue;
    }
    if (area && (wasCleared || changes[i])) frames.push(frame(image, area, changes[i] !== null, delay));
    else frames.push(still(image));
  }
  return frames;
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

  const images: Pixels[] = [];
  for (const [i, state] of states.entries()) {
    const isSame = i > 0 && state.join() === states[i - 1]!.join();
    images.push(isSame ? images[i - 1]! : drawState(state));
  }
  const frames = buildFrames(images, width, height);

  // LZW needs at most 12 bits per pixel, so two bytes per pixel is a safe upper bound.
  const capacity = frames.reduce((sum, { pixels }) => sum + pixels.length * 2 + 64, 1024);
  const buffer = new Uint8Array(capacity);
  // No loop option: without a loop extension, players stop on the last frame.
  const writer = new GifWriter(buffer as unknown as Buffer, width, height, { palette: buildPalette(style) });
  frames.forEach(({ rect, pixels, delay, isRemoved }) => {
    writer.addFrame(rect.x, rect.y, rect.w, rect.h, pixels as unknown as number[], {
      delay,
      disposal: isRemoved ? 2 : 1,
      ...(style.transparent && { transparent: TRANSPARENT }),
    });
  });
  return buffer.slice(0, writer.end());
}
