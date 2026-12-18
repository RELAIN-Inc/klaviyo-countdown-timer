import { randomBytes } from "node:crypto";
import type { StoreBackend } from "./store/backend";
import { cleanText, completeStyle, MAX_EXPIRED_LENGTH, parseStoredStyle, type Style } from "./style";
import { MAX_DAYS } from "./time";
import { isTimerId, normalizeLink, usableEnd } from "./timer";

export interface Design {
  id: string;
  name: string;
  style: Style;
  createdAt: string;
  updatedAt: string;
}

export interface Timer {
  id: string;
  designId: string;
  name: string;
  /** A copy of the design from when the timer was created, with its own language and labels. */
  style: Style;
  /** ISO 8601 with the offset of the time zone. */
  end: string;
  timeZone: string;
  expired: string;
  /** Where a click on the timer leads, or empty. */
  link: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DesignInput = Pick<Design, "name" | "style">;
export type TimerFields = Pick<Timer, "name" | "style" | "end" | "timeZone" | "expired" | "link" | "archived">;

/** The message is safe to show to the user. */
export class InputError extends Error {}

export const MAX_NAME_LENGTH = 80;

const isDesignId = (id: string) => /^[0-9a-f]{16}$/.test(id);
const designKey = (id: string) => `designs/${id}.json`;
const timerPrefix = (designId: string) => `timers/${designId}/`;
/** A timer ID starts with the ID of its design, so a single read finds the record. */
const timerKey = (id: string) => `timers/${id.replace("-", "/")}.json`;

function asRecord(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null) throw new InputError("The request is not valid.");
  return input as Record<string, unknown>;
}

function parseName(value: unknown): string {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new InputError("Enter a name.");
  if (name.length > MAX_NAME_LENGTH) throw new InputError(`Use at most ${MAX_NAME_LENGTH} characters for the name.`);
  return name;
}

function parseStyle(value: unknown): Style {
  const style = parseStoredStyle(value);
  if (!style) throw new InputError("Some appearance settings are not valid.");
  return style;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function parseDesignInput(input: unknown): DesignInput {
  const record = asRecord(input);
  return { name: parseName(record.name), style: parseStyle(record.style) };
}

export function parseTimerFields(input: unknown, nowMs = Date.now()): TimerFields {
  const record = asRecord(input);
  const textOf = (key: string) => (typeof record[key] === "string" ? (record[key] as string) : "");

  const end = textOf("end");
  if (usableEnd(end, nowMs) === null) {
    throw new InputError(`Enter a deadline within the next ${MAX_DAYS} days.`);
  }
  const timeZone = textOf("timeZone");
  if (!timeZone || !isTimeZone(timeZone)) throw new InputError("Choose a time zone.");
  const link = normalizeLink(textOf("link"));
  if (link === null) throw new InputError("Enter a link that starts with https:// or leave it empty.");
  return {
    name: parseName(record.name),
    style: parseStyle(record.style),
    end,
    timeZone,
    expired: cleanText(textOf("expired"), MAX_EXPIRED_LENGTH),
    link,
    archived: record.archived === true,
  };
}

const upgrade = <T extends { style: Style }>(record: T | null): T | null =>
  record?.style ? { ...record, style: completeStyle(record.style) } : record;

async function readAll<T extends { style: Style }>(store: StoreBackend, prefix: string): Promise<T[]> {
  const keys = await store.list(prefix);
  const records: T[] = [];
  // Read in small groups, to stay clear of rate limits.
  for (let i = 0; i < keys.length; i += 10) {
    const group = await Promise.all(keys.slice(i, i + 10).map((key) => store.read(key)));
    records.push(...(group as (T | null)[]).map(upgrade).filter((record) => record !== null));
  }
  return records;
}

const newest = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

export async function listDesigns(store: StoreBackend): Promise<Design[]> {
  return (await readAll<Design>(store, "designs/")).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getDesign(store: StoreBackend, id: string): Promise<Design | null> {
  return isDesignId(id) ? upgrade((await store.read(designKey(id))) as Design | null) : null;
}

export async function saveDesign(store: StoreBackend, input: DesignInput, existing?: Design): Promise<Design> {
  const now = new Date().toISOString();
  const design: Design = {
    id: existing?.id ?? randomBytes(8).toString("hex"),
    ...input,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await store.write(designKey(design.id), design);
  return design;
}

/** Only an unused design can be deleted, so that no timer loses its place in the app. */
export async function deleteDesign(store: StoreBackend, id: string): Promise<void> {
  if ((await store.list(timerPrefix(id))).length > 0) {
    throw new InputError("This design still has timers. Delete them first.");
  }
  await store.remove(designKey(id));
}

export async function listTimers(store: StoreBackend, designId: string): Promise<Timer[]> {
  return isDesignId(designId) ? (await readAll<Timer>(store, timerPrefix(designId))).sort(newest) : [];
}

export async function getTimer(
  store: StoreBackend, id: string, options?: Parameters<StoreBackend["read"]>[1],
): Promise<Timer | null> {
  return isTimerId(id) ? upgrade((await store.read(timerKey(id), options)) as Timer | null) : null;
}

export async function createTimer(store: StoreBackend, designId: string, fields: TimerFields): Promise<Timer> {
  if (!(await getDesign(store, designId))) throw new InputError("This design no longer exists.");
  const now = new Date().toISOString();
  const id = `${designId}-${randomBytes(16).toString("hex")}`;
  const timer: Timer = { id, designId, ...fields, createdAt: now, updatedAt: now };
  await store.write(timerKey(id), timer);
  return timer;
}

export async function updateTimer(store: StoreBackend, existing: Timer, fields: TimerFields): Promise<Timer> {
  const timer: Timer = { ...existing, ...fields, updatedAt: new Date().toISOString() };
  await store.write(timerKey(timer.id), timer);
  return timer;
}

export async function deleteTimer(store: StoreBackend, id: string): Promise<void> {
  if (isTimerId(id)) await store.remove(timerKey(id));
}
