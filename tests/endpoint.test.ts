import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The route, the session check and the records run for real. Only the running server is replaced.
const state = vi.hoisted(() => ({ jar: new Map<string, string>(), store: null as unknown }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { value: state.jar.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/store", async (original) => ({ ...(await original<object>()), getStore: async () => state.store }));
const renderer = vi.hoisted(() => ({ spy: vi.fn() }));
vi.mock("@/lib/render", async (original) => {
  const actual = await original<typeof import("@/lib/render")>();
  renderer.spy.mockImplementation(actual.renderTimerGif);
  return { ...actual, renderTimerGif: renderer.spy };
});

import { GET } from "@/app/api/timer.gif/route";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { createTimer, deleteTimer, parseTimerFields, saveDesign, type Timer } from "@/lib/records";
import type { StoreBackend } from "@/lib/store/backend";
import { fileBackend } from "@/lib/store/file";
import type { TimerInput } from "@/lib/timer";
import { forgetTimer } from "@/lib/timer-cache";
import { demoStyle, inDays } from "./demo";

const UNKNOWN = `${"e".repeat(16)}-${"f".repeat(32)}`;
const SETTINGS = `end=${encodeURIComponent(inDays(2))}&width=320&bg=ff0000&expired=Over`;
let dir: string;
let timer: Timer;

beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("ADMIN_PASSWORD", "only-for-automated-tests");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  dir = mkdtempSync(path.join(tmpdir(), "timer-endpoint-"));
  const store = fileBackend(dir);
  state.store = store;
  state.jar.clear();
  const design = await saveDesign(store, { name: "Demo Brand", style: demoStyle() });
  timer = await createTimer(store, design.id, parseTimerFields({
    name: "Demo timer", end: inDays(3), timeZone: "UTC", expired: "Closed", link: "", style: demoStyle({ width: 480 }),
  }));
  forgetTimer(UNKNOWN);
  renderer.spy.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true });
});

const load = (query: string) => GET(new Request(`https://timer.example.com/api/timer.gif?${query}`));
const logIn = () => state.jar.set(SESSION_COOKIE, createSession());
const storeDown = () => {
  state.store = { read: () => Promise.reject(new Error("down")) } as unknown as StoreBackend;
};
const rendered = () => renderer.spy.mock.calls.map(([input]) => input as TimerInput);

async function expectGif(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/gif");
  const body = Buffer.from(await response.arrayBuffer());
  expect(body.subarray(0, 3).toString()).toBe("GIF");
  expect(body.length).toBeGreaterThan(1000);
}
async function expectNothing(response: Response) {
  expect(response.status).toBe(404);
  expect((await response.arrayBuffer()).byteLength).toBe(0);
  expect(renderer.spy).not.toHaveBeenCalled();
}
/** The CDN ignores cookies, so it must never hold an answer that depends on the login. */
function expectNotShared(response: Response) {
  expect(response.headers.get("vercel-cdn-cache-control")).toBeNull();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

describe("without a login", () => {
  it("renders a saved timer", async () => {
    const response = await load(`t=${timer.id}`);
    await expectGif(response);
    expect(rendered()).toMatchObject([{ endMs: Date.parse(timer.end), expired: "Closed", style: { width: 480 } }]);
    expect(response.headers.get("x-timer-source")).toBe("saved");
    expect(response.headers.get("vercel-cdn-cache-control")).toBe("public, s-maxage=1");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-store, must-revalidate, max-age=0");
  });

  it("renders the saved timer for an address from an earlier version that also contains settings", async () => {
    await expectGif(await load(`${SETTINGS}&t=${timer.id}`));
    expect(rendered()).toMatchObject([{ endMs: Date.parse(timer.end), expired: "Closed", style: { width: 480 } }]);
  });

  it.each([
    ["a deadline and a design", SETTINGS], ["only a deadline", `end=${encodeURIComponent(inDays(2))}`],
    ["only a design", "bg=ff0000&width=320"], ["no parameters", ""],
    ["an ID that is not valid", `t=nope&${SETTINGS}`], ["an empty ID", `t=&${SETTINGS}`],
  ])("does not render %s", async (_, query) => {
    const response = await load(query);
    await expectNothing(response);
    expectNotShared(response);
  });

  it.each([
    ["an expired session", () => createSession("", Date.now() - 30 * 86_400_000)],
    ["a forged session", () => `${Math.floor(Date.now() / 1000) + 1000}.forged`],
    ["a session from before a password change", () => createSession("earlier")],
  ])("does not accept %s", async (_, token) => {
    state.jar.set(SESSION_COOKIE, token());
    await expectNothing(await load(SETTINGS));
  });

  it("does not render settings while no password is set", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    logIn();
    await expectNothing(await load(SETTINGS));
  });
});

