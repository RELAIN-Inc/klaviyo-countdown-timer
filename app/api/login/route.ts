import { cookies } from "next/headers";
import {
  createSession, hasPassword, isLoginBlocked, isPasswordCorrect, recordLogin, SESSION_COOKIE, SESSION_SECONDS,
} from "@/lib/auth";
import { isSameOrigin, json } from "@/lib/server";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: "The request came from another site." }, 403);
  if (!hasPassword()) return json({ error: "No password is set. Open /setup first." }, 503);

  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (isLoginBlocked(client)) return json({ error: "Too many attempts. Wait 10 minutes and try again." }, 429);

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const success = typeof body?.password === "string" && isPasswordCorrect(body.password);
  recordLogin(client, success);
  if (!success) return json({ error: "This password is not correct." }, 401);

  (await cookies()).set(SESSION_COOKIE, createSession(), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS,
  });
  return json({});
}
