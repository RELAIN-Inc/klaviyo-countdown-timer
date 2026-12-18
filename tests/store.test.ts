import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTimer, deleteDesign, deleteTimer, getDesign, getTimer, listDesigns, listTimers, parseDesignInput,
  parseTimerFields, saveDesign, updateTimer,
} from "@/lib/records";
import { storeKind } from "@/lib/store";
import type { StoreBackend } from "@/lib/store/backend";
import { blobBackend } from "@/lib/store/blob";
import { fileBackend } from "@/lib/store/file";
import { isTimerId } from "@/lib/timer";
import { forgetTimer, FOUND_MS, loadStoredTimer, TimerUnavailableError } from "@/lib/timer-cache";
import { demoStyle, inDays } from "./demo";

vi.spyOn(console, "warn").mockImplementation(() => undefined);

const blobs = new Map<string, string>();
const calls: { name: string; options: Record<string, unknown> }[] = [];
vi.mock("@vercel/blob", () => ({
  put: async (key: string, body: string, options: Record<string, unknown>) => {
    calls.push({ name: "put", options });
    blobs.set(key, body);
  },
  get: async (key: string, options: Record<string, unknown>) => {
    calls.push({ name: "get", options });
    const body = blobs.get(key);
    return body === undefined ? null : { statusCode: 200, stream: new Response(body).body };
  },
  del: async (key: string) => void blobs.delete(key),
  // Two entries per page, to cover paging.
  list: async ({ prefix, cursor = "0" }: { prefix: string; cursor?: string }) => {
    const keys = [...blobs.keys()].filter((key) => key.startsWith(prefix));
    const next = Number(cursor) + 2;
    return { blobs: keys.slice(Number(cursor), next).map((pathname) => ({ pathname })), hasMore: next < keys.length, cursor: String(next) };
  },
}));

const root = mkdtempSync(path.join(tmpdir(), "timer-store-"));
afterAll(() => rmSync(root, { recursive: true }));

const fields = (patch: object = {}) =>
  parseTimerFields({
    name: "Order deadline", end: inDays(3), timeZone: "Europe/Berlin", expired: "Closed", link: "", style: demoStyle(), ...patch,
  });

