import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";
import { availableWeight, type BundledFont, type FontChoice } from "./style";

const SUBSETS = ["latin", "latin-ext"] as const;
const registered = new Set<string>();

/** Registers a bundled font on first use and returns its family names. No system fonts are used. */
function bundledFamilies(font: BundledFont, wantedWeight: number): string[] {
  const weight = availableWeight(font, wantedWeight);
  return SUBSETS.map((subset) => {
    const family = `${font}-${weight}-${subset}`;
    if (!registered.has(family)) {
      const file = path.join(process.cwd(), "assets", "fonts", `${font}-${subset}-${weight}-normal.woff2`);
      if (!GlobalFonts.registerFromPath(file, family)) throw new Error(`Could not load font ${family}`);
      registered.add(family);
    }
    return family;
  });
}

/**
 * Returns a function that builds canvas font strings for any size. Inter always comes last,
 * so characters that another font lacks can still be drawn.
 */
export function fontStack(font: FontChoice, weight: number, customFamily: string | null) {
  const families = font === "custom" ? (customFamily ? [customFamily] : []) : bundledFamilies(font, weight);
  const stack = [...new Set([...families, ...bundledFamilies("inter", weight)])];
  const list = stack.map((family) => `"${family}"`).join(", ");
  return (size: number) => `${size}px ${list}`;
}
