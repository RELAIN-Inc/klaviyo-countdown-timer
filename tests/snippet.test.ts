import { describe, expect, it } from "vitest";
import { buildSnippet, snippetFor } from "@/lib/snippet";
import { buildTimerUrl, timerFromQuery } from "@/lib/timer";
import { demoStyle, NOW } from "./demo";

const origin = "https://timer.example.com";
const base = {
  end: "2026-12-20T12:00:00+01:00", timeZone: "Europe/Berlin", expired: "", link: "", style: demoStyle(),
};

const cases = {
  default: base,
  "with a link": { ...base, link: "https://shop.example.com/a?b=1&c=2#top" },
  "with every special character": {
    ...base,
    expired: `"Closed" <b>&amp; 'done' > 5`,
    link: `https://shop.example.com/it's?q="x"&copy=<y>`,
    style: demoStyle({ labelDays: `<"&'>`, lang: "de" }),
  },
  "cards, double resolution and own font": {
    ...base,
    style: demoStyle({ layout: "cards", width: 480, scale: 2, digitFont: "custom", fontUrl: "https://f.example.com/a.woff?x=1&y=2" }),
  },
  "transparent background": { ...base, style: demoStyle({ transparent: true, outerSpacing: 24, edges: "smooth", emailBg: "dbfbe4" }) },
  "saved timer": { ...base, id: `${"a".repeat(16)}-${"b".repeat(32)}`, style: demoStyle({ lang: "de", units: "hm" }) },
};

/** Splits HTML into tags and text without help from a lenient parser. */
function parseStrict(html: string) {
  const tags: { name: string; attributes: Record<string, string> }[] = [];
  const rest = html.replace(/<(\/?)([a-z]+)((?:\s+[a-z]+="[^"<>]*")*)\s*>/g, (_, slash, name, attributes) => {
    tags.push({
      name: slash + name,
      attributes: Object.fromEntries([...attributes.matchAll(/([a-z]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])),
    });
    return "";
  });
  return { tags, text: rest.trim() };
}

describe.each(Object.entries(cases))("snippet: %s", (_, timer) => {
  const html = snippetFor(origin, timer);
  const { tags, text } = parseStrict(html);
  const image = tags.find((tag) => tag.name === "img")!;

  it("is one simple table with one image and nothing else", () => {
    expect(text).toBe("");
    const inner = timer.link ? ["a", "img", "/a"] : ["img"];
    expect(tags.map((tag) => tag.name)).toEqual(["table", "tr", "td", ...inner, "/td", "/tr", "/table"]);
  });

  it("uses inline styles only", () => {
    expect(html).not.toMatch(/<style|<script|class=|id=|javascript:|\son[a-z]+=/i);
    expect(image.attributes.style).toContain("display:block");
    expect(image.attributes.style).toContain(`max-width:${timer.style.width}px`);
  });

  it("contains real characters and no HTML entities", () => {
    expect(html).not.toMatch(/&#|&[a-z0-9]+;/i);
    if (!("id" in timer)) expect(image.attributes.src).toContain("&lang=");
    // Old parsers also read some names without a semicolon, so no parameter may start with one.
    expect(image.attributes.src).not.toMatch(/&(amp|lt|gt|quot|copy|reg|not|para|sect|deg|times|cent|yen|uml|shy|macr|micro|middot|acute|cedil|ord)/);
  });

  it("has an absolute https address that renders the same timer", () => {
    expect(image.attributes.src!.startsWith(`${origin}/api/timer.gif?`)).toBe(true);
    if ("id" in timer) return expect(image.attributes.src).toBe(`${origin}/api/timer.gif?t=${timer.id}`);
    const { input, id, adjusted } = timerFromQuery(new URL(image.attributes.src!).searchParams, NOW);
    expect(adjusted).toEqual([]);
    expect(input).toEqual({ style: timer.style, expired: timer.expired, endMs: Date.parse(timer.end) });
    expect(id).toBeNull();
  });

  it("is centered, has the display width and an alt text without a date", () => {
    expect(tags[2]!.attributes.align).toBe("center");
    expect(image.attributes.width).toBe(String(timer.style.width));
    expect(image.attributes.alt).toBe(timer.style.lang === "de" ? "Countdown-Timer" : "Countdown timer");
  });

  it("continues the background in the table cell unless it is transparent", () => {
    const { bgcolor, style } = tags[2]!.attributes;
    expect(bgcolor).toBe(timer.style.transparent ? undefined : `#${timer.style.bg}`);
    if (timer.style.transparent) expect(html).not.toContain("background");
    else expect(style).toContain(`background-color:#${timer.style.bg};`);
  });

  it("links to the given address only", () => {
    const anchor = tags.find((tag) => tag.name === "a");
    if (!timer.link) return expect(anchor).toBeUndefined();
    expect(new URL(anchor!.attributes.href!).href).toBe(new URL(timer.link).href.replace(/'/g, "%27"));
  });
});

it("keeps the address of a saved timer when everything about it changes", () => {
  const saved = { ...base, id: `${"a".repeat(16)}-${"b".repeat(32)}` };
  const changed = { ...saved, end: "2027-01-31T08:00:00+01:00", expired: "Over", style: demoStyle({ bg: "ff0000", width: 320 }) };
  expect(buildTimerUrl(origin, changed)).toBe(buildTimerUrl(origin, saved));
  // Without a new size, background, link or language, the whole HTML stays the same.
  expect(snippetFor(origin, { ...changed, style: demoStyle({ digitColor: "ff0000" }) })).toBe(snippetFor(origin, saved));
});

it("refuses an image address without https", () => {
  expect(() => buildSnippet({ src: "http://localhost:3000/api/timer.gif", alt: "", width: 600, link: "", background: "" })).toThrow();
});
