"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Design, Timer } from "@/lib/records";
import { cellBackground, snippetFor } from "@/lib/snippet";
import {
  cleanText, MAX_EXPIRED_LENGTH, parseDraft, TEXT_HELP, type StyleDraft,
} from "@/lib/style";
import { MAX_DAYS, zonedToIso } from "@/lib/time";
import { normalizeLink, usableEnd } from "@/lib/timer";
import {
  applyDesign, dateInZone, EXAMPLES, hasOwnLook, newTimerDraft, savedTimerDraft, timeZones, translateExpired, type TimerDraft,
} from "@/lib/timer-draft";
import { messageOf, send } from "./api";
import { ConfirmDialog } from "./confirm-dialog";
import { DesignPicker } from "./design-picker";
import { Field } from "./fields";
import { Preview } from "./preview";
import { SnippetBox } from "./snippet-box";
import { ContentFields, LookFields } from "./style-fields";

interface Props {
  origin: string;
  isPlaceholder: boolean;
  /** The designs to choose from. Without storage there are none, and nothing can be saved. */
  designs?: Design[];
  /** Set to start a new timer with this design and skip the first step. */
  designId?: string;
  /** Set to edit a saved timer. */
  timer?: Timer;
}

function validate(draft: TimerDraft) {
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
  const [draft, setDraft] = useState<TimerDraft | null>(null);
  useEffect(() => {
    const { designs = [], designId, timer } = props;
    setDraft(timer ? savedTimerDraft(timer, designs) : newTimerDraft(designs.find(({ id }) => id === designId)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!draft) return <p className="hint">Loading the form.</p>;
  return <Form {...props} draft={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />;
}

function Form({ origin, isPlaceholder, designs, timer, draft, onChange }: Props & {
  draft: TimerDraft; onChange: (patch: Partial<TimerDraft>) => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "saved" } | { kind: "error"; text: string }>({ kind: "idle" });
  const [saved, setSaved] = useState(timer);
  const [recopy, setRecopy] = useState<string[]>([]);
  const canSave = designs !== undefined;
  const [isChoosing, setIsChoosing] = useState(canSave && !draft.designId);
  const [pending, setPending] = useState<Design | null>(null);
  const design = designs?.find(({ id }) => id === draft.designId);
  const ownLook = canSave && hasOwnLook(draft, designs);

  // Both steps replace each other, so move the focus and start at the top.
  const heading = useRef<HTMLHeadingElement>(null);
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [isChoosing]);

  const { zoned, errors, invalid, values } = validate(draft);
  const isPast = zoned !== null && zoned.epochMs <= Date.now();
  const isDirty =
    saved !== undefined &&
    (!values || JSON.stringify([draft.name.trim(), ...Object.values(values)]) !==
      JSON.stringify([saved.name, saved.end, saved.timeZone, saved.style, saved.expired, saved.link]));

  const zones = useMemo(() => timeZones(timer?.timeZone), [timer?.timeZone]);

  const update = (patch: Partial<TimerDraft>) => {
    setStatus({ kind: "idle" });
    onChange(patch);
  };
  const changeStyle = (patch: Partial<StyleDraft>) => {
    const expired = patch.lang ? translateExpired(draft.expired, draft.style.lang, patch.lang) : draft.expired;
    update({ style: { ...draft.style, ...patch }, expired });
  };

  const takeDesign = (next: Design) => {
    update(applyDesign(draft, next, designs!, timer !== undefined));
    setPending(null);
    setIsChoosing(false);
  };
  const chooseDesign = (next: Design) => (ownLook ? setPending(next) : takeDesign(next));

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

  const snippet = saved ? snippetFor(origin, saved) : "";
  const snippetNotice =
    !canSave ? "Emails can only show saved timers. Connect storage to get the code. The Setup page explains how."
    : !saved ? "Save the timer first, so that later changes also reach emails you have already sent."
    : isDirty ? "Save your changes to get the updated code."
    : !snippet ? "Fix the marked fields to get the code."
    : undefined;

  if (isChoosing) {
    return (
      <section>
        <div className="step-head">
          <div>
            {!timer && <p className="step">Step 1 of 2</p>}
            <h2 ref={heading} tabIndex={-1}>{draft.designId ? "Change design" : "Choose a design"}</h2>
          </div>
          {draft.designId && <button type="button" onClick={() => setIsChoosing(false)}>Keep current design</button>}
        </div>
        {draft.designId && (
          <p className="hint">
            {timer
              ? "The new look applies to this timer only. Its deadline, name, labels, text and link stay, and so does its place in your list."
              : "Your deadline, name, labels, text and link stay as they are."}
          </p>
        )}
        <DesignPicker designs={designs!} currentId={draft.designId} onChoose={chooseDesign} />
        {pending && (
          <ConfirmDialog
            title="Replace your changes?"
            text={`You changed the appearance of this timer. The design "${pending.name}" replaces these changes.`}
            confirmLabel="Use this design" cancelLabel="Keep my changes"
            onConfirm={() => takeDesign(pending)} onClose={() => setPending(null)}
          />
        )}
      </section>
    );
  }

  return (
    <>
      {canSave && (
        <div className="design-bar">
          <div>
            {!timer && <p className="step">Step 2 of 2</p>}
            <h2 ref={heading} tabIndex={-1}>{design ? `Design: ${design.name}` : "Timer"}</h2>
            {ownLook && <p className="hint">With changes for this timer</p>}
          </div>
          <button type="button" onClick={() => setIsChoosing(true)}>Change design</button>
        </div>
      )}
      <form className="layout" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div>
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
          </fieldset>

          {canSave && (
            <fieldset>
              <legend>Name</legend>
              <Field label="Name of this timer" hint="Only you see this name.">
                <input type="text" required maxLength={80} value={draft.name} onChange={(e) => update({ name: e.target.value })} />
              </Field>
            </fieldset>
          )}

          <ContentFields draft={draft.style} invalid={invalid} onChange={changeStyle} />

          <fieldset>
            <legend>Text and link</legend>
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

          {canSave ? (
            <details open={invalid.length > 0 || undefined}>
              <summary>Appearance of this timer</summary>
              <p className="hint">These values come from the design. Changes here apply to this timer only.</p>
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
                <Link className="button" href={`/designs/${timer?.designId ?? draft.designId}`}>Back to timers</Link>
                {status.kind === "saved" && <span role="status">Saved</span>}
              </div>
              {status.kind === "error" && <p className="error" role="alert">{status.text}</p>}
              {recopy.length > 0 && (
                <p className="notice" role="status">
                  You changed the {recopy.join(" and ")} of this timer, so copy the HTML again and replace the block in Klaviyo.
                </p>
              )}
              {saved && (
                <p className="hint">Changes also apply to emails you have already sent, within seconds after you save.</p>
              )}
            </section>
          )}
          <SnippetBox snippet={snippet} isPlaceholder={isPlaceholder} notice={snippetNotice} />
        </div>
      </form>
    </>
  );
}
