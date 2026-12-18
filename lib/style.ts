import type { Unit } from "./time";

export const FONT_LIST = {
  inter: { name: "Inter", weights: [400, 500, 600, 700] },
  montserrat: { name: "Montserrat", weights: [400, 500, 600, 700] },
  roboto: { name: "Roboto", weights: [400, 500, 600, 700] },
  "open-sans": { name: "Open Sans", weights: [400, 500, 600, 700] },
  lato: { name: "Lato", weights: [400, 700, 900] },
  poppins: { name: "Poppins", weights: [400, 500, 600, 700] },
  lora: { name: "Lora", weights: [400, 500, 600, 700] },
  oswald: { name: "Oswald", weights: [400, 500, 600, 700] },
  "dm-sans": { name: "DM Sans", weights: [400, 500, 600, 700] },
  "bebas-neue": { name: "Bebas Neue", weights: [400] },
} as const satisfies Record<string, { name: string; weights: readonly number[] }>;

export type BundledFont = keyof typeof FONT_LIST;
export const BUNDLED_FONTS = Object.keys(FONT_LIST) as BundledFont[];
/** "custom" draws with the file behind fontUrl. */
export type FontChoice = BundledFont | "custom";

export type Lang = "en" | "de";
export type Layout = "plain" | "card" | "cards";
export type Separator = "none" | "colon";
export type Edges = "sharp" | "smooth";

/** Output images are never wider than this, whatever the width and scale. */
export const MAX_IMAGE_WIDTH = 1200;
export const MAX_EXPIRED_LENGTH = 40;
export const MAX_LABEL_LENGTH = 20;

/** Everything that defines how a timer looks. This is what a design stores. */
export interface Style {
  units: string;
  labels: boolean;
  lang: Lang;
  labelDays: string;
  labelHours: string;
  labelMinutes: string;
  labelSeconds: string;
  layout: Layout;
  radius: number;
  border: number;
  gap: number;
  padding: number;
  /** Space between the timer and the edge of the image. */
  outerSpacing: number;
  separator: Separator;
  bg: string;
  /** Replaces the background color. Only cards, text and separators stay visible. */
  transparent: boolean;
  /** How the timer ends where it meets a transparent background. */
  edges: Edges;
  /** Color of the email behind the timer. Smooth edges blend into it. */
  emailBg: string;
  cardColor: string;
  borderColor: string;
  digitColor: string;
  labelColor: string;
  separatorColor: string;
  digitFont: FontChoice;
  digitWeight: number;
  labelFont: FontChoice;
  labelWeight: number;
  fontUrl: string;
  /** 0 picks a size that suits the width. */
  digitSize: number;
  labelSize: number;
  width: number;
  scale: number;
}

/**
 * Stands in for settings that are missing from an address. Never change a value, because timers
 * in sent emails would change with it. NEW_STYLE holds the start values of the forms.
 */
export const DEFAULT_STYLE: Style = {
  units: "dhms",
  labels: true,
  lang: "en",
  labelDays: "",
  labelHours: "",
  labelMinutes: "",
  labelSeconds: "",
  layout: "plain",
  radius: 12,
  border: 0,
  gap: 16,
  padding: 16,
  outerSpacing: 0,
  separator: "colon",
  bg: "ffffff",
  transparent: false,
  edges: "sharp",
  emailBg: "ffffff",
  cardColor: "f3f4f6",
  borderColor: "d1d5db",
  digitColor: "111111",
  labelColor: "6b7280",
  separatorColor: "6b7280",
  digitFont: "inter",
  digitWeight: 700,
  labelFont: "inter",
  labelWeight: 600,
  fontUrl: "",
  digitSize: 0,
  labelSize: 0,
  width: 600,
  scale: 2,
};

/** Where new designs start. Cards keep the numbers readable on light and dark emails. */
export const NEW_STYLE: Style = {
  ...DEFAULT_STYLE, outerSpacing: 24, transparent: true, edges: "sharp",
  layout: "cards", cardColor: "16362a", digitColor: "ffffff", labelColor: "dbfbe4",
};

/** Settings that designs and timers from earlier versions do not have. */
const ADDED_LATER = ["outerSpacing", "transparent", "edges", "emailBg"] as const satisfies (keyof Style)[];

const isAddedLater = (key: string) => (ADDED_LATER as readonly string[]).includes(key);

/** Fills in settings that were added later, with values that keep the look as it was. */
export function completeStyle(style: Style): Style {
  if (ADDED_LATER.every((key) => style[key] !== undefined)) return style;
  // Only these settings are filled in. A record that lacks others is damaged and stays invalid.
  const entries = STYLE_KEYS.map((key) => [key, style[key] ?? (isAddedLater(key) ? DEFAULT_STYLE[key] : undefined)]);
  return Object.fromEntries(entries) as Style;
}

