import type { Design, Timer } from "./records";
import { NEW_STYLE, parseDraft, toDraft, type Style, type StyleDraft } from "./style";

/** What the form for a timer holds while someone fills it in. */
export interface TimerDraft {
  /** The design the look comes from, or empty until one is chosen. */
  designId: string;
  name: string;
  date: string;
  time: string;
  timeZone: string;
  expired: string;
  link: string;
  style: StyleDraft;
}

/** Every time zone the form offers. A saved zone stays in the list, even if this browser does not know it. */
export const timeZones = (saved?: string): string[] =>
  [...new Set(["UTC", ...(saved ? [saved] : []), ...Intl.supportedValuesOf("timeZone")])];

/** The time zone of the browser, or UTC if the list does not contain it. */
export function browserZone(): string {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZones().includes(zone) ? zone : "UTC";
}

export const EXAMPLES: { name: string; days: number; time: string; expired: Record<string, string> }[] = [
  {
    name: "Order by this date for on-time delivery", days: 5, time: "12:00",
    expired: { en: "The order window has closed", de: "Der Bestellschluss ist vorbei" },
  },
  {
    name: "Change your next subscription box", days: 3, time: "23:59",
    expired: { en: "Your next box is being packed", de: "Deine nächste Box wird gepackt" },
  },
  {
    name: "Early access ends", days: 2, time: "18:00",
    expired: { en: "Early access has ended", de: "Der Early Access ist beendet" },
  },
  {
    name: "Loyalty points expire", days: 14, time: "23:59",
    expired: { en: "These points have expired", de: "Diese Punkte sind verfallen" },
  },
];

/** Settings under "Units and labels". They belong to the timer, everything else is its appearance. */
const CONTENT_KEYS = [
  "units", "labels", "lang", "labelDays", "labelHours", "labelMinutes", "labelSeconds",
] as const satisfies (keyof Style)[];

const isContent = (key: string) => (CONTENT_KEYS as readonly string[]).includes(key);

/** Calendar date in a time zone, a number of days from today, as YYYY-MM-DD. */
export function dateInZone(days: number, timeZone: string): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Translates the closing text only while it still matches an example. */
export function translateExpired(expired: string, from: string, to: string): string {
  return EXAMPLES.find((example) => example.expired[from] === expired)?.expired[to] ?? expired;
}

const lookOf = (style: Style) => JSON.stringify(Object.entries(style).filter(([key]) => !isContent(key)).sort());
const sameLook = (a: Style, b: Style) => lookOf(a) === lookOf(b);

export function newTimerDraft(design?: Design): TimerDraft {
  const style = design?.style ?? NEW_STYLE;
  const example = EXAMPLES[0]!;
  const timeZone = browserZone();
  return {
    designId: design?.id ?? "", name: "", date: dateInZone(example.days, timeZone), time: example.time,
    timeZone, expired: example.expired[style.lang]!, link: "", style: toDraft(style),
  };
}

/** A timer keeps its place in the list of its first design, but its look can come from another one. */
export function savedTimerDraft(timer: Timer, designs: Design[]): TimerDraft {
  const own = designs.find((design) => design.id === timer.designId && sameLook(design.style, timer.style));
  const source = own ?? designs.find((design) => sameLook(design.style, timer.style));
  return {
    designId: source?.id ?? timer.designId, name: timer.name, date: timer.end.slice(0, 10), time: timer.end.slice(11, 16),
    timeZone: timer.timeZone, expired: timer.expired, link: timer.link, style: toDraft(timer.style),
  };
}

/** True if the appearance matches no saved design, so choosing a design would lose something. */
export function hasOwnLook(draft: TimerDraft, designs: Design[]): boolean {
  if (!draft.designId) return false;
  const { style, adjusted } = parseDraft(draft.style);
  if (adjusted.some((key) => !isContent(key))) return true;
  return !designs.some((design) => sameLook(design.style, style));
}

/**
 * Takes the appearance of a design and keeps everything else. Units and labels follow the design
 * only for a new timer, and only until someone changes them.
 */
export function applyDesign(draft: TimerDraft, design: Design, designs: Design[], isSaved: boolean): TimerDraft {
  const before = toDraft(designs.find(({ id }) => id === draft.designId)?.style ?? NEW_STYLE);
  const keepsContent = isSaved || CONTENT_KEYS.some((key) => draft.style[key] !== before[key]);
  const style = toDraft(design.style);
  if (keepsContent) for (const key of CONTENT_KEYS) style[key] = draft.style[key];
  return { ...draft, designId: design.id, style, expired: translateExpired(draft.expired, draft.style.lang, style.lang) };
}
