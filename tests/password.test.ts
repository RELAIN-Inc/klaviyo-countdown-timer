import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The routes run for real. Only the parts that need a running server are replaced.
const state = vi.hoisted(() => ({ jar: new Map<string, string>(), store: null as unknown }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => void state.jar.set(name, value),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/store", async (original) => ({ ...(await original<object>()), getStore: async () => state.store }));

import { POST as createDesign } from "@/app/api/designs/route";
import { POST as login } from "@/app/api/login/route";
import { PUT as changePassword } from "@/app/api/password/route";
import { SESSION_COOKIE } from "@/lib/auth";
import { readOwnPassword } from "@/lib/password";
import { isLoggedIn } from "@/lib/server";
import { runSetupChecks } from "@/lib/setup";
import type { StoreBackend } from "@/lib/store/backend";
import { fileBackend } from "@/lib/store/file";

const ADMIN = "only-for-automated-tests";
const OWN = "my-own-test-password";
const OTHER = "another-test-password";
let dir: string;
let client = 0;

beforeEach(() => {
  vi.stubEnv("ADMIN_PASSWORD", ADMIN);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  dir = mkdtempSync(path.join(tmpdir(), "timer-password-"));
  state.store = fileBackend(dir);
  state.jar.clear();
  client++;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true });
});

const request = (method: string, body: unknown, origin = "https://timer.example.com") =>
  new Request("https://timer.example.com/api", {
    method, body: JSON.stringify(body),
    headers: { origin, host: "timer.example.com", "x-forwarded-for": `client-${client}` },
  });
const logIn = async (password: string) => (await login(request("POST", { password }))).status;
const change = async (current: string, next: string, repeated = next) => {
  const response = await changePassword(request("PUT", { current, next, repeated }));
  return { status: response.status, error: ((await response.json()) as { error?: string }).error };
};
const session = () => state.jar.get(SESSION_COOKIE)!;
const useSession = (value: string) => state.jar.set(SESSION_COOKIE, value);
const storeDown = () => {
  state.store = { read: () => Promise.reject(new Error("down")) } as unknown as StoreBackend;
};

describe("own password", () => {
  it("works after the change, and ADMIN_PASSWORD keeps working", async () => {
    expect(await logIn(OWN)).toBe(401);
    expect(await logIn(ADMIN)).toBe(200);
    expect(await change(ADMIN, OWN)).toEqual({ status: 200, error: undefined });
    expect(await logIn(OWN)).toBe(200);
    expect(await isLoggedIn()).toBe(true);
    expect(await logIn(ADMIN)).toBe(200);
    expect(await isLoggedIn()).toBe(true);
    expect(await logIn(`${OWN}x`)).toBe(401);

    expect((await change(OWN, OTHER)).status).toBe(200);
    expect(await logIn(OWN)).toBe(401);
    expect(await logIn(OTHER)).toBe(200);
  });

  it("logs out every other session and keeps the current one", async () => {
    await logIn(ADMIN);
    const other = session();
    await change(ADMIN, OWN);
    const current = session();
    expect(await isLoggedIn()).toBe(true);
    useSession(other);
    expect(await isLoggedIn()).toBe(false);
    expect((await createDesign(request("POST", {}))).status).toBe(401);

    useSession(current);
    await change(OWN, OTHER);
    expect(await isLoggedIn()).toBe(true);
    useSession(current);
    expect(await isLoggedIn()).toBe(false);
  });

  it("stores a salted hash and never the password", async () => {
    await logIn(ADMIN);
    await change(ADMIN, OWN);
    const first = await readOwnPassword(state.store as StoreBackend);
    const file = readFileSync(path.join(dir, "settings/password.json"), "utf8");
    expect(file).not.toContain(OWN);
    expect(file).not.toContain(ADMIN);
    expect(first).toMatchObject({ algorithm: "scrypt", N: 32768, r: 8 });
    await change(OWN, OWN);
    expect((await readOwnPassword(state.store as StoreBackend))!.hash).not.toBe(first!.hash);
  });

  it("refuses wrong, short, different and foreign input without saving", async () => {
    expect((await change(ADMIN, OWN)).status).toBe(401); // Not logged in.
    await logIn(ADMIN);
    expect((await change("wrong-password", OWN)).error).toContain("current password");
    expect((await change(ADMIN, "eleven-char")).error).toContain("at least 12");
    expect((await change(ADMIN, OWN, OTHER)).error).toContain("do not match");
    expect((await changePassword(request("PUT", { current: ADMIN, next: OWN, repeated: OWN }, "https://evil.example"))).status).toBe(403);
    expect(await readOwnPassword(state.store as StoreBackend)).toBeNull();
  });

  it("limits guesses of the current password", async () => {
    await logIn(ADMIN);
    for (let i = 0; i < 10; i++) await change("wrong-password", OWN);
    expect((await change(ADMIN, OWN)).error).toContain("Too many attempts");
  });

  it("stays closed while the store fails, except for an emergency login", async () => {
    await logIn(ADMIN);
    await change(ADMIN, OWN);
    const normal = session();
    storeDown();
    expect(await isLoggedIn()).toBe(false);
    expect((await createDesign(request("POST", {}))).status).toBe(502);
    expect(await logIn(OWN)).toBe(502);
    expect(await logIn(ADMIN)).toBe(200);
    expect(await isLoggedIn()).toBe(true);

    state.store = fileBackend(dir);
    expect(await isLoggedIn()).toBe(false);
    useSession(normal);
    expect(await isLoggedIn()).toBe(true);
  });

  it("does not treat a damaged record as no password", async () => {
    await logIn(ADMIN);
    await (state.store as StoreBackend).write("settings/password.json", { algorithm: "none" });
    expect(await isLoggedIn()).toBe(false);
  });

  it("is reported on the setup page without any value", async () => {
    const store = async () => state.store as StoreBackend;
    const own = async () => (await runSetupChecks("localhost", store)).filter(({ code }) => code.startsWith("PASSWORD_OWN"));
    expect((await own())[0]!.code).toBe("PASSWORD_OWN_NOT_SET");
    await logIn(ADMIN);
    await change(ADMIN, OWN);
    const checks = await own();
    expect(checks[0]!.code).toBe("PASSWORD_OWN_OK");
    const record = (await readOwnPassword(state.store as StoreBackend))!;
    for (const value of [OWN, ADMIN, record.hash, record.salt, record.epoch]) expect(JSON.stringify(checks)).not.toContain(value);
  });
});