interface Parsed<T> {
  value: T;
  /** False if the input was out of range or had to be changed. */
  exact: boolean;
}

interface Field<T> {
  /** Name of the URL parameter. */
  param: string;
  /** Returns null if the input cannot be used at all. */
  parse: (raw: string) => Parsed<T> | null;
  /** Shown next to the form field if the input is not exact. */
  help: string;
}

/** Contrast ratio of two hex colors as defined by WCAG, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string) =>
    [0, 2, 4].reduce((sum, at, i) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return sum + [0.2126, 0.7152, 0.0722][i]! * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** A typical background of an email in dark mode. */
export const DARK_BACKGROUND = "1e1e1e";

/** Parts without a card behind them that are hard to see once an email turns dark. */
export function hardToSeeInDarkMode(style: Style): string[] {
  if (!style.transparent || style.layout === "card") return [];
  const parts: [string, string, boolean][] = [
    ["numbers", style.digitColor, style.layout === "plain"],
    ["labels", style.labelColor, style.layout === "plain" && style.labels],
    ["separators", style.separatorColor, style.separator === "colon"],
  ];
  return parts.filter(([, color, isOpen]) => isOpen && contrast(color, DARK_BACKGROUND) < 2).map(([name]) => name);
}

/** A background for small previews on which the timer can be seen. */
export function thumbBackground(style: Style): string {
  if (!style.transparent) return `#${style.bg}`;
  if (style.edges === "smooth") return `#${style.emailBg}`;
  return style.layout === "plain" && contrast(style.digitColor, "ffffff") < 2 ? `#${DARK_BACKGROUND}` : "#ffffff";
}

/** Returns a lowercase six digit hex color without "#", or null. */
export function normalizeHex(input: string): string | null {
  const hex = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^[0-9a-f]{3}$/.test(hex)) return hex.replace(/./g, "$&$&");
  return null;
}

/** Keeps only characters the bundled fonts can draw and enforces a length limit. */
export function cleanText(input: string, maxLength: number): string {
  return input
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[^\u0020-\u007e\u00a1-\u017f\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac]/g, "")
    .trim()
    .slice(0, maxLength)
    .trim();
}

export const TEXT_HELP = "Use Latin letters, numbers and punctuation only.";

function text(param: string, maxLength: number): Field<string> {
  return {
    param,
    help: TEXT_HELP,
    parse: (raw) => {
      const value = cleanText(raw, maxLength);
      return { value, exact: value === raw.trim().replace(/\s+/g, " ") };
    },
  };
}

function color(param: string): Field<string> {
  return {
    param,
    help: "Use a hex color such as #1a2b3c.",
    parse: (raw) => {
      const value = normalizeHex(raw);
      return value === null ? null : { value, exact: true };
    },
  };
}

function choice<T extends string | number>(param: string, options: readonly T[]): Field<T> {
  return {
    param,
    help: `Choose one of: ${options.join(", ")}.`,
    parse: (raw) => {
      const value = options.find((option) => String(option) === raw.toLowerCase());
      return value === undefined ? null : { value, exact: true };
    },
  };
}

function size(param: string, min: number, max: number, allowAuto = false): Field<number> {
  return {
    param,
    help: `Enter a whole number from ${min} to ${max}.`,
    parse: (raw) => {
      if (allowAuto && (raw === "0" || raw === "")) return { value: 0, exact: true };
      if (!/^\d{1,6}$/.test(raw)) return null;
      const value = Math.min(max, Math.max(min, Number(raw)));
      return { value, exact: value === Number(raw) };
    },
  };
}

function flag(param: string): Field<boolean> {
  return {
    param,
    help: "Use 1 or 0.",
    parse: (raw) => (raw === "1" || raw === "0" ? { value: raw === "1", exact: true } : null),
  };
}

const fontChoices: readonly FontChoice[] = [...BUNDLED_FONTS, "custom"];
const weights = [400, 500, 600, 700, 900] as const;

