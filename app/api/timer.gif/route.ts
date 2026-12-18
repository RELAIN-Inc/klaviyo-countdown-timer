import { parseParams } from "@/lib/params";
import { renderTimerGif } from "@/lib/render";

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

export function GET(request: Request): Response {
  try {
    const now = Date.now();
    const { options, adjusted } = parseParams(new URL(request.url).searchParams, now);
    const gif = renderTimerGif(options, now);
    return new Response(gif, {
      headers: {
        ...HEADERS,
        "Content-Length": String(gif.byteLength),
        // Helps to debug a URL, because invalid values never cause an error response.
        ...(adjusted.length > 0 && { "X-Timer-Adjusted": [...new Set(adjusted)].join(",") }),
      },
    });
  } catch (error) {
    console.error("Timer rendering failed", error);
    return new Response(FALLBACK_GIF, { headers: HEADERS });
  }
}