describe.each<[string, () => StoreBackend]>([
  ["files", () => fileBackend(mkdtempSync(path.join(root, "run-")))],
  ["blob", () => (blobs.clear(), blobBackend())],
])("records in %s", (_, open) => {
  let store: StoreBackend;
  beforeEach(() => void (store = open()));
  const addDesign = () => saveDesign(store, { name: "Demo Brand", style: demoStyle() });

  it("creates, edits, lists and deletes designs", async () => {
    expect(await listDesigns(store)).toEqual([]);
    const design = await addDesign();
    const edited = await saveDesign(store, { name: "Demo Brand 2", style: demoStyle({ bg: "000000" }) }, design);
    expect(edited).toMatchObject({ id: design.id, createdAt: design.createdAt, name: "Demo Brand 2" });
    expect(await listDesigns(store)).toEqual([edited]);
    await deleteDesign(store, design.id);
    expect(await getDesign(store, design.id)).toBeNull();
  });

  it("keeps the look of a timer when its design changes", async () => {
    const design = await addDesign();
    const timer = await createTimer(store, design.id, fields({ style: design.style }));
    await saveDesign(store, { name: design.name, style: demoStyle({ digitColor: "ff0000" }) }, design);
    expect((await getTimer(store, timer.id))!.style).toEqual(design.style);
  });

  it("changes one timer without touching any other timer", async () => {
    const design = await addDesign();
    const one = await createTimer(store, design.id, fields({ name: "One", style: demoStyle({ bg: "112233" }) }));
    const two = await createTimer(store, design.id, fields({ name: "Two", style: demoStyle({ bg: "445566", layout: "cards" }) }));
    const load = (id: string) => loadStoredTimer(id, Date.now(), async () => store);
    const before = { record: await getTimer(store, two.id), image: await load(two.id) };

    const end = inDays(8);
    const changed = await updateTimer(store, one, fields({ name: "One", end, style: demoStyle({ bg: "ff0000", width: 320 }) }));
    forgetTimer(one.id);
    forgetTimer(two.id);
    expect(changed.id).toBe(one.id);
    expect(await load(one.id)).toMatchObject({ endMs: Date.parse(end), style: { bg: "ff0000", width: 320 } });
    expect(await getTimer(store, two.id)).toEqual(before.record);
    expect(await load(two.id)).toEqual(before.image);
  });

  it("does not change any existing timer when their design changes", async () => {
    const design = await addDesign();
    const timers = [
      await createTimer(store, design.id, fields({ name: "One", style: design.style })),
      await createTimer(store, design.id, fields({ name: "Two", style: demoStyle({ bg: "445566" }) })),
    ];
    await saveDesign(store, { name: "Demo Brand 2", style: demoStyle({ bg: "000000", width: 300, lang: "de" }) }, design);
    for (const timer of timers) {
      forgetTimer(timer.id);
      expect(await getTimer(store, timer.id)).toEqual(timer);
      expect((await loadStoredTimer(timer.id, Date.now(), async () => store))!.style).toEqual(timer.style);
    }
  });

  it("duplicates a timer into an independent one with its own ID", async () => {
    const design = await addDesign();
    const original = await createTimer(store, design.id, fields());
    // The same request that the Duplicate button sends.
    const copy = await createTimer(store, design.id, parseTimerFields({ ...original, name: "Copy of it" }));
    expect(copy.id).not.toBe(original.id);
    await updateTimer(store, copy, fields({ style: demoStyle({ bg: "ff0000" }) }));
    expect(await getTimer(store, original.id)).toEqual(original);
  });

  it("shows timers and designs from earlier versions as before", async () => {
    const design = await addDesign();
    const timer = await createTimer(store, design.id, fields({ style: demoStyle({ bg: "dbfbe4" }) }));
    const withoutNewSettings = (record: { style: object }) => {
      const style: Record<string, unknown> = { ...record.style };
      for (const key of ["outerSpacing", "transparent", "edges", "emailBg"]) delete style[key];
      return { ...record, style };
    };
    await store.write(`timers/${timer.id.replace("-", "/")}.json`, withoutNewSettings(timer));
    await store.write(`designs/${design.id}.json`, withoutNewSettings(design));
    forgetTimer(timer.id);

    const unchanged = { bg: "dbfbe4", outerSpacing: 0, transparent: false };
    expect((await getTimer(store, timer.id))!.style).toMatchObject(unchanged);
    expect((await listTimers(store, design.id))[0]!.style).toMatchObject(unchanged);
    expect((await loadStoredTimer(timer.id, Date.now(), async () => store))!.style).toMatchObject(unchanged);
    expect((await getDesign(store, design.id))!.style).toMatchObject({ outerSpacing: 0, transparent: false });
  });

  it("creates random IDs and lists timers per design", async () => {
    const [one, two] = [await addDesign(), await addDesign()];
    const timers = [];
    for (let i = 0; i < 5; i++) timers.push(await createTimer(store, one.id, fields({ name: `Timer ${i}` })));
    await createTimer(store, two.id, fields());
    expect(timers.every(({ id }) => isTimerId(id))).toBe(true);
    expect(new Set(timers.map(({ id }) => id.slice(17))).size).toBe(5);
    expect((await listTimers(store, one.id)).map(({ name }) => name).sort()).toEqual(timers.map(({ name }) => name));
    await expect(deleteDesign(store, one.id)).rejects.toThrow("still has timers");
  });

  it("serves a saved change instead of the old configuration", async () => {
    const design = await addDesign();
    const timer = await createTimer(store, design.id, fields());
    const load = () => loadStoredTimer(timer.id, Date.now(), async () => store);
    expect((await load())!.endMs).toBe(Date.parse(timer.end));

    const end = inDays(9);
    await updateTimer(store, timer, fields({ end, archived: true }));
    forgetTimer(timer.id);
    expect((await load())!.endMs).toBe(Date.parse(end)); // Archived timers keep rendering.

    await deleteTimer(store, timer.id);
    forgetTimer(timer.id);
    expect(await load()).toBeNull();
  });

  it("does not create a timer without a design", async () => {
    await expect(createTimer(store, "0".repeat(16), fields())).rejects.toThrow("no longer exists");
    await expect(createTimer(store, "../x", fields())).rejects.toThrow("no longer exists");
  });
});

it("always uses private access and reads fresh data in the app", async () => {
  calls.length = 0;
  const store = blobBackend();
  await store.write("a.json", {});
  await store.read("a.json");
  await store.read("a.json", { allowStale: true });
  expect(calls.every(({ options }) => options.access === "private")).toBe(true);
  expect(calls.map(({ options }) => options.useCache)).toEqual([undefined, false, true]);
});