/** The single source for parameter names, validation and limits. */
export const FIELDS: { [K in keyof Style]: Field<Style[K]> } = {
  units: {
    param: "units",
    help: "Show at least one unit.",
    parse: (raw) => {
      const value = [..."dhms"].filter((unit) => raw.toLowerCase().includes(unit)).join("");
      return value ? { value, exact: /^[dhms]+$/i.test(raw) } : null;
    },
  },
  labels: flag("labels"),
  lang: choice("lang", ["en", "de"]),
  labelDays: text("labeldays", MAX_LABEL_LENGTH),
  labelHours: text("labelhours", MAX_LABEL_LENGTH),
  labelMinutes: text("labelminutes", MAX_LABEL_LENGTH),
  labelSeconds: text("labelseconds", MAX_LABEL_LENGTH),
  layout: choice("layout", ["plain", "card", "cards"]),
  radius: size("radius", 0, 100),
  border: size("border", 0, 20),
  gap: size("gap", 0, 80),
  padding: size("padding", 0, 80),
  outerSpacing: size("outer", 0, 100),
  separator: choice("sep", ["none", "colon"]),
  bg: color("bg"),
  transparent: flag("transparent"),
  edges: choice("edges", ["sharp", "smooth"]),
  emailBg: color("emailbg"),
  cardColor: color("cardcolor"),
  borderColor: color("bordercolor"),
  digitColor: color("digitcolor"),
  labelColor: color("labelcolor"),
  separatorColor: color("sepcolor"),
  digitFont: choice("font", fontChoices),
  digitWeight: choice("weight", weights),
  labelFont: choice("labelfont", fontChoices),
  labelWeight: choice("labelweight", weights),
  fontUrl: {
    param: "fonturl",
    help: "Enter a full https address without a login or a port.",
    parse: (raw) => {
      if (raw === "") return { value: "", exact: true };
      const value = normalizeFontUrl(raw);
      return value === null ? null : { value, exact: true };
    },
  },
  digitSize: size("digitsize", 10, 200, true),
  labelSize: size("labelsize", 8, 60, true),
  width: size("width", 240, 1200),
  scale: choice("scale", [1, 2]),
};

export const STYLE_KEYS = Object.keys(FIELDS) as (keyof Style)[];
const OPTIONAL: ReadonlySet<keyof Style> = new Set([
  "labelDays", "labelHours", "labelMinutes", "labelSeconds", "fontUrl", "digitSize", "labelSize",
]);

/** Syntax check only. The server also checks where the host name points to. */
export function normalizeFontUrl(raw: string): string | null {
  if (raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  url.hash = "";
  return url.href;
}

/** A style in which every value is a string, as in a URL or a form. */
export type StyleDraft = Record<keyof Style, string>;

export function toDraft(style: Style): StyleDraft {
  return Object.fromEntries(
    STYLE_KEYS.map((key) => {
      const value = style[key];
      return [key, typeof value === "boolean" ? (value ? "1" : "0") : String(value)];
    }),
  ) as StyleDraft;
}

/** Never throws. Reports the keys whose input was not usable exactly as given. */
export function parseDraft(draft: Partial<StyleDraft>): { style: Style; adjusted: (keyof Style)[] } {
  const style = { ...DEFAULT_STYLE };
  const adjusted: (keyof Style)[] = [];

  function read<K extends keyof Style>(key: K): void {
    const raw = draft[key];
    if (raw === undefined) return;
    const parsed = FIELDS[key].parse(raw);
    if (parsed) style[key] = parsed.value;
    if (!parsed?.exact) adjusted.push(key);
  }
  STYLE_KEYS.forEach(read);

  // A font address on its own is meant for the whole timer.
  if (style.fontUrl) {
    if (draft.digitFont === undefined) style.digitFont = "custom";
    if (draft.labelFont === undefined) style.labelFont = "custom";
  }
  return { style, adjusted };
}

/** Reads a style from untrusted JSON. Returns null if anything is missing or invalid. */
export function parseStoredStyle(input: unknown): Style | null {
  if (typeof input !== "object" || input === null) return null;
  const record = input as Record<string, unknown>;
  const draft: Partial<StyleDraft> = {};
  for (const key of STYLE_KEYS) {
    const value = record[key] === undefined && isAddedLater(key) ? DEFAULT_STYLE[key] : record[key];
    if (typeof value !== typeof DEFAULT_STYLE[key]) return null;
    draft[key] = typeof value === "boolean" ? (value ? "1" : "0") : String(value);
  }
  const { style, adjusted } = parseDraft(draft);
  return adjusted.length === 0 ? style : null;
}

export function styleFromQuery(query: URLSearchParams) {
  const draft: Partial<StyleDraft> = {};
  for (const key of STYLE_KEYS) {
    const raw = query.get(FIELDS[key].param);
    if (raw !== null && raw !== "") draft[key] = raw;
  }
  return parseDraft(draft);
}

/** Writes out every setting, so a later change of defaults never alters sent emails. */
export function styleToQuery(style: Style): [string, string][] {
  const draft = toDraft(style);
  return STYLE_KEYS.filter((key) => !(OPTIONAL.has(key) && (draft[key] === "" || draft[key] === "0")))
    .map((key) => [FIELDS[key].param, draft[key]]);
}

export function unitList(style: Style): Unit[] {
  return [...style.units] as Unit[];
}

/** The closest weight that a bundled font offers. */
export function availableWeight(font: BundledFont, wanted: number): number {
  return [...FONT_LIST[font].weights].sort(
    (a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a,
  )[0]!;
}
