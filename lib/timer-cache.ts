import { getTimer } from "./records";
import { getStore } from "./store";
import type { StoreBackend } from "./store/backend";
import { parseStoredStyle } from "./style";
import { usableEnd, type TimerInput } from "./timer";

const FOUND_MS = 30_000;
const MISSING_MS = 10_000;
const READ_TIMEOUT_MS = 1500;
const MAX_ENTRIES = 500;

type Stored = Pick<TimerInput, "style" | "expired"> & { end: string };
interface Entry { value: Promise<Stored | null>; expiresAt: number }

// Shared across bundles, so that saving a timer can clear the copy the image endpoint holds.
const shared = globalThis as typeof globalThis & { __timerCache?: Map<string, Entry> };
const cache = (shared.__timerCache ??= new Map<string, Entry>());

export function forgetTimer(id: string): void {
  cache.delete(id);
}

async function readStored(id: string, openStore: () => Promise<StoreBackend | null>): Promise<Stored | null> {
  const store = await openStore();
  if (!store) return null;
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const timeout = new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(new Error("The store did not answer in time")), { once: true }),
  );
  const timer = await Promise.race([getTimer(store, id, { allowStale: true, signal }), timeout]);
  const style = timer && parseStoredStyle(timer.style);
  return style ? { style, end: timer.end, expired: timer.expired } : null;
}

/**
 * Returns the saved configuration, or null if the timer was deleted or the store is not
 * available. The caller then renders from the URL. Never throws.
 */
export async function loadStoredTimer(
  id: string, nowMs: number, openStore: () => Promise<StoreBackend | null> = getStore,
): Promise<TimerInput | null> {
  let entry = cache.get(id);
  if (!entry || entry.expiresAt <= Date.now()) {
    const created: Entry = { value: Promise.resolve(null), expiresAt: Date.now() + FOUND_MS };
    const shorten = () => (created.expiresAt = Date.now() + MISSING_MS);
    created.value = readStored(id, openStore).then(
      (stored) => {
        if (!stored) shorten();
        return stored;
      },
      (error: Error) => {
        console.warn("Saved timer not available, using the URL instead:", error.message);
        shorten();
        return null;
      },
    );
    cache.delete(id);
    cache.set(id, created);
    if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    entry = created;
  }
  const stored = await entry.value;
  if (!stored) return null;
  return { style: stored.style, expired: stored.expired, endMs: usableEnd(stored.end, nowMs) };
}
