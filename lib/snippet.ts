import type { Lang, Style } from "./style";
import { buildTimerUrl, type TimerUrlOptions } from "./timer";

/**
 * Names no date on purpose. The text is part of the HTML in the email, so it would keep an old
 * deadline after the timer was changed.
 */
export const ALT_TEXT: Record<Lang, string> = { en: "Countdown timer", de: "Countdown-Timer" };

export interface SnippetOptions {
  /** Absolute https address of the GIF. */
  src: string;
  alt: string;
  width: number;
  /** Where a click leads, or empty for no link. */
  link: string;
  /** Hex color without "#" for the table cell, or empty for none. */
  background: string;
}

/** A transparent timer has to show the color of the email, so its cell gets no color. */
export const cellBackground = (style: Style): string => (style.transparent ? "" : style.bg);

/**
 * Attribute values keep their real characters, because email tools can break entities in image
 * addresses. Characters that would end the attribute are percent encoded instead.
 */
function plainUrl(value: string): string {
  return value.replace(/["'<>\s]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

/** Builds HTML for a Klaviyo HTML block: one table with one image, inline styles only. */
export function buildSnippet({ src, alt, width, link, background }: SnippetOptions): string {
  if (!src.startsWith("https://")) throw new Error("The image address must start with https://");
  const image =
    `<img src="${plainUrl(src)}" width="${width}" alt="${alt.replace(/["<>&]/g, "")}" ` +
    `style="display:block;width:100%;max-width:${width}px;height:auto;margin:0 auto;border:0;">`;
  const content = link
    ? `<a href="${plainUrl(link)}" target="_blank" style="display:block;text-decoration:none;">${image}</a>`
    : image;
  // Some versions of Outlook read the attribute only.
  const cell = background
    ? `<td align="center" bgcolor="#${background}" style="padding:0;text-align:center;background-color:#${background};">`
    : `<td align="center" style="padding:0;text-align:center;">`;
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">`,
    `  <tr>`,
    `    ${cell}`,
    `      ${content}`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join("\n");
}

/** The complete HTML for a timer, saved or not. */
export function snippetFor(origin: string, timer: TimerUrlOptions & { link: string }): string {
  return buildSnippet({
    src: buildTimerUrl(origin, timer),
    alt: ALT_TEXT[timer.style.lang],
    width: timer.style.width,
    link: timer.link,
    background: cellBackground(timer.style),
  });
}
