import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSession, isAdminPassword, isLoginBlocked, isSessionValid, recordLogin, SESSION_SECONDS } from "@/lib/auth";
import { runSetupChecks } from "@/lib/setup";
import type { StoreBackend } from "@/lib/store/backend";
import { domainState, siteOrigin } from "@/lib/site";

afterEach(() => vi.unstubAllEnvs());
const TEST_PASSWORD = "only-for-automated-tests";

describe("login", () => {
  it("accepts only a valid, current session", () => {
    vi.stubEnv("ADMIN_PASSWORD", TEST_PASSWORD);
    const session = createSession();
    expect(isSessionValid(session)).toBe(true);
    expect(isSessionValid(session, "", Date.now() + (SESSION_SECONDS + 1) * 1000)).toBe(false);
    const [expires, signature] = session.split(".");
    for (const forged of [undefined, "", "x", `${Number(expires) + 9}.${signature}`, `${expires}.`, `${expires}.x`, `${session}.x`]) {
      expect(isSessionValid(forged), forged).toBe(false);
    }
  });

  it("ends every session when the password changes", () => {
    vi.stubEnv("ADMIN_PASSWORD", TEST_PASSWORD);
    const session = createSession();
    vi.stubEnv("ADMIN_PASSWORD", `${TEST_PASSWORD}-2`);
    expect(isSessionValid(session)).toBe(false);
  });

  it("stays closed without a password", () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    expect(isAdminPassword("")).toBe(false);
    expect(isSessionValid(createSession())).toBe(false);
  });

  it("checks the password and blocks after ten failures", () => {
    vi.stubEnv("ADMIN_PASSWORD", TEST_PASSWORD);
    expect(isAdminPassword(TEST_PASSWORD)).toBe(true);
    expect(isAdminPassword(`${TEST_PASSWORD} `)).toBe(false);
    for (let i = 0; i < 10; i++) {
      expect(isLoginBlocked("client")).toBe(false);
      recordLogin("client", false);
    }
    expect(isLoginBlocked("client")).toBe(true);
    expect(isLoginBlocked("other")).toBe(false);
    expect(isLoginBlocked("client", Date.now() + 11 * 60_000)).toBe(false);
  });
});

describe("setup checks", () => {
  const emptyStore = { read: async () => null, list: async () => [] as string[] } as unknown as StoreBackend;
  const codes = async (host: string, store: StoreBackend | null = emptyStore) =>
    (await runSetupChecks(host, async () => store)).map(({ code }) => code);

  it("reports a fresh deployment without settings", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await codes("demo-git-main.vercel.app", null)).toEqual(["PASSWORD_MISSING", "STORAGE_MISSING", "DOMAIN_PREVIEW"]);
  });

  it("reports a short password and a local address", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "short");
    expect(await codes("localhost:3000")).toEqual(["PASSWORD_TOO_SHORT", "PASSWORD_OWN_NOT_SET", "STORAGE_OK", "DOMAIN_LOCAL"]);
  });

  it("never contains values of environment variables", async () => {
    const values = { ADMIN_PASSWORD: TEST_PASSWORD, VERCEL: "yes-vercel", VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: "secret-name.example.com" };
    for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
    const output = JSON.stringify(await runSetupChecks("x.vercel.app"));
    for (const value of [TEST_PASSWORD, "yes-vercel", "secret-name"]) expect(output).not.toContain(value);
  });
});

it("recognizes production and preview addresses", () => {
  const vercel = { VERCEL: "1", VERCEL_ENV: "production" };
  expect(domainState("localhost:3000", {})).toBe("local");
  expect(domainState("timer.example.com", vercel)).toBe("production");
  expect(domainState("klaviyo-countdown-timer.vercel.app", vercel)).toBe("production");
  expect(domainState("klaviyo-countdown-timer-a1b2c3d4e-team.vercel.app", vercel)).toBe("preview");
  expect(domainState("timer-git-main-team.vercel.app", vercel)).toBe("preview");
  expect(domainState("other.vercel.app", { ...vercel, VERCEL_PROJECT_PRODUCTION_URL: "timer.vercel.app" })).toBe("preview");
  expect(domainState("timer.example.com", { VERCEL: "1", VERCEL_ENV: "preview" })).toBe("preview");
});

it("always offers an https address for emails", () => {
  expect(siteOrigin("localhost:3000", {})).toEqual({ origin: "https://your-domain.example", isPlaceholder: true });
  expect(siteOrigin("timer.example.com", {}).origin).toBe("https://timer.example.com");
  expect(siteOrigin("x-git-y.vercel.app", { VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: "timer.example.com" }).origin).toBe("https://timer.example.com");
});

describe("documentation", () => {
  const docs = ["README.md", "SETUP.md"].map((file) => ({ file, text: readFileSync(file, "utf8") }));

  it.each(docs)("$file has a deploy button that asks for the password and creates a private store", ({ text }) => {
    const button = /\[!\[Deploy with Vercel\]\(https:\/\/vercel\.com\/button\)\]\((.+?)\)/.exec(text);
    expect(text).not.toContain("available once the repository is public");
    const url = new URL(button![1]!);
    expect(url.origin + url.pathname).toBe("https://vercel.com/new/clone");
    expect(url.searchParams.get("repository-url")).toBe("https://github.com/RELAIN-Inc/klaviyo-countdown-timer");
    expect(url.searchParams.get("env")).toBe("ADMIN_PASSWORD");
    expect(url.searchParams.get("envDescription")).toContain("password");
    expect(JSON.parse(url.searchParams.get("stores")!)).toEqual([{ type: "blob", access: "private" }]);
  });

  it("names every setup code", () => {
    const codes = readFileSync("lib/setup.ts", "utf8").match(/"(PASSWORD|STORAGE|DOMAIN|TEST_GIF)_[A-Z_]+"/g)!;
    for (const code of new Set(codes)) {
      if (!/_OK|CHECKING/.test(code)) expect(docs[1]!.text, code).toContain(code.replace(/"/g, ""));
    }
  });
});

it("contains no long dashes and no values in the example settings", () => {
  const folders = ["app", "components", "lib", "scripts", "tests"];
  const files = execFileSync("find", [...folders, "-type", "f"], { encoding: "utf8" }).trim().split("\n");
  const texts = [...files, ...readdirSync(".").filter((name) => /\.(md|ts|mts)$/.test(name))];
  for (const file of texts) expect(/[\u2013\u2014]/.test(readFileSync(file, "utf8")), file).toBe(false);
  expect(readFileSync(".env.example", "utf8")).not.toMatch(/^[A-Z_]+=.+$/m);
});
