import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { isPublicAddress, isSupportedFont, loadCustomFont, MAX_FONT_BYTES, readLimited } from "@/lib/custom-font";
import { renderTimerGif } from "@/lib/render";
import { normalizeFontUrl } from "@/lib/style";
import { demoStyle, NOW } from "./demo";

vi.spyOn(console, "warn").mockImplementation(() => undefined);

describe("font addresses", () => {
  it("allows https without a login or a port", () => {
    expect(normalizeFontUrl("https://fonts.example.com/a.ttf#x")).toBe("https://fonts.example.com/a.ttf");
    for (const url of [
      "http://fonts.example.com/a.ttf", "ftp://a.b/c", "file:///etc/passwd", "data:font/ttf,x", "//a.b/c.ttf",
      "https://user:pass@a.b/c.ttf", "https://a.b:8443/c.ttf", `https://a.b/${"x".repeat(600)}`, "nonsense",
    ]) {
      expect(normalizeFontUrl(url), url).toBeNull();
    }
  });

  it("recognizes addresses that are not public", () => {
    for (const address of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1",
      "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "fd12::1", "ff02::1",
      "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::", "2001:db8::1", "example.com", "",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["8.8.8.8", "172.32.0.1", "2606:4700::1111", "2a00:1450:4001::1"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
  });

  it("does not connect to internal hosts, whatever way they are written", async () => {
    for (const host of ["127.0.0.1", "localhost", "[::1]", "[::ffff:127.0.0.1]", "2130706433", "0x7f.1", "169.254.169.254"]) {
      const url = normalizeFontUrl(`https://${host}/a.ttf`);
      expect(await loadCustomFont(url!), host).toBeNull();
      expect(vi.mocked(console.warn).mock.lastCall?.[1], host).toBe("The font host is not a public address");
    }
  });
});

describe("font files", () => {
  const woff = (tables: number, total: number, perTable: number) => {
    const data = Buffer.alloc(44 + tables * 20);
    data.write("wOFF", 0, "latin1");
    data.writeUInt16BE(tables, 12);
    data.writeUInt32BE(total, 16);
    for (let i = 0; i < tables; i++) data.writeUInt32BE(perTable, 44 + i * 20 + 12);
    return data;
  };

  it("accepts TTF, OTF and WOFF by content only", () => {
    const pad = Buffer.alloc(60);
    expect(isSupportedFont(Buffer.concat([Buffer.from([0, 1, 0, 0]), pad]))).toBe(true);
    expect(isSupportedFont(Buffer.concat([Buffer.from("OTTO"), pad]))).toBe(true);
    expect(isSupportedFont(woff(3, 5000, 1000))).toBe(true);
    expect(isSupportedFont(Buffer.concat([Buffer.from("<html>"), pad]))).toBe(false);
    expect(isSupportedFont(Buffer.alloc(0))).toBe(false);
  });

  it("rejects WOFF files that would unpack to a huge size", () => {
    expect(isSupportedFont(woff(3, 2 ** 31, 10))).toBe(false);
    expect(isSupportedFont(woff(3, 5000, 2 ** 30))).toBe(false);
    expect(isSupportedFont(woff(3, 5000, 10).subarray(0, 60))).toBe(false);
  });

  it("stops reading after 2 MB", async () => {
    async function* chunks(total: number) {
      for (let sent = 0; sent < total; sent += 65_536) yield Buffer.alloc(Math.min(65_536, total - sent));
    }
    expect(await readLimited(chunks(MAX_FONT_BYTES))).toHaveLength(MAX_FONT_BYTES);
    await expect(readLimited(chunks(MAX_FONT_BYTES + 1))).rejects.toThrow("2 MB");
  });
});

describe("caching and fallback", () => {
  it("downloads a failing font once and does not retry at once", async () => {
    const fetchFont = vi.fn(async () => Buffer.from("not a font"));
    expect(await loadCustomFont("https://fonts.example.com/bad.ttf", fetchFont)).toBeNull();
    expect(await loadCustomFont("https://fonts.example.com/bad.ttf", fetchFont)).toBeNull();
    expect(fetchFont).toHaveBeenCalledTimes(1);
  });

  it("shares one download between parallel requests", async () => {
    const fetchFont = vi.fn(async () => Promise.reject<Buffer>(new Error("offline")));
    await Promise.all([1, 2, 3].map(() => loadCustomFont("https://fonts.example.com/same.ttf", fetchFont)));
    expect(fetchFont).toHaveBeenCalledTimes(1);
  });

  it("draws with the default font if the custom font fails", async () => {
    const endMs = NOW + 90_000_000;
    const broken = demoStyle({ digitFont: "custom", labelFont: "custom", fontUrl: "https://127.0.0.1/a.ttf" });
    const fallback = await renderTimerGif({ style: broken, endMs, expired: "" }, NOW);
    const inter = await renderTimerGif({ style: demoStyle(), endMs, expired: "" }, NOW);
    expect(Buffer.compare(fallback, inter)).toBe(0);
  });

  it("does not accept WOFF2, which the app uses only for its own files", () => {
    expect(isSupportedFont(readFileSync("assets/fonts/inter-latin-700-normal.woff2"))).toBe(false);
  });
});
