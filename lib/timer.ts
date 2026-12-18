import { cleanText, MAX_EXPIRED_LENGTH, styleFromQuery, styleToQuery, FIELDS, type Style } from "./style";
import { MAX_DAYS, parseEnd } from "./time";

/** Everything the renderer needs to draw one timer. */
export interface TimerInput {
  style: Style;
  /** Deadline in epoch milliseconds, or null if it is missing or invalid. */
  endMs: number | null;
  expired: string;
}

const TIMER_ID = /^[0-9a-f]{16}-[0-9a-f]{32}$/;
export const isTimerId = (value: string): boolean => TIMER_ID.test(value);

/** Parses a deadline and rejects those that need more than three digits for days. */
export function usableEnd(input: string, nowMs: number): number | null {
  const endMs = parseEnd(input);
  return endMs !== null && endMs - nowMs < (MAX_DAYS + 1) * 86_400_000 ? endMs : null;
}

/** Never throws. Every invalid value falls back to something that can be rendered. */
export function timerFromQuery(query: URLSearchParams, nowMs: number) {
  const { style, adjusted } = styleFromQuery(query);
  const endMs = usableEnd(query.get("end") ?? "", nowMs);
  const rawExpired = query.get("expired") ?? "";
  const expired = cleanText(rawExpired, MAX_EXPIRED_LENGTH);
  const id = query.get("t") ?? "";

  const names = adjusted.map((key) => FIELDS[key].param);
  if (endMs === null) names.unshift("end");
  if (expired !== rawExpired) names.push("expired");
  const input: TimerInput = { style, endMs, expired };
  return { input, id: isTimerId(id) ? id : null, adjusted: names };
}

export interface TimerUrlOptions {
  end: string;
  expired: string;
  style: Style;
  /** Set for saved timers only. */
  id?: string;
}

/**
 * A saved timer is addressed by its ID alone, so its address never changes. All settings come
 * from the store. Without an ID, the address contains every setting.
 */
export function buildTimerUrl(origin: string, { end, expired, style, id }: TimerUrlOptions): string {
  if (id) return `${origin}/api/timer.gif?t=${id}`;
  const query = new URLSearchParams();
  query.set("end", end);
  for (const [name, value] of styleToQuery(style)) query.set(name, value);
  if (expired) query.set("expired", expired);
  return `${origin}/api/timer.gif?${query}`;
}

export const MAX_LINK_LENGTH = 1000;

/** Returns a normalized http or https address, an empty string, or null if it is not valid. */
export function normalizeLink(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.href.length <= MAX_LINK_LENGTH ? url.href : null;
  } catch {
    return null;
  }
}
