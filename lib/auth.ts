import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "session";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const MIN_PASSWORD_LENGTH = 12;

const adminPassword = () => process.env.ADMIN_PASSWORD ?? "";
export const hasPassword = (): boolean => adminPassword() !== "";
export const hasLongPassword = (): boolean => adminPassword().length >= MIN_PASSWORD_LENGTH;

let cachedKey: { password: string; key: Buffer } | undefined;

/** Derived from the password, so a new password ends every session. */
function signingKey(): Buffer {
  const password = adminPassword();
  if (cachedKey?.password !== password) {
    cachedKey = { password, key: scryptSync(password, "countdown-timer-session", 32) };
  }
  return cachedKey.key;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isPasswordCorrect(input: string): boolean {
  return hasPassword() && timingSafeEqual(digest(input), digest(adminPassword()));
}

const sign = (payload: string) => createHmac("sha256", signingKey()).update(payload).digest("base64url");

export function createSession(nowMs = Date.now()): string {
  const expires = String(Math.floor(nowMs / 1000) + SESSION_SECONDS);
  return `${expires}.${sign(expires)}`;
}

/** Always false without a password, so a missing setting never opens the app. */
export function isSessionValid(token: string | undefined, nowMs = Date.now()): boolean {
  if (!token || !hasPassword()) return false;
  const [expires, signature, ...rest] = token.split(".");
  if (!expires || !signature || rest.length > 0 || !/^\d{1,12}$/.test(expires)) return false;
  return timingSafeEqual(digest(signature), digest(sign(expires))) && Number(expires) * 1000 > nowMs;
}

const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60_000;
const failures = new Map<string, { count: number; resetAt: number }>();

/** Slows down guessing. Counts per function instance, so it supports a long password, not replaces it. */
export function isLoginBlocked(client: string, nowMs = Date.now()): boolean {
  const entry = failures.get(client);
  return entry !== undefined && entry.resetAt > nowMs && entry.count >= MAX_FAILURES;
}

export function recordLogin(client: string, success: boolean, nowMs = Date.now()): void {
  if (success) return void failures.delete(client);
  const entry = failures.get(client);
  if (entry && entry.resetAt > nowMs) entry.count++;
  else failures.set(client, { count: 1, resetAt: nowMs + WINDOW_MS });
  if (failures.size > 1000) failures.delete(failures.keys().next().value!);
}
