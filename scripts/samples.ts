import { mkdirSync, writeFileSync } from "node:fs";
import { parseParams } from "../lib/params";
import { renderTimerGif } from "../lib/render";

// A fixed clock keeps the sample images identical between runs.
const now = Date.parse("2026-12-18T09:27:52Z");
const RUNS = 30;

const samples: Record<string, Record<string, string>> = {
  en: { end: "2026-12-20T23:59:00+01:00", lang: "en" },
  de: {
    end: "2026-12-20T23:59:00+01:00",
    lang: "de", bg: "12372a", fg: "ffffff", accent: "f2c166", font: "montserrat",
  },
  expired: { end: "2026-12-18T09:00:00Z", lang: "en", expired: "The order window has closed" },
};

mkdirSync("samples", { recursive: true });
const rows = Object.entries(samples).map(([name, query]) => {
  const { options } = parseParams(new URLSearchParams(query), now);
  const times: number[] = [];
  let gif = new Uint8Array();
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    gif = renderTimerGif(options, now);
    times.push(performance.now() - start);
  }
  writeFileSync(`samples/${name}.gif`, gif);
  const first = times[0]!;
  const median = [...times].sort((a, b) => a - b)[RUNS / 2]!;
  return {
    file: `samples/${name}.gif`,
    "size (KB)": (gif.length / 1024).toFixed(1),
    "first render (ms)": first.toFixed(1),
    "median render (ms)": median.toFixed(1),
  };
});
console.table(rows);
