"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  cleanExpired, DEFAULTS, FONTS, MAX_EXPIRED_LENGTH, MAX_WIDTH, MIN_WIDTH, normalizeHex,
  type FontName, type Lang,
} from "@/lib/params";
import { buildSnippet, buildTimerUrl, type TimerConfig } from "@/lib/snippet";
import { FRAME_COUNT, MAX_DAYS, zonedToIso } from "@/lib/time";

const DEFAULT_ZONE = "Europe/Berlin";

const EXAMPLES: { name: string; days: number; time: string; expired: Record<Lang, string> }[] = [
  {
    name: "Order by this date for on-time delivery", days: 5, time: "12:00",
    expired: { en: "The order window has closed", de: "Der Bestellschluss ist vorbei" },
  },
  {
    name: "Change your next subscription box", days: 3, time: "23:59",
    expired: { en: "Your next box is being packed", de: "Deine nächste Box wird gepackt" },
  },
  {
    name: "Early access ends", days: 2, time: "18:00",
    expired: { en: "Early access has ended", de: "Der Early Access ist beendet" },
  },
  {
    name: "Loyalty points expire", days: 14, time: "23:59",
    expired: { en: "These points have expired", de: "Diese Punkte sind verfallen" },
  },
];

interface FormState {
  date: string;
  time: string;
  timeZone: string;
  lang: Lang;
  bg: string;
  fg: string;
  accent: string;
  font: FontName;
  width: string;
  expired: string;
}

/** Calendar date in a time zone, a number of days from today, as YYYY-MM-DD. */
function dateInZone(days: number, timeZone: string): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function initialState(): FormState {
  const example = EXAMPLES[0]!;
  return {
    date: dateInZone(example.days, DEFAULT_ZONE),
    time: example.time,
    timeZone: DEFAULT_ZONE,
    lang: DEFAULTS.lang,
    bg: `#${DEFAULTS.bg}`,
    fg: `#${DEFAULTS.fg}`,
    accent: `#${DEFAULTS.accent}`,
    font: DEFAULTS.font,
    width: String(DEFAULTS.width),
    expired: example.expired.en,
  };
}

/** Turns the form into a config, or lists what still needs fixing. */
function validate(form: FormState) {
  const errors: Partial<Record<keyof FormState, string>> = {};
  const zoned = form.date && form.time ? zonedToIso(form.date, form.time, form.timeZone) : null;
  if (!zoned) errors.date = "Enter a date and a time.";
  else if (zoned.epochMs - Date.now() >= (MAX_DAYS + 1) * 86_400_000) {
    errors.date = `Choose a date within the next ${MAX_DAYS} days.`;
  }

  const colors = { bg: normalizeHex(form.bg), fg: normalizeHex(form.fg), accent: normalizeHex(form.accent) };
  for (const key of ["bg", "fg", "accent"] as const) {
    if (!colors[key]) errors[key] = "Use a hex color such as #1a2b3c.";
  }

  const width = Number(form.width);
  if (!/^\d+$/.test(form.width) || width < MIN_WIDTH || width > MAX_WIDTH) {
    errors.width = `Enter a whole number from ${MIN_WIDTH} to ${MAX_WIDTH}.`;
  }

  const expired = cleanExpired(form.expired);
  if (expired !== form.expired.trim().replace(/\s+/g, " ")) {
    errors.expired = "Remove emoji and symbols. Only Latin letters, numbers and punctuation can be drawn.";
  }

  const config: TimerConfig | null =
    Object.keys(errors).length === 0 && zoned
      ? {
          end: zoned.iso, timeZone: form.timeZone, lang: form.lang, font: form.font, width, expired,
          bg: colors.bg!, fg: colors.fg!, accent: colors.accent!,
        }
      : null;
  return { errors, config, zoned };
}

