import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { GifReader } from "omggif";
import { loadCustomFont } from "../lib/custom-font";
import { createTimer, parseTimerFields, saveDesign } from "../lib/records";
import { renderTimerGif } from "../lib/render";
import { fileBackend } from "../lib/store/file";
import { DEFAULT_STYLE, type Style } from "../lib/style";
import type { TimerInput } from "../lib/timer";
import { forgetTimer, loadStoredTimer } from "../lib/timer-cache";

// A fixed clock keeps the sample images identical between runs.
const NOW = Date.parse("2026-12-18T09:27:52Z");
const RUNS = 30;
const FONT_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/righteous/Righteous-Regular.ttf";

const brand: Partial<Style> = {
  layout: "cards", radius: 16, gap: 20, outerSpacing: 24, bg: "dbfbe4", cardColor: "14432a", digitColor: "ffffff",
  labelColor: "f2c166", separatorColor: "3f8f63", digitFont: "poppins", labelFont: "poppins",
};
const brandText: Partial<Style> = { ...brand, layout: "plain", digitColor: "3f8f63", labelColor: "3f8f63" };

const samples: Record<string, Partial<Style>> = {
  plain: {},
  card: {
    layout: "card", radius: 16, border: 2, padding: 20, cardColor: "fdf6ec", borderColor: "e3cfae",
    digitColor: "3b2a1a", labelColor: "8a6d4b", separatorColor: "c9a877",
    digitFont: "lora", labelFont: "open-sans", labelWeight: 500,
  },
  "cards-colon": {
    layout: "cards", radius: 10, gap: 24, cardColor: "12372a", digitColor: "ffffff", labelColor: "f2c166",
    separatorColor: "12372a", digitFont: "poppins", labelFont: "poppins", labelWeight: 500, lang: "de",
  },
  "custom-font": {
    digitFont: "custom", labelFont: "custom", fontUrl: FONT_URL, digitColor: "5b21b6", separatorColor: "c4b5fd",
  },
  "outer-spacing": brand,
  "transparent-sharp": { ...brand, transparent: true, edges: "sharp" },
  "transparent-smooth": { ...brand, transparent: true, edges: "smooth", emailBg: "dbfbe4" },
  "transparent-text-sharp": { ...brandText, transparent: true, edges: "sharp" },
  "transparent-text-smooth": { ...brandText, transparent: true, edges: "smooth", emailBg: "dbfbe4" },
};

const BACKGROUNDS = {
  "White": "#ffffff", "Mint #DBFBE4": "#dbfbe4", "Gmail dark mode #1B2C1E": "#1b2c1e", "Dark gray #1E1E1E": "#1e1e1e",
};

function firstFrame(gif: Uint8Array) {
  const reader = new GifReader(gif as Buffer);
  const canvas = createCanvas(reader.width, reader.height);
  const ctx = canvas.getContext("2d");
  const data = ctx.createImageData(reader.width, reader.height);
  reader.decodeAndBlitFrameRGBA(0, data.data as unknown as Buffer);
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/** Shows every sample on every background. With a zoom, shows a small part enlarged instead. */
function writeSheet(file: string, gifs: Record<string, Uint8Array>, zoom?: { x: number; y: number; size: number }) {
  const images = Object.entries(gifs).map(([name, gif]) => ({ name, image: firstFrame(gif) }));
  const cell = zoom ? { w: 480, h: 480 } : { w: 600, h: images[0]!.image.height / 2 };
  const head = 34;
  const canvas = createCanvas(cell.w * 4, images.length * (cell.h + head));
  const ctx: SKRSContext2D = canvas.getContext("2d");
  images.forEach(({ name, image }, row) => {
    Object.entries(BACKGROUNDS).forEach(([label, color], column) => {
      const [x, y] = [column * cell.w, row * (cell.h + head)];
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, cell.w, head);
      ctx.fillStyle = "#111111";
      ctx.font = "16px sans-serif";
      ctx.fillText(`${name}: ${label}`, x + 8, y + 23);
      ctx.fillStyle = color;
      ctx.fillRect(x, y + head, cell.w, cell.h);
      // Enlarged pixels stay square. At normal size, two image pixels become one, as on a screen.
      ctx.imageSmoothingEnabled = !zoom;
      if (zoom) ctx.drawImage(image, zoom.x, zoom.y, zoom.size, zoom.size, x, y + head, cell.w, cell.h);
      else ctx.drawImage(image, x, y + head, cell.w, cell.h);
    });
  });
  writeFileSync(file, canvas.toBuffer("image/png"));
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

async function measure(action: () => Promise<unknown>, runs = RUNS): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await action();
    times.push(performance.now() - start);
  }
  return median(times);
}

const ms = (value: number) => value.toFixed(1);
const inputOf = (patch: Partial<Style>): TimerInput => ({
  style: { ...DEFAULT_STYLE, ...patch }, endMs: Date.parse("2026-12-20T23:59:00+01:00"), expired: "",
});

async function main() {
  const start = performance.now();
  if (!(await loadCustomFont(FONT_URL))) throw new Error("The sample font could not be loaded");
  console.log(`First download of the custom font: ${ms(performance.now() - start)} ms`);

  mkdirSync("samples", { recursive: true });
  const rows = [];
  const gifs: Record<string, Uint8Array> = {};
  for (const [name, patch] of Object.entries(samples)) {
    const row: Record<string, string> = { sample: name };
    for (const scale of [1, 2]) {
      const input = inputOf({ ...patch, scale });
      const gif = await renderTimerGif(input, NOW);
      if (scale === DEFAULT_STYLE.scale) {
        writeFileSync(`samples/${name}.gif`, gif);
        if (name.startsWith("transparent")) gifs[name] = gif;
      }
      row[`${scale}x KB`] = (gif.length / 1024).toFixed(1);
      row[`${scale}x ms`] = ms(await measure(() => renderTimerGif(input, NOW)));
    }
    rows.push(row);
  }
  console.table(rows);
  writeSheet("samples/transparent-on-backgrounds.png", gifs);
  writeSheet("samples/transparent-edges-enlarged.png", gifs, { x: 230, y: 40, size: 120 });

  // Storage: the file backend, in a temporary folder.
  const folder = mkdtempSync(path.join(tmpdir(), "timer-samples-"));
  try {
    const store = fileBackend(folder);
    const design = await saveDesign(store, { name: "Demo Brand", style: DEFAULT_STYLE });
    const end = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const timer = await createTimer(store, design.id, parseTimerFields({
      name: "Demo timer", style: DEFAULT_STYLE, end, timeZone: "UTC", expired: "", link: "",
    }));
    const saved = async () => renderTimerGif((await loadStoredTimer(timer.id, NOW, async () => store))!, NOW);
    console.table({
      "from the URL": { "median ms": ms(await measure(() => renderTimerGif(inputOf({}), NOW))) },
      "saved, read from a file each time": { "median ms": ms(await measure(() => (forgetTimer(timer.id), saved()))) },
      "saved, kept in memory": { "median ms": ms(await measure(saved)) },
      "reading the file only": {
        "median ms": ms(await measure(() => (forgetTimer(timer.id), loadStoredTimer(timer.id, NOW, async () => store)))),
      },
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

void main();
