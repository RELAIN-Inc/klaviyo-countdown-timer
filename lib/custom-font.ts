import { createHash } from "node:crypto";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { GlobalFonts } from "@napi-rs/canvas";
import { normalizeFontUrl } from "./style";

export const MAX_FONT_BYTES = 2 * 1024 * 1024;
export const FONT_TIMEOUT_MS = 3000;
const MAX_UNPACKED_BYTES = 16 * 1024 * 1024;
const MAX_REDIRECTS = 2;
const MAX_FONTS = 20;
const MAX_PARALLEL_DOWNLOADS = 5;
const RETRY_AFTER_MS = 60_000;

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  blockedV4.addSubnet(net, prefix, "ipv4");
}
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
// Ranges inside 2000::/3 that are reserved or can tunnel to an IPv4 address.
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");
blockedV6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !blockedV4.check(address, "ipv4");
    case 6:
      return publicV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
    default:
      return false;
  }
}

/**
 * Resolves a host and refuses it if any address is not public. The connection uses exactly
 * the addresses checked here, so a second DNS answer cannot redirect it.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, result) => {
    const addresses = result as LookupAddress[];
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new Error("The font host is not a public address"), "", 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

function request(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  // Literal addresses skip the lookup, so they need their own check.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) {
    return Promise.reject(new Error("The font host is not a public address"));
  }
  return new Promise((resolve, reject) => {
    get(url, { signal, lookup: publicLookup, agent: false, headers: { Accept: "font/*,*/*;q=0.5" } }, resolve)
      .on("error", reject);
  });
}

async function download(address: string): Promise<Buffer> {
  const signal = AbortSignal.timeout(FONT_TIMEOUT_MS);
  let current = address;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await request(new URL(current), signal);
    const status = response.statusCode ?? 0;
    if (status >= 300 && status < 400 && response.headers.location) {
      response.destroy();
      const next = normalizeFontUrl(new URL(response.headers.location, current).href);
      if (!next) throw new Error("The font address redirects to an address that is not allowed");
      current = next;
      continue;
    }
    if (status !== 200) {
      response.destroy();
      throw new Error(`The font server answered with status ${status}`);
    }
    return readLimited(response);
  }
  throw new Error("The font address redirects too often");
}

export async function readLimited(stream: AsyncIterable<Buffer>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_FONT_BYTES) throw new Error("The font file is larger than 2 MB");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Accepts TrueType, OpenType and WOFF by content, because file names and headers can be wrong. */
export function isSupportedFont(data: Buffer): boolean {
  if (data.length < 44) return false;
  const tag = data.toString("latin1", 0, 4);
  if (tag === "\u0000\u0001\u0000\u0000" || tag === "true" || tag === "OTTO") return true;
  if (tag !== "wOFF") return false;

  // WOFF tables are compressed. Check the declared sizes before anything is unpacked.
  const tables = data.readUInt16BE(12);
  if (44 + tables * 20 > data.length) return false;
  let unpacked = data.readUInt32BE(16);
  if (unpacked > MAX_UNPACKED_BYTES) return false;
  unpacked = 0;
  for (let i = 0; i < tables; i++) unpacked += data.readUInt32BE(44 + i * 20 + 12);
  return unpacked <= MAX_UNPACKED_BYTES;
}

interface CachedFont {
  family: Promise<string | null>;
  /** Failed downloads are tried again after this time. */
  retryAt: number;
  remove?: () => void;
}

const cache = new Map<string, CachedFont>();
let downloads = 0;

/** Returns the registered family name, or null if the font cannot be used. Never throws. */
export function loadCustomFont(url: string, fetchFont: typeof download = download): Promise<string | null> {
  const cached = cache.get(url);
  if (cached && Date.now() < cached.retryAt) {
    // Move to the end, so the least recently used font is dropped first.
    cache.delete(url);
    cache.set(url, cached);
    return cached.family;
  }
  if (downloads >= MAX_PARALLEL_DOWNLOADS) return Promise.resolve(null);

  const entry: CachedFont = { family: Promise.resolve(null), retryAt: Infinity };
  downloads++;
  entry.family = fetchFont(url)
    .then((data) => {
      if (!isSupportedFont(data)) throw new Error("The file is not a TTF, OTF or WOFF font");
      const family = `custom-${createHash("sha256").update(url).digest("hex").slice(0, 16)}`;
      const key = GlobalFonts.register(data, family);
      if (!key) throw new Error("The font file could not be read");
      entry.remove = () => void GlobalFonts.remove(key);
      return family;
    })
    .catch((error: Error) => {
      console.warn("Custom font not used:", error.message);
      entry.retryAt = Date.now() + RETRY_AFTER_MS;
      return null;
    })
    .finally(() => downloads--);
  cache.set(url, entry);

  while (cache.size > MAX_FONTS) {
    const [oldestUrl, oldest] = cache.entries().next().value!;
    cache.delete(oldestUrl);
    oldest.remove?.();
  }
  return entry.family;
}
