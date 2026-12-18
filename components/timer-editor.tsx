"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Design, Timer } from "@/lib/records";
import { cellBackground, snippetFor } from "@/lib/snippet";
import {
  cleanText, MAX_EXPIRED_LENGTH, NEW_STYLE, parseDraft, TEXT_HELP, toDraft, type Style, type StyleDraft,
} from "@/lib/style";
import { MAX_DAYS, zonedToIso } from "@/lib/time";
import { normalizeLink, usableEnd } from "@/lib/timer";
import { messageOf, send } from "./api";
import { Field } from "./fields";
import { Preview } from "./preview";
import { SnippetBox } from "./snippet-box";
import { ContentFields, LookFields } from "./style-fields";

const DEFAULT_ZONE = "Europe/Berlin";

const EXAMPLES: { name: string; days: number; time: string; expired: Record<string, string> }[] = [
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

interface Draft {
  designId: string;
  name: string;
  date: string;
  time: string;
  timeZone: string;
  expired: string;
  link: string;
  style: StyleDraft;
}

interface Props {
  origin: string;
  isPlaceholder: boolean;
  /** Set to create a timer that is saved under one of these designs. */
  designs?: Design[];
  /** Set to edit a saved timer. */
  timer?: Timer;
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

function initialDraft({ designs, timer }: Props): Draft {
  if (timer) {
    return {
      designId: timer.designId, name: timer.name, date: timer.end.slice(0, 10), time: timer.end.slice(11, 16), timeZone: timer.timeZone,
      expired: timer.expired, link: timer.link, style: toDraft(timer.style),
    };
  }
  const design = designs?.[0];
  const style = design?.style ?? NEW_STYLE;
  const example = EXAMPLES[0]!;
  return {
    designId: design?.id ?? "", name: "", date: dateInZone(example.days, DEFAULT_ZONE), time: example.time, timeZone: DEFAULT_ZONE,
    expired: example.expired[style.lang]!, link: "", style: toDraft(style),
  };
}

function validate(draft: Draft) {
  const zoned = draft.date && draft.time ? zonedToIso(draft.date, draft.time, draft.timeZone) : null;
  const { style, adjusted } = parseDraft(draft.style);
  const expired = cleanText(draft.expired, MAX_EXPIRED_LENGTH);
  const link = normalizeLink(draft.link);
  const errors = {
    date: !zoned
      ? "Enter a date and a time."
      : usableEnd(zoned.iso, Date.now()) === null && `Choose a date within the next ${MAX_DAYS} days.`,
    expired: expired !== draft.expired.trim().replace(/\s+/g, " ") && TEXT_HELP,
    link: link === null && "Enter a full address that starts with https://.",
  };
  const isValid = zoned && link !== null && adjusted.length === 0 && !Object.values(errors).some(Boolean);
  const values = isValid ? { end: zoned.iso, timeZone: draft.timeZone, style, expired, link } : null;
  return { zoned, errors, invalid: adjusted, values };
}

export function TimerEditor(props: Props) {
  // Dates depend on the visitor's clock, so the form is created in the browser.
  const [draft, setDraft] = useState<Draft | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(initialDraft(props)), []);
  if (!draft) return <p className="hint">Loading the form.</p>;
  return <Form {...props} draft={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />;
}

function Form({ origin, isPlaceholder, designs, timer, draft, onChange }: Props & {
  draft: Draft; onChange: (patch: Partial<Draft>) => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "saved" } | { kind: "error"; text: string }>({ kind: "idle" });
  const [saved, setSaved] = useState(timer);
  const [recopy, setRecopy] = useState<string[]>([]);
  const canSave = designs !== undefined || timer !== undefined;

  const { zoned, errors, invalid, values } = validate(draft);
  const isPast = zoned !== null && zoned.epochMs <= Date.now();
  const isDirty =
    saved !== undefined &&
    (!values || JSON.stringify([draft.name.trim(), ...Object.values(values)]) !==
      JSON.stringify([saved.name, saved.end, saved.timeZone, saved.style, saved.expired, saved.link]));

  const zones = useMemo(() => [...new Set([DEFAULT_ZONE, "UTC", ...Intl.supportedValuesOf("timeZone")])], []);

  const update = (patch: Partial<Draft>) => {
    setStatus({ kind: "idle" });
    onChange(patch);
  };
  const changeStyle = (patch: Partial<StyleDraft>) => {
    // Translate the closing text only while it still matches an example.
    const example = EXAMPLES.find((item) => item.expired[draft.style.lang] === draft.expired);
    update({
      style: { ...draft.style, ...patch },
      ...(patch.lang && example && { expired: example.expired[patch.lang] }),
    });
  };

  const chooseDesign = (id: string) => {
    const { style } = designs!.find((design) => design.id === id)!;
    const example = EXAMPLES.find((item) => item.expired[draft.style.lang] === draft.expired);
    update({ designId: id, style: toDraft(style), ...(example && { expired: example.expired[style.lang] }) });
  };

  const save = async () => {
    if (!values) return;
    setStatus({ kind: "busy" });
    try {
      if (saved) {
        const body = { name: draft.name, ...values, archived: saved.archived };
        const result = await send<Timer & { sizeChanged: boolean }>("PUT", `/api/timers/${saved.id}`, body);
        // These parts are in the HTML of the email. Everything else is in the image.
        const changed = [
          result.sizeChanged && "size",
          cellBackground(result.style) !== cellBackground(saved.style) && "background",
          result.link !== saved.link && "link",
        ].filter((reason) => reason !== false);
        setRecopy((earlier) => [...new Set([...earlier, ...changed])]);
        setSaved(result);
        setStatus({ kind: "saved" });
        router.refresh();
      } else {
        const created = await send<Timer>("POST", "/api/timers", { designId: draft.designId, name: draft.name, ...values });
        router.push(`/timers/${created.id}`);
        router.refresh();
      }
    } catch (error) {
      setStatus({ kind: "error", text: messageOf(error) });
    }
  };

  const snippet = saved ? snippetFor(origin, saved) : values && !canSave ? snippetFor(origin, values) : "";
  const snippetNotice =
    canSave && !saved ? "Save the timer first, so that later changes also reach emails you have already sent."
    : isDirty ? "Save your changes to get the updated code."
    : !snippet ? "Fix the marked fields to get the code."
    : undefined;

  return (
    <form className="layout" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div>
        {canSave && (
          <fieldset>
            <legend>{designs && designs.length > 1 ? "Design and name" : "Name"}</legend>
            {designs && designs.length > 1 && (
              <Field label="Design" hint="The timer gets its own copy of this look.">
                <select value={draft.designId} onChange={(e) => chooseDesign(e.target.value)}>
                  {designs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Name of this timer" hint="Only you see this name.">
              <input type="text" required maxLength={80} value={draft.name} onChange={(e) => update({ name: e.target.value })} />
            </Field>
          </fieldset>
        )}

        {!timer && (
          <fieldset>
            <legend>Start from an example</legend>
            <div className="examples">
              {EXAMPLES.map((example) => (
                <button
                  key={example.name} type="button"
                  onClick={() => update({
                    date: dateInZone(example.days, draft.timeZone),
                    time: example.time,
                    expired: example.expired[draft.style.lang],
                  })}
                >
                  {example.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend>Deadline</legend>
          <div className="row">
            <Field label="Date" error={errors.date}>
              <input type="date" value={draft.date} onChange={(e) => update({ date: e.target.value })} />
            </Field>
            <Field label="Time">
              <input type="time" value={draft.time} onChange={(e) => update({ time: e.target.value })} />
            </Field>
          </div>
          <Field label="Time zone">
            <select value={draft.timeZone} onChange={(e) => update({ timeZone: e.target.value })}>
              {zones.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>)}
            </select>
          </Field>
          {zoned?.kind === "skipped" && (
            <p className="notice">
              The clocks go forward at this time, so it does not exist. The timer ends at {zoned.iso.slice(11, 16)} instead.
            </p>
          )}
          {zoned?.kind === "repeated" && (
            <p className="notice">The clocks go back, so this time occurs twice. The timer ends at the first one.</p>
          )}
          {isPast && <p className="notice">This deadline has passed. The preview shows how the timer looks now.</p>}
          <Field
            label="Text after the deadline" error={errors.expired}
            hint={`Up to ${MAX_EXPIRED_LENGTH} characters. Leave it empty to show 00 everywhere.`}
          >
            <input
              type="text" maxLength={MAX_EXPIRED_LENGTH} value={draft.expired}
              onChange={(e) => update({ expired: e.target.value })}
            />
          </Field>
          <Field label="Link when someone clicks the timer" error={errors.link} hint="Optional.">
            <input type="url" placeholder="https://" value={draft.link} onChange={(e) => update({ link: e.target.value })} />
          </Field>
        </fieldset>

        <ContentFields draft={draft.style} invalid={invalid} onChange={changeStyle} />
        {canSave ? (
          <details open={invalid.length > 0 || undefined}>
            <summary>Appearance of this timer</summary>
            <p className="hint">Copied from the design. Changes here apply to this timer only.</p>
            <LookFields draft={draft.style} invalid={invalid} onChange={changeStyle} />
          </details>
        ) : (
          <LookFields draft={draft.style} invalid={invalid} onChange={changeStyle} />
        )}
      </div>

      <div className="output">
        <Preview timer={values} />
        {canSave && (
          <section>
            <div className="actions">
              <button type="submit" className="primary" disabled={!values || !draft.name.trim() || status.kind === "busy" || (saved && !isDirty)}>
                {saved ? "Save changes" : "Save timer"}
              </button>
              <Link className="button" href={`/designs/${draft.designId}`}>Back to timers</Link>
              {status.kind === "saved" && <span role="status">Saved</span>}
            </div>
            {status.kind === "error" && <p className="error" role="alert">{status.text}</p>}
            {recopy.length > 0 && (
              <p className="notice" role="status">
                You changed the {recopy.join(" and ")} of this timer, so copy the HTML again and replace the block in Klaviyo.
              </p>
            )}
            {saved && (
              <p className="hint">Changes also apply to emails you have already sent, within about 10 seconds after you save.</p>
            )}
          </section>
        )}
        <SnippetBox snippet={snippet} isPlaceholder={isPlaceholder} notice={snippetNotice} />
      </div>
    </form>
  );
}
