import { del, get, list, put } from "@vercel/blob";
import type { StoreBackend } from "./backend";

/** Stores every record as a JSON blob in a private Vercel Blob store. */
export function blobBackend(): StoreBackend {
  return {
    async read(key, { allowStale = false, signal } = {}) {
      const result = await get(key, { access: "private", useCache: allowStale, abortSignal: signal });
      if (!result || result.statusCode !== 200) return null;
      return new Response(result.stream).json();
    },
    async write(key, value) {
      await put(key, JSON.stringify(value), {
        access: "private",
        contentType: "application/json",
        allowOverwrite: true,
        // The shortest time that Vercel Blob allows, in seconds.
        cacheControlMaxAge: 60,
      });
    },
    async remove(key) {
      await del(key);
    },
    async list(prefix) {
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor });
        keys.push(...page.blobs.map((blob) => blob.pathname));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return keys;
    },
  };
}
