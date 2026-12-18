import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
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
};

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
  for (const [name, patch] of Object.entries(samples)) {
    const row: Record<string, string> = { sample: name };
    for (const scale of [1, 2]) {
      const input = inputOf({ ...patch, scale });
      const gif = await renderTimerGif(input, NOW);
      if (scale === DEFAULT_STYLE.scale) writeFileSync(`samples/${name}.gif`, gif);
      row[`${scale}x KB`] = (gif.length / 1024).toFixed(1);
      row[`${scale}x ms`] = ms(await measure(() => renderTimerGif(input, NOW)));
    }
    rows.push(row);
  }
  console.table(rows);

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
