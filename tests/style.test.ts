import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUNDLED_FONTS, completeStyle, contrast, DEFAULT_STYLE, FIELDS, FONT_LIST, hardToSeeInDarkMode, NEW_STYLE, parseDraft, parseStoredStyle, styleFromQuery, styleToQuery,
} from "@/lib/style";
import { buildTimerUrl, timerFromQuery } from "@/lib/timer";
import { demoStyle, NOW } from "./demo";

const parse = (query: string) => timerFromQuery(new URLSearchParams(query), NOW);

const custom = demoStyle({
  units: "hms", lang: "de", labelHours: "Std. & mehr", layout: "cards", radius: 8, border: 2, gap: 0, padding: 20,
  separator: "none", bg: "000000", cardColor: "123456", digitFont: "custom", labelFont: "lato", labelWeight: 400,
  fontUrl: "https://fonts.example.com/brand.woff?v=1&x=2", digitSize: 60, labelSize: 12, width: 480, scale: 1, outerSpacing: 32, transparent: true, edges: "smooth", emailBg: "dbfbe4",
});

describe("timerFromQuery", () => {
  it("applies the defaults", () => {
    expect(parse("end=2026-12-20T12:00:00Z")).toEqual({
      input: { style: DEFAULT_STYLE, expired: "", endMs: Date.parse("2026-12-20T12:00:00Z") },
      id: null,
      adjusted: [],
    });
  });

  it("replaces invalid values with defaults and names them", () => {
    const { input, adjusted } = parse(
      "end=x&lang=fr&bg=red&digitcolor=12345&font=arial&width=-5&units=xyz&layout=round&labels=yes&scale=3&weight=1&fonturl=http://a.b/c.ttf",
    );
    expect(input).toEqual({ style: DEFAULT_STYLE, expired: "", endMs: null });
    expect(adjusted.sort()).toEqual(
      ["end", "lang", "bg", "digitcolor", "font", "width", "units", "layout", "labels", "scale", "weight", "fonturl"].sort(),
    );
  });

  it("limits every number", () => {
    const { style } = parse(
      "width=999999&radius=9999&border=9999&gap=9999&padding=9999&digitsize=9999&labelsize=9999",
    ).input;
    expect(style).toMatchObject({
      width: 1200, radius: 100, border: 20, gap: 80, padding: 80, digitSize: 200, labelSize: 60,
    });
    expect(parse("width=1&digitsize=1").input.style).toMatchObject({ width: 240, digitSize: 10 });
    expect(parse("width=1e9").input.style.width).toBe(600);
  });

  it("limits and cleans text", () => {
    expect(parse(`expired=${"a".repeat(5000)}&labeldays=${"b".repeat(5000)}`).input).toMatchObject({
      expired: "a".repeat(40), style: { labelDays: "b".repeat(20) },
    });
    expect(parse("expired=Zu%20sp%C3%A4t%20%F0%9F%98%A2").input.expired).toBe("Zu spät");
  });

  it("accepts units in any order and short hex colors", () => {
    expect(parse("units=SMD&bg=%23ABC").input.style).toMatchObject({ units: "dms", bg: "aabbcc" });
  });

  it("rejects deadlines that need more than three digits for days", () => {
    expect(parse("end=2029-09-12T09:00:00Z").input.endMs).not.toBeNull();
    expect(parse("end=2029-09-13T10:00:00Z").input.endMs).toBeNull();
  });

  it("uses a font address for all text unless fonts are named", () => {
    const url = encodeURIComponent("https://fonts.example.com/brand.ttf");
    expect(parse(`fonturl=${url}`).input.style).toMatchObject({ digitFont: "custom", labelFont: "custom" });
    expect(parse(`fonturl=${url}&labelfont=lato`).input.style).toMatchObject({ digitFont: "custom", labelFont: "lato" });
  });

  it("accepts only well formed timer IDs", () => {
    const id = `${"a".repeat(16)}-${"b".repeat(32)}`;
    expect(parse(`t=${id}`).id).toBe(id);
    for (const bad of ["", "x", "../../etc/passwd", `${id}/..`, id.toUpperCase()]) {
      expect(parse(`t=${encodeURIComponent(bad)}`).id, bad).toBeNull();
    }
  });
});

