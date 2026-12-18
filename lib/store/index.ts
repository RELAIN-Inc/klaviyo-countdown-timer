import path from "node:path";
import type { StoreBackend } from "./backend";
import { fileBackend } from "./file";

export type StoreKind = "blob" | "file" | "none";

/**
 * BLOB_READ_WRITE_TOKEN selects Vercel Blob. Stores that Vercel connects without that token
 * set BLOB_STORE_ID instead and sign in through the project, so it counts as well.
 */
export function storeKind(env: Record<string, string | undefined> = process.env): StoreKind {
  if (env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID) return "blob";
  // Files written by a Vercel function are lost, so without Blob there is no storage there.
  return env.VERCEL ? "none" : "file";
}

/** Returns null if no storage is connected. The app then works with URL parameters only. */
export async function getStore(): Promise<StoreBackend | null> {
  switch (storeKind()) {
    case "blob":
      return (await import("./blob")).blobBackend();
    case "file":
      return fileBackend(path.join(/* turbopackIgnore: true */ process.cwd(), ".data"));
    case "none":
      return null;
  }
}
