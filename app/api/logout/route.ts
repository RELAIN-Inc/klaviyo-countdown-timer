import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";
import { isSameOrigin, json } from "@/lib/server";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: "The request came from another site." }, 403);
  (await cookies()).delete(SESSION_COOKIE);
  return json({});
}
