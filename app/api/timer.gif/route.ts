import { renderTimerGif } from "@/lib/render";
import { isLoggedIn } from "@/lib/server";
import { timerFromQuery, type TimerInput } from "@/lib/timer";
import { loadStoredTimer } from "@/lib/timer-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

// A valid 1 by 1 transparent GIF, used only if rendering itself fails.
const FALLBACK_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

/** For saved timers, where the answer is the same for everyone. */
const SHARED = {
  // The CDN keeps each URL for one second. Everything after the CDN must not cache.
  "Vercel-CDN-Cache-Control": "public, s-maxage=1",
  "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
};
/** For answers that depend on the login. The CDN ignores cookies, so it must not keep them. */
const PRIVATE = { "Cache-Control": "private, no-store" };

type Source = "saved" | "unavailable" | "url";

async function image(timer: TimerInput, now: number, source: Source, headers: Record<string, string>): Promise<Response> {
  let gif: Uint8Array<ArrayBuffer> = FALLBACK_GIF;
  try {
    gif = new Uint8Array(await renderTimerGif(timer, now));
  } catch (error) {
    console.error("Timer rendering failed", error);
  }
  return new Response(gif, {
    headers: {
      ...headers,
      "Content-Type": "image/gif",
      "Content-Length": String(gif.byteLength),
      "X-Content-Type-Options": "nosniff",
      "X-Timer-Source": source,
    },
  });
}

/** The header tells the setup page that the answer comes from this app and not from a login page. */
const notFound = (headers: Record<string, string>) =>
  new Response(null, { status: 404, headers: { ...headers, "X-Timer-Source": "none" } });

/** Only "next dev" on a local computer. A build never counts, with or without storage. */
const isLocalDevelopment = () => process.env.NODE_ENV === "development" && !process.env.VERCEL;

/**
 * Saved timers are public, because email clients load the image without a login. Settings in the
 * URL are only rendered for someone who is logged in, so nobody else can create timers here.
 */
export async function GET(request: Request): Promise<Response> {
  const now = Date.now();
  const { input, id, adjusted } = timerFromQuery(new URL(request.url).searchParams, now);

  if (id) {
    let stored: TimerInput | null;
    try {
      stored = await loadStoredTimer(id, now);
    } catch {
      // Nobody can tell whether this timer exists, so show "--" and ignore the settings in the URL.
      return image(timerFromQuery(new URLSearchParams(), now).input, now, "unavailable", SHARED);
    }
    return stored ? image(stored, now, "saved", SHARED) : notFound(SHARED);
  }

  if (!isLocalDevelopment() && !(await isLoggedIn())) return notFound(PRIVATE);
  return image(input, now, "url", {
    ...PRIVATE,
    // Helps to debug a URL, because invalid values never cause an error response.
    ...(adjusted.length > 0 && { "X-Timer-Adjusted": [...new Set(adjusted)].join(",") }),
  });
}
