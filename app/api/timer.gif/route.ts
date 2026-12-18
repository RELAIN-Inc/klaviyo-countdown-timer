import { renderTimerGif } from "@/lib/render";
import { timerFromQuery } from "@/lib/timer";
import { loadStoredTimer } from "@/lib/timer-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

// A valid 1 by 1 transparent GIF, used only if rendering itself fails.
const FALLBACK_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

const HEADERS = {
  "Content-Type": "image/gif",
  // The CDN keeps each URL for one second. Everything after the CDN must not cache.
  "Vercel-CDN-Cache-Control": "public, s-maxage=1",
  "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

/** Public on purpose: email clients load the image without a login. */
export async function GET(request: Request): Promise<Response> {
  try {
    const now = Date.now();
    const { input, id, adjusted } = timerFromQuery(new URL(request.url).searchParams, now);
    // A saved timer wins over the URL, so changes also reach emails that were already sent.
    const stored = id ? await loadStoredTimer(id, now) : null;
    const gif = await renderTimerGif(stored ?? input, now);
    return new Response(gif, {
      headers: {
        ...HEADERS,
        "Content-Length": String(gif.byteLength),
        "X-Timer-Source": stored ? "saved" : "url",
        // Helps to debug a URL, because invalid values never cause an error response.
        ...(adjusted.length > 0 && { "X-Timer-Adjusted": [...new Set(adjusted)].join(",") }),
      },
    });
  } catch (error) {
    console.error("Timer rendering failed", error);
    return new Response(FALLBACK_GIF, { headers: HEADERS });
  }
}