it("does not leave the data folder or temporary files behind", async () => {
  const dir = mkdtempSync(path.join(root, "safe-"));
  const store = fileBackend(dir);
  await expect(store.read("../secret.json")).rejects.toThrow("Invalid key");
  await store.write("a/b.json", 1);
  expect(readdirSync(path.join(dir, "a"))).toEqual(["b.json"]);
});

describe("loading a saved timer for an image", () => {
  const id = (digit: string) => `${digit.repeat(16)}-${digit.repeat(32)}`;
  const failing = (read: StoreBackend["read"]) => async () => ({ read }) as StoreBackend;

  it("shows a change from another server within seconds and never asks for a cached copy", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let record = { style: demoStyle(), end: inDays(1), expired: "" };
      const read = vi.fn(async (_key: string, _options?: object) => record);
      const load = () => loadStoredTimer(id("6"), Date.now(), failing(read));
      await load();
      record = { style: demoStyle({ bg: "ff0000" }), end: inDays(5), expired: "" };
      // The CDN holds each image for one more second.
      vi.setSystemTime(Date.now() + FOUND_MS);
      expect(await load()).toMatchObject({ endMs: Date.parse(record.end), style: { bg: "ff0000" } });
      expect(FOUND_MS).toBeLessThanOrEqual(5000);
      expect(read.mock.calls.some(([, options]) => (options as { allowStale?: boolean }).allowStale)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps showing the last version while the store fails, then an older copy from the CDN", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const record = { style: demoStyle(), end: inDays(1), expired: "" };
      await loadStoredTimer(id("7"), Date.now(), failing(async () => record));
      vi.setSystemTime(Date.now() + 60_000);
      expect(await loadStoredTimer(id("7"), Date.now(), failing(() => Promise.reject(new Error("down"))))).not.toBeNull();
      const onlyStale = failing(async (_key, options) => {
        if (options?.allowStale) return record;
        throw new Error("down");
      });
      expect(await loadStoredTimer(id("8"), Date.now(), onlyStale)).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells a timer that does not exist from one that cannot be read", async () => {
    const load = (digit: string, read: StoreBackend["read"]) => loadStoredTimer(id(digit), Date.now(), failing(read));
    expect(await loadStoredTimer(id("1"), Date.now(), async () => null)).toBeNull();
    expect(await load("9", async () => null)).toBeNull();
    await expect(load("2", () => Promise.reject(new Error("down")))).rejects.toThrow(TimerUnavailableError);
    await expect(load("3", async () => ({ style: {} }))).rejects.toThrow(TimerUnavailableError);
    // A cached copy can be older than the timer, so it does not prove that there is none.
    await expect(load("a", async (_key, options) => {
      if (options?.allowStale) return null;
      throw new Error("down");
    })).rejects.toThrow(TimerUnavailableError);
  });

  it("gives up on a store that does not answer", async () => {
    const start = Date.now();
    await expect(loadStoredTimer(id("4"), start, failing(() => new Promise(() => undefined)))).rejects.toThrow(TimerUnavailableError);
    expect(Date.now() - start).toBeLessThan(3500);
  });

  it("reads a record once while it is cached", async () => {
    const read = vi.fn(async () => ({ style: demoStyle(), end: inDays(1), expired: "" }));
    await Promise.all([1, 2, 3].map(() => loadStoredTimer(id("5"), Date.now(), failing(read))));
    await loadStoredTimer(id("5"), Date.now(), failing(read));
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("input checks", () => {
  it("rejects invalid timers with a clear message", () => {
    for (const [patch, message] of [
      [{ name: " " }, "name"], [{ name: "x".repeat(81) }, "80"], [{ end: "soon" }, "deadline"], [{ timeZone: "Mars/Base" }, "time zone"],
      [{ link: "javascript:alert(1)" }, "link"], [{ style: { ...demoStyle(), width: 9 } }, "appearance"],
    ] as const) {
      expect(() => fields(patch), message).toThrow(message);
    }
    expect(() => parseDesignInput(null)).toThrow();
  });
});

it("picks the storage from the environment", () => {
  expect(storeKind({})).toBe("file");
  expect(storeKind({ VERCEL: "1" })).toBe("none");
  expect(storeKind({ VERCEL: "1", BLOB_READ_WRITE_TOKEN: "x" })).toBe("blob");
  expect(storeKind({ VERCEL: "1", BLOB_STORE_ID: "x" })).toBe("blob");
});
