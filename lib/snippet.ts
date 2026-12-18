import type { FontName, Lang } from "./params";

export interface TimerConfig {
  /** ISO 8601 date time with offset. */
  end: string;
  timeZone: string;
  lang: Lang;
  bg: string;
  fg: string;
  accent: string;
  font: FontName;
  width: number;
  expired: string;
}

/** Every setting is written out, so a later change of defaults never alters sent emails. */
export function buildTimerUrl(origin: string, config: TimerConfig): string {
  const { end, lang, bg, fg, accent, font, width, expired } = config;
  const query = new URLSearchParams({ end, lang, bg, fg, accent, font, width: String(width) });
  if (expired) query.set("expired", expired);
  return `${origin}/api/timer.gif?${query}`;
}

/** States the deadline in words for screen readers and for clients that block images. */
export function buildAltText({ end, lang, timeZone }: TimerConfig): string {
  const date = new Date(end);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-US", { ...options, timeZone })
      .format(date)
      .replace(/\s/g, " ");
  const day = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = format({ hour: "numeric", minute: "2-digit" });
  const zone =
    new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-US", { timeZone, timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
  return lang === "de"
    ? `Countdown bis ${day} um ${time} Uhr (${zone})`
    : `Countdown to ${day} at ${time} (${zone})`;
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildSnippet(origin: string, config: TimerConfig): string {
  const src = escapeAttribute(buildTimerUrl(origin, config));
  const alt = escapeAttribute(buildAltText(config));
  return `<img src="${src}" width="${config.width}" alt="${alt}" style="display:block;max-width:100%;">`;
}
