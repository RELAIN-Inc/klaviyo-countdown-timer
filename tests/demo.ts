import { DEFAULT_STYLE, type Style } from "@/lib/style";

export const NOW = Date.parse("2026-12-18T09:27:52Z");
export const DAY = 86_400_000;

export const demoStyle = (patch: Partial<Style> = {}): Style => ({ ...DEFAULT_STYLE, ...patch });

/** A deadline relative to the real clock, for code that does not take a time. */
export const inDays = (days: number) => new Date(Math.floor(Date.now() / 1000) * 1000 + days * DAY).toISOString().replace(".000Z", "+00:00");
