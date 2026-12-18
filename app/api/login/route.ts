import { hasPassword, isLoginBlocked, OFFLINE_EPOCH, recordLogin } from "@/lib/auth";
import { isPasswordCorrect, readOwnPassword, type OwnPassword } from "@/lib/password";
import { clientOf, isSameOrigin, json, startSession, STORE_DOWN } from "@/lib/server";
import { getStore } from "@/lib/store";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: "The request came from another site." }, 403);
  if (!hasPassword()) return json({ error: "No password is set. Open /setup first." }, 503);

  const client = clientOf(request);
  if (isLoginBlocked(client)) return json({ error: "Too many attempts. Wait 10 minutes and try again." }, 429);

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  let own: OwnPassword | null = null;
  let isOffline = false;
  try {
    const store = await getStore();
    own = store && (await readOwnPassword(store));
  } catch (error) {
    console.error("The password settings could not be read", error);
    isOffline = true;
  }

  const success = typeof body?.password === "string" && (await isPasswordCorrect(body.password, own));
  recordLogin(client, success);
  if (!success) {
    return isOffline ? json({ error: STORE_DOWN }, 502) : json({ error: "This password is not correct." }, 401);
  }
  await startSession(isOffline ? OFFLINE_EPOCH : (own?.epoch ?? ""));
  return json({});
}