describe("style round trips", () => {
  it("keeps every setting in the URL", () => {
    for (const style of [DEFAULT_STYLE, custom]) {
      const url = new URL(buildTimerUrl("https://timer.example.com", { end: "2026-12-20T12:00:00+01:00", style, expired: 'A & "B"' }));
      const { input, adjusted } = timerFromQuery(url.searchParams, NOW);
      expect(adjusted).toEqual([]);
      expect(input).toEqual({ style, expired: 'A & "B"', endMs: Date.parse("2026-12-20T11:00:00Z") });
    }
  });

  it("keeps a font choice when the weight is not offered by the font", () => {
    const query = new URLSearchParams(styleToQuery(demoStyle({ digitFont: "bebas-neue", digitWeight: 700 })));
    expect(styleFromQuery(query).adjusted).toEqual([]);
  });

  it("reads a stored style only if it is complete and valid", () => {
    expect(parseStoredStyle(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
    expect(parseStoredStyle({ ...custom, width: 5000 })).toBeNull();
    expect(parseStoredStyle({ ...custom, width: "480" })).toBeNull();
    expect(parseStoredStyle({ ...custom, bg: undefined })).toBeNull();
    expect(parseStoredStyle(null)).toBeNull();
  });

  it("keeps the look of records and addresses without the newer settings", () => {
    const { outerSpacing, transparent, edges, emailBg, ...old } = demoStyle({ bg: "dbfbe4", layout: "cards" });
    const expected = { ...old, outerSpacing: 0, transparent: false };
    expect([outerSpacing, transparent, edges, emailBg]).toEqual([0, false, "sharp", "ffffff"]);
    expect(parseStoredStyle(old)).toMatchObject(expected);
    expect(completeStyle(old as typeof DEFAULT_STYLE)).toMatchObject(expected);
    expect(parse("end=2026-12-20T12:00:00Z&bg=dbfbe4&layout=cards").input.style).toMatchObject(expected);
    expect(parseStoredStyle({ ...old, transparent: "1" })).toBeNull();
  });

  it("starts new designs with a look that is readable on light and dark emails", () => {
    expect(NEW_STYLE).toEqual({
      ...DEFAULT_STYLE, outerSpacing: 24, transparent: true, edges: "sharp",
      layout: "cards", cardColor: "16362a", digitColor: "ffffff", labelColor: "dbfbe4",
    });
    expect(contrast(NEW_STYLE.digitColor, NEW_STYLE.cardColor)).toBeGreaterThan(4.5);
    expect(contrast(NEW_STYLE.labelColor, NEW_STYLE.cardColor)).toBeGreaterThan(4.5);
    expect(hardToSeeInDarkMode(NEW_STYLE)).toEqual([]);
    expect(parseStoredStyle(NEW_STYLE)).toEqual(NEW_STYLE);
  });

  it("warns about colors that disappear in dark mode", () => {
    expect(contrast("000000", "ffffff")).toBeCloseTo(21);
    const plain = { ...NEW_STYLE, layout: "plain" as const, digitColor: "111111" };
    expect(hardToSeeInDarkMode(plain)).toEqual(["numbers"]);
    expect(hardToSeeInDarkMode({ ...NEW_STYLE, layout: "cards", separatorColor: "222222" })).toEqual(["separators"]);
    expect(hardToSeeInDarkMode({ ...plain, digitColor: "ffffff" })).toEqual([]);
    expect(hardToSeeInDarkMode(DEFAULT_STYLE)).toEqual([]);
  });

  it("flags an empty number in a form", () => {
    expect(parseDraft({ width: "", digitSize: "" }).adjusted).toEqual(["width"]);
  });
});

it("ships every offered font weight and a license for each font", () => {
  expect(BUNDLED_FONTS).toHaveLength(10);
  for (const font of BUNDLED_FONTS) {
    expect(existsSync(`assets/fonts/OFL-${font}.txt`), font).toBe(true);
    for (const weight of FONT_LIST[font].weights) {
      for (const subset of ["latin", "latin-ext"]) {
        expect(existsSync(`assets/fonts/${font}-${subset}-${weight}-normal.woff2`), `${font} ${weight}`).toBe(true);
      }
    }
  }
  expect(new Set(Object.values(FIELDS).map((field) => field.param)).size).toBe(Object.keys(FIELDS).length);
});
