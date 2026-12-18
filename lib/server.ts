import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, hasPassword, isSessionValid, OFFLINE_EPOCH, SESSION_COOKIE, sessionSeconds } from "./auth";
import { readOwnPassword } from "./password";
import { forgetTimer } from "./timer-cache";
import { InputError } from "./records";
import { siteOrigin } from "./site";
import { getStore } from "./store";
import type { StoreBackend } from "./store/backend";

/**
 * Read on every request, so that a new password ends other sessions at once. While the store
 * does not answer, only sessions from an emergency login during that time are valid.
 */
async function currentEpoch(): Promise<string> {
  try {
    const store = await getStore();
    return (store && (await readOwnPassword(store))?.epoch) || "";
  } catch (error) {
    console.error("The password settings could not be read", error);
    return OFFLINE_EPOCH;
  }
}

type LoginState = "in" | "out" | "unknown";

async function loginState(): Promise<LoginState> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return "out";
  const epoch = await currentEpoch();
  if (isSessionValid(token, epoch)) return "in";
  return epoch === OFFLINE_EPOCH ? "unknown" : "out";
}

export const isLoggedIn = async (): Promise<boolean> => (await loginState()) === "in";

export async function startSession(epoch: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, createSession(epoch), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: sessionSeconds(epoch),
  });
}

/** Identifies a visitor for the limit on wrong passwords. */
export const clientOf = (request: Request): string =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

/** Every page except /login and /setup calls this first. */
export async function requireLogin(): Promise<void> {
  if (!hasPassword()) redirect("/setup");
  if (!(await isLoggedIn())) redirect("/login");
}

/** For pages that only exist while storage is connected. */
export async function requireStore(): Promise<StoreBackend> {
  await requireLogin();
  const store = await getStore();
  if (!store) redirect("/");
  return store;
}

export async function currentOrigin() {
  return siteOrigin((await headers()).get("host"));
}

export const STORE_DOWN = "The storage did not respond. Try again.";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Browsers send Origin with every request that changes data. It has to match this site. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  try {
    return origin !== null && new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Wraps a storage endpoint with login, origin and storage checks and turns errors into JSON. */
export async function storageApi(
  request: Request, handle: (store: StoreBackend) => Promise<unknown>,
): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: "The request came from another site." }, 403);
  const login = await loginState();
  if (login === "unknown") return json({ error: STORE_DOWN }, 502);
  if (login === "out") return json({ error: "Log in again." }, 401);
  const store = await getStore();
  if (!store) return json({ error: "No storage is connected." }, 503);
  try {
    const result = await handle(store);
    return result === null ? json({ error: "This entry no longer exists." }, 404) : json(result ?? {});
  } catch (error) {
    if (error instanceof InputError || error instanceof SyntaxError) {
      return json({ error: error instanceof InputError ? error.message : "The request is not valid." }, 400);
    }
    console.error("Storage request failed", error);
    return json({ error: STORE_DOWN }, 502);
  }
}

export { forgetTimer, json };
