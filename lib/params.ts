import { MAX_DAYS, parseEnd } from "./time";

export const LANGS = ["en", "de"] as const;
export const FONTS = ["inter", "montserrat"] as const;
export type Lang = (typeof LANGS)[number];
export type FontName = (typeof FONTS)[number];

export const MIN_WIDTH = 240;
export const MAX_WIDTH = 1200;
export const MAX_EXPIRED_LENGTH = 40;

export const DEFAULTS = {
  lang: "en" as Lang,
  bg: "ffffff",
  fg: "111111",
  accent: "6b7280",
  font: "inter" as FontName,
  width: 600,
};

export interface TimerOptions {
  /** Deadline in epoch milliseconds, or null if it is missing or invalid. */
  endMs: number | null;
  lang: Lang;
  bg: string;
  fg: string;
  accent: string;
  font: FontName;
  width: number;
  expired: string;
}

export interface ParsedParams {
  options: TimerOptions;
  /** Names of parameters that were missing, replaced or adjusted. */
  adjusted: string[];
}

/** Returns a lowercase six digit hex color without "#", or null. */
export function normalizeHex(input: string): string | null {
  const hex = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^[0-9a-f]{3}$/.test(hex)) return hex.replace(/./g, "$&$&");
  return null;
}

/** Keeps only characters the bundled fonts can draw and enforces the length limit. */
export function cleanExpired(input: string): string {
  const text = input
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[^\u0020-\u007e\u00a1-\u017f\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac]/g, "")
    .trim();
  return text.slice(0, MAX_EXPIRED_LENGTH).trim();
}

/** Never throws. Every invalid value falls back to something that can be rendered. */
export function parseParams(query: URLSearchParams, nowMs: number): ParsedParams {
  const adjusted: string[] = [];

  function read<T>(name: string, fallback: T, parse: (raw: string) => T | null): T {
    const raw = query.get(name);
    if (raw === null || raw === "") return fallback;
    const value = parse(raw);
    if (value === null) adjusted.push(name);
    return value ?? fallback;
  }

  let endMs = parseEnd(query.get("end") ?? "");
  if (endMs !== null && endMs - nowMs >= (MAX_DAYS + 1) * 86_400_000) endMs = null;
  if (endMs === null) adjusted.push("end");

  const options: TimerOptions = {
    endMs,
    lang: read("lang", DEFAULTS.lang, (raw) => LANGS.find((l) => l === raw.toLowerCase()) ?? null),
    bg: read("bg", DEFAULTS.bg, normalizeHex),
    fg: read("fg", DEFAULTS.fg, normalizeHex),
    accent: read("accent", DEFAULTS.accent, normalizeHex),
    font: read("font", DEFAULTS.font, (raw) => FONTS.find((f) => f === raw.toLowerCase()) ?? null),
    width: read("width", DEFAULTS.width, (raw) => {
      if (!/^\d{1,6}$/.test(raw)) return null;
      const clamped = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Number(raw)));
      if (clamped !== Number(raw)) adjusted.push("width");
      return clamped;
    }),
    expired: read("expired", "", (raw) => {
      const clean = cleanExpired(raw);
      if (clean !== raw) adjusted.push("expired");
      return clean;
    }),
  };
  return { options, adjusted };
}