function Field({ label, error, hint, children }: {
  label: string; error?: string; hint?: string; children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="error" role="alert">{error}</span> : hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function ColorField({ label, value, error, onChange }: {
  label: string; value: string; error?: string; onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label className="label" htmlFor={`color-${label}`}>{label}</label>
      <span className="color">
        <input
          type="color" aria-label={`${label} picker`}
          value={`#${normalizeHex(value) ?? "000000"}`} onChange={(e) => onChange(e.target.value)}
        />
        <input
          id={`color-${label}`} type="text" spellCheck={false} maxLength={7}
          value={value} onChange={(e) => onChange(e.target.value)}
        />
      </span>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}

export function Generator() {
  // Dates and the origin depend on the visitor, so the form is created in the browser.
  const [form, setForm] = useState<FormState | null>(null);
  useEffect(() => setForm(initialState()), []);
  if (!form) return <p className="hint">Loading the generator.</p>;
  return <GeneratorForm form={form} onChange={(patch) => setForm({ ...form, ...patch })} />;
}

function GeneratorForm({ form, onChange }: {
  form: FormState; onChange: (patch: Partial<FormState>) => void;
}) {
  const { errors, config, zoned } = validate(form);
  const origin = window.location.origin;
  const isLocal = /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  const snippet = config ? buildSnippet(origin, config) : "";
  const isPast = zoned !== null && zoned.epochMs <= Date.now();

  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    return [...new Set([DEFAULT_ZONE, "UTC", ...all])];
  }, []);

  const changeLang = (lang: Lang) => {
    // Translate the text only while it still matches an example.
    const example = EXAMPLES.find((item) => item.expired[form.lang] === form.expired);
    onChange({ lang, ...(example && { expired: example.expired[lang] }) });
  };

  return (
    <div className="layout">
      <form onSubmit={(e) => e.preventDefault()}>
        <fieldset>
          <legend>Start from an example</legend>
          <div className="examples">
            {EXAMPLES.map((example) => (
              <button
                key={example.name} type="button"
                onClick={() => onChange({
                  date: dateInZone(example.days, form.timeZone),
                  time: example.time,
                  expired: example.expired[form.lang],
                })}
              >
                {example.name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Deadline</legend>
          <div className="row">
            <Field label="Date" error={errors.date}>
              <input type="date" value={form.date} onChange={(e) => onChange({ date: e.target.value })} />
            </Field>
            <Field label="Time">
              <input type="time" value={form.time} onChange={(e) => onChange({ time: e.target.value })} />
            </Field>
          </div>
          <Field label="Time zone">
            <select value={form.timeZone} onChange={(e) => onChange({ timeZone: e.target.value })}>
              {zones.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>)}
            </select>
          </Field>
          {zoned?.kind === "skipped" && (
            <p className="notice">
              The clocks go forward at this time, so it does not exist. The timer ends at {zoned.iso.slice(11, 16)} instead.
            </p>
          )}
          {zoned?.kind === "repeated" && (
            <p className="notice">
              The clocks go back, so this time occurs twice. The timer ends at the first one.
            </p>
          )}
          {isPast && <p className="notice">This deadline has passed. The preview shows the expired state.</p>}
        </fieldset>

        <fieldset>
          <legend>Appearance</legend>
          <div className="row">
            <Field label="Language">
              <select value={form.lang} onChange={(e) => changeLang(e.target.value as Lang)}>
                <option value="en">English</option>
                <option value="de">German</option>
              </select>
            </Field>
            <Field label="Font">
              <select value={form.font} onChange={(e) => onChange({ font: e.target.value as FontName })}>
                {FONTS.map((font) => (
                  <option key={font} value={font}>{font[0]!.toUpperCase() + font.slice(1)}</option>
                ))}
              </select>
            </Field>
            <Field label="Width in pixels" error={errors.width}>
              <input
                type="number" min={MIN_WIDTH} max={MAX_WIDTH} value={form.width}
                onChange={(e) => onChange({ width: e.target.value })}
              />
            </Field>
          </div>
          <div className="row">
            <ColorField label="Background" value={form.bg} error={errors.bg} onChange={(bg) => onChange({ bg })} />
            <ColorField label="Numbers" value={form.fg} error={errors.fg} onChange={(fg) => onChange({ fg })} />
            <ColorField label="Labels" value={form.accent} error={errors.accent} onChange={(accent) => onChange({ accent })} />
          </div>
          <Field
            label="Text after the deadline" error={errors.expired}
            hint={`Up to ${MAX_EXPIRED_LENGTH} characters. Leave it empty to show 00 everywhere.`}
          >
            <input
              type="text" maxLength={MAX_EXPIRED_LENGTH} value={form.expired}
              onChange={(e) => onChange({ expired: e.target.value })}
            />
          </Field>
        </fieldset>
      </form>

      <div className="output">
        <Preview config={config} />
        <section>
          <div className="section-head">
            <h2>HTML for Klaviyo</h2>
            <CopyButton text={snippet} />
          </div>
          <textarea readOnly rows={7} aria-label="HTML snippet" value={snippet} onFocus={(e) => e.target.select()} />
          {isLocal ? (
            <p className="notice">
              This snippet points to your own computer. Open the generator on your deployed site before you copy it into an email.
            </p>
          ) : (
            <p className="hint">In Klaviyo, add an HTML block to your email and paste this code.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Preview({ config }: { config: TimerConfig | null }) {
  const [showExpired, setShowExpired] = useState(false);
  const [run, setRun] = useState(0);
  const [src, setSrc] = useState("");

  const url = config && buildTimerUrl("", showExpired ? { ...config, end: "2000-01-01T00:00:00Z" } : config);

  // Wait for a pause in typing. The extra parameter forces a new request, the endpoint ignores it.
  useEffect(() => {
    if (!url) return;
    const timer = setTimeout(() => setSrc(`${url}&preview=${Date.now()}`), 300);
    return () => clearTimeout(timer);
  }, [url, run]);

  // The GIF stops after its last frame, so load a fresh one to keep the preview live.
  useEffect(() => {
    const timer = setInterval(() => setRun((n) => n + 1), FRAME_COUNT * 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <section>
      <div className="section-head">
        <h2>Preview</h2>
        <label className="toggle">
          <input type="checkbox" checked={showExpired} onChange={(e) => setShowExpired(e.target.checked)} />
          Show after the deadline
        </label>
      </div>
      <div className="preview">
        {/* A plain img element, exactly as in the email. */}
        {src && <img src={src} width={config?.width} alt="Preview of the countdown timer" />}
      </div>
      {!config && <p className="notice">Fix the marked fields to update the preview.</p>}
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => setStatus("idle"), [text]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <button type="button" className="primary" disabled={!text} onClick={copy} aria-live="polite">
      {status === "copied" ? "Copied" : status === "failed" ? "Select the code and copy it" : "Copy HTML"}
    </button>
  );
}
