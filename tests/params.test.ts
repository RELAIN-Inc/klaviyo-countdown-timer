import { describe, expect, it } from "vitest";
import { DEFAULTS, parseParams } from "@/lib/params";
import { buildAltText, buildSnippet, buildTimerUrl, type TimerConfig } from "@/lib/snippet";

const now = Date.parse("2026-12-18T09:00:00Z");
const parse = (query: string) => parseParams(new URLSearchParams(query), now);

describe("parseParams", () => {
  it("applies the defaults", () => {
    expect(parse("end=2026-12-20T12:00:00Z")).toEqual({
      options: { ...DEFAULTS, expired: "", endMs: Date.parse("2026-12-20T12:00:00Z") },
      adjusted: [],
    });
  });

  it("replaces invalid values with defaults and names them", () => {
    const { options, adjusted } = parse("end=x&lang=fr&bg=red&fg=12345&accent=zzz&font=arial&width=-5");
    expect(options).toEqual({ ...DEFAULTS, expired: "", endMs: null });
    expect(adjusted).toEqual(["end", "lang", "bg", "fg", "accent", "font", "width"]);
  });

  it("limits the width", () => {
    expect(parse("width=999999").options.width).toBe(1200);
    expect(parse("width=1").options.width).toBe(240);
    expect(parse("width=1e9").options.width).toBe(600);
    expect(parse("width=99999999999999999999").options.width).toBe(600);
  });

  it("accepts short hex colors with or without a hash", () => {
    expect(parse("bg=%23ABC&fg=0F0").options).toMatchObject({ bg: "aabbcc", fg: "00ff00" });
  });

  it("limits and cleans the expired text", () => {
    expect(parse(`expired=${"a".repeat(5000)}`).options.expired).toHaveLength(40);
    expect(parse("expired=Zu%20sp%C3%A4t%20%F0%9F%98%A2").options.expired).toBe("Zu spät");
  });

  it("rejects deadlines that need more than three digits for days", () => {
    expect(parse("end=2029-09-12T09:00:00Z").options.endMs).not.toBeNull();
    expect(parse("end=2029-09-13T09:00:00Z").options.endMs).toBeNull();
  });
});

describe("snippet", () => {
  const config: TimerConfig = {
    end: "2026-12-20T12:00:00+01:00", timeZone: "Europe/Berlin", lang: "en",
    bg: "ffffff", fg: "111111", accent: "6b7280", font: "inter", width: 600,
    expired: 'Closed & "done" <b>',
  };

  it("survives a round trip through the URL", () => {
    const url = new URL(buildTimerUrl("https://timer.example.com", config));
    const { options, adjusted } = parseParams(url.searchParams, now);
    expect(adjusted).toEqual([]);
    expect(options).toMatchObject({ endMs: Date.parse(config.end), expired: config.expired, width: 600 });
  });

  it("states the deadline in words", () => {
    expect(buildAltText(config)).toBe("Countdown to Sunday, December 20, 2026 at 12:00 PM (GMT+1)");
    expect(buildAltText({ ...config, lang: "de" })).toBe(
      "Countdown bis Sonntag, 20. Dezember 2026 um 12:00 Uhr (MEZ)",
    );
  });

  it("builds an escaped img element", () => {
    const html = buildSnippet("https://timer.example.com", config);
    expect(html).toMatch(/^<img src="https:\/\/timer\.example\.com\/api\/timer\.gif\?end=[^"<>]+" width="600" alt="[^"<>]+" style="display:block;max-width:100%;">$/);
    expect(html).toContain("&amp;lang=en");
    expect(html).not.toMatch(/&(?!amp;)/);
  });
});
