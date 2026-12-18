import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasPassword, isSessionValid, SESSION_COOKIE } from "./auth";
import { forgetTimer } from "./timer-cache";
import { InputError } from "./records";
import { siteOrigin } from "./site";
import { getStore } from "./store";
import type { StoreBackend } from "./store/backend";

export async function isLoggedIn(): Promise<boolean> {
  return isSessionValid((await cookies()).get(SESSION_COOKIE)?.value);
}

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
  if (!(await isLoggedIn())) return json({ error: "Log in again." }, 401);
  if (!isSameOrigin(request)) return json({ error: "The request came from another site." }, 403);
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
    return json({ error: "The storage did not respond. Try again." }, 502);
  }
}

export { forgetTimer, json };
