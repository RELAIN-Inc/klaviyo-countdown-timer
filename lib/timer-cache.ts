import { getTimer } from "./records";
import { getStore } from "./store";
import type { ReadOptions, StoreBackend } from "./store/backend";
import { parseStoredStyle } from "./style";
import { usableEnd, type TimerInput } from "./timer";

/**
 * A saved change has to show within seconds. Each function instance has its own memory and
 * cannot be told about a change, so this stays short. The CDN adds one more second.
 */
export const FOUND_MS = 2000;
const MISSING_MS = 10_000;
const FAILED_MS = 2000;
const READ_TIMEOUT_MS = 1500;
const MAX_ENTRIES = 500;

/** The store did not answer or the record is damaged, so nobody knows whether the timer exists. */
export class TimerUnavailableError extends Error {}

type Stored = Pick<TimerInput, "style" | "expired"> & { end: string };
type OpenStore = () => Promise<StoreBackend | null>;
interface Entry { value: Promise<Stored | null>; expiresAt: number }

// Shared across bundles, so that saving a timer can clear the copy the image endpoint holds.
const shared = globalThis as typeof globalThis & {
  __timerCache?: Map<string, Entry>; __timerBackup?: Map<string, Stored>;
};
const cache = (shared.__timerCache ??= new Map<string, Entry>());
/** The last version that was read, used only while the store does not answer. */
const backup = (shared.__timerBackup ??= new Map<string, Stored>());

function remember<T>(map: Map<string, T>, id: string, value: T): void {
  map.delete(id);
  map.set(id, value);
  if (map.size > MAX_ENTRIES) map.delete(map.keys().next().value!);
}

export function forgetTimer(id: string): void {
  cache.delete(id);
  backup.delete(id);
}

async function read(store: StoreBackend, id: string, options: ReadOptions): Promise<Stored | null> {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const timeout = new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(new Error("The store did not answer in time")), { once: true }),
  );
  const timer = await Promise.race([getTimer(store, id, { ...options, signal }), timeout]);
  if (!timer) return null;
  const style = parseStoredStyle(timer.style);
  if (!style) throw new Error("The saved timer is damaged");
  return { style, end: timer.end, expired: timer.expired };
}

async function readWithFallback(id: string, openStore: OpenStore, entry: Entry): Promise<Stored | null> {
  let store: StoreBackend | null = null;
  try {
    store = await openStore();
    const stored = store && (await read(store, id, {}));
    entry.expiresAt = Date.now() + (stored ? FOUND_MS : MISSING_MS);
    if (stored) remember(backup, id, stored);
    else backup.delete(id);
    return stored;
  } catch (error) {
    console.warn("Saved timer not available, using an older copy:", (error as Error).message);
    // An older version is better than no countdown at all.
    const older = backup.get(id) ?? (store && (await read(store, id, { allowStale: true }).catch(() => null)));
    entry.expiresAt = Date.now() + FAILED_MS;
    if (!older) throw new TimerUnavailableError("No version of this timer can be read");
    return older;
  }
}

/**
 * Returns the saved configuration, or null if the store confirms that there is no such timer.
 * Throws TimerUnavailableError if that is unknown and no earlier version can be read.
 */
export async function loadStoredTimer(
  id: string, nowMs: number, openStore: OpenStore = getStore,
): Promise<TimerInput | null> {
  let entry = cache.get(id);
  if (!entry || entry.expiresAt <= Date.now()) {
    // Requests that arrive during the read share it. The real expiry is set once it is done.
    entry = { value: Promise.resolve(null), expiresAt: Infinity };
    entry.value = readWithFallback(id, openStore, entry);
    remember(cache, id, entry);
  }
  const stored = await entry.value;
  if (!stored) return null;
  return { style: stored.style, expired: stored.expired, endMs: usableEnd(stored.end, nowMs) };
}
