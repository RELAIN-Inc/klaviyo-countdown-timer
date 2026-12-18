import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { contrast } from "@/lib/style";

const css = readFileSync("app/globals.css", "utf8");
const color = (name: string) => new RegExp(`--${name}: #([0-9a-f]{6});`).exec(css)![1]!;

it.each([
  ["charcoal", "off-white"], ["charcoal", "white"], ["charcoal", "coral-light"], ["graphite", "off-white"], ["graphite", "white"],
  ["forest", "off-white"], ["forest", "white"], ["forest", "mint"], ["forest", "coral"], ["forest-dark", "coral-dark"], ["mint", "forest"],
])("%s on %s is readable", (text, background) => {
  expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
});

it("keeps disabled buttons readable", () => {
  expect(contrast("4a4d4c", "e3e6e4")).toBeGreaterThanOrEqual(4.5);
});