describe("with a login", () => {
  it("renders settings from the address and keeps the image out of the CDN", async () => {
    logIn();
    const response = await load(`${SETTINGS}&preview=1`);
    await expectGif(response);
    expect(rendered()).toMatchObject([{ expired: "Over", style: { width: 320, bg: "ff0000" } }]);
    expectNotShared(response);
  });

  it("still names settings that are not valid", async () => {
    logIn();
    const response = await load(`end=soon&width=1`);
    await expectGif(response);
    expect(response.headers.get("x-timer-adjusted")!.split(",")).toEqual(expect.arrayContaining(["end", "width"]));
  });
});

describe("an ID that does not exist", () => {
  it.each([["alone", ""], ["with settings", `&${SETTINGS}`]])("is not rendered, %s", async (_, rest) => {
    await expectNothing(await load(`t=${UNKNOWN}${rest}`));
    logIn();
    await expectNothing(await load(`t=${UNKNOWN}${rest}`));
  });

  it("is not rendered after the timer was deleted", async () => {
    await expectGif(await load(`t=${timer.id}`));
    await deleteTimer(state.store as StoreBackend, timer.id);
    forgetTimer(timer.id);
    renderer.spy.mockClear();
    await expectNothing(await load(`t=${timer.id}`));
  });
});

describe("while the store does not answer", () => {
  it("renders the last known version", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await load(`t=${timer.id}`);
    storeDown();
    vi.setSystemTime(Date.now() + 60_000);
    renderer.spy.mockClear();
    const response = await load(`t=${timer.id}`);
    await expectGif(response);
    expect(response.headers.get("x-timer-source")).toBe("saved");
    expect(rendered()).toMatchObject([{ endMs: Date.parse(timer.end), style: { width: 480 } }]);
  });

  it.each([["alone", ""], ["with settings, which it ignores", `&${SETTINGS}`]])("renders -- for an unknown ID %s", async (_, rest) => {
    storeDown();
    const response = await load(`t=${UNKNOWN}${rest}`);
    await expectGif(response);
    expect(response.headers.get("x-timer-source")).toBe("unavailable");
    expect(rendered()).toMatchObject([{ endMs: null, expired: "", style: { width: 600, bg: "ffffff" } }]);
  });

  it("does not render settings without an ID", async () => {
    storeDown();
    await expectNothing(await load(SETTINGS));
  });
});

describe("local development", () => {
  it("renders settings without a login", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");
    await expectGif(await load(SETTINGS));
  });

  it.each([["a build on Vercel", "production", "1"], ["a build elsewhere", "production", ""], ["a development server on Vercel", "development", "1"]])(
    "does not include %s, even without storage", async (_, mode, vercel) => {
      vi.stubEnv("NODE_ENV", mode);
      vi.stubEnv("VERCEL", vercel);
      state.store = null;
      await expectNothing(await load(SETTINGS));
      await expectNothing(await load(`t=${UNKNOWN}`));
      logIn();
      await expectGif(await load(SETTINGS));
    },
  );
});
