import type { Lang } from "./style";
import { buildTimerUrl, type TimerUrlOptions } from "./timer";

/** States the deadline in words for screen readers and for clients that block images. */
export function buildAltText(end: string, timeZone: string, lang: Lang): string {
  const date = new Date(end);
  const locale = lang === "de" ? "de-DE" : "en-US";
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date).replace(/\s/g, " ");
  const day = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = format({ hour: "numeric", minute: "2-digit" });
  const zone =
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
  return lang === "de"
    ? `Countdown bis ${day} um ${time} Uhr (${zone})`
    : `Countdown to ${day} at ${time} (${zone})`;
}

export interface SnippetOptions {
  /** Absolute https address of the GIF. */
  src: string;
  alt: string;
  width: number;
  /** Where a click leads, or empty for no link. */
  link: string;
}

/**
 * Attribute values keep their real characters, because email tools can break entities in image
 * addresses. Characters that would end the attribute are percent encoded instead.
 */
function plainUrl(value: string): string {
  return value.replace(/["'<>\s]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

/** Builds HTML for a Klaviyo HTML block: one table with one image, inline styles only. */
export function buildSnippet({ src, alt, width, link }: SnippetOptions): string {
  if (!src.startsWith("https://")) throw new Error("The image address must start with https://");
  const image =
    `<img src="${plainUrl(src)}" width="${width}" alt="${alt.replace(/["<>&]/g, "")}" ` +
    `style="display:block;width:100%;max-width:${width}px;height:auto;margin:0 auto;border:0;">`;
  const content = link
    ? `<a href="${plainUrl(link)}" target="_blank" style="display:block;text-decoration:none;">${image}</a>`
    : image;
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">`,
    `  <tr>`,
    `    <td align="center" style="padding:0;text-align:center;">`,
    `      ${content}`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join("\n");
}

/** The complete HTML for a timer, saved or not. */
export function snippetFor(
  origin: string, timer: TimerUrlOptions & { timeZone: string; link: string },
): string {
  return buildSnippet({
    src: buildTimerUrl(origin, timer),
    alt: buildAltText(timer.end, timer.timeZone, timer.style.lang),
    width: timer.style.width,
    link: timer.link,
  });
}
