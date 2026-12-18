import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";
import { FONTS, type FontName } from "./params";

const WEIGHTS = { label: 600, digit: 700 } as const;
const SUBSETS = ["latin", "latin-ext"] as const;

const alias = (font: FontName, weight: number, subset: string) => `${font}-${weight}-${subset}`;

let registered = false;

/** Registers the bundled fonts once per process. No system fonts are used. */
function registerFonts(): void {
  if (registered) return;
  const dir = path.join(process.cwd(), "assets", "fonts");
  for (const font of FONTS) {
    for (const weight of Object.values(WEIGHTS)) {
      for (const subset of SUBSETS) {
        const file = path.join(dir, `${font}-${subset}-${weight}-normal.woff2`);
        if (!GlobalFonts.registerFromPath(file, alias(font, weight, subset))) {
          throw new Error(`Could not load font ${file}`);
        }
      }
    }
  }
  registered = true;
}

/** A canvas font string. Every weight has its own family name, so no weight keyword is needed. */
export function canvasFont(font: FontName, role: keyof typeof WEIGHTS, size: number): string {
  registerFonts();
  const families = SUBSETS.map((subset) => `"${alias(font, WEIGHTS[role], subset)}"`);
  return `${size}px ${families.join(", ")}`;
}
