"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Design } from "@/lib/records";
import { DEFAULT_STYLE, parseDraft, toDraft, type StyleDraft } from "@/lib/style";
import { messageOf, send } from "./api";
import { Field } from "./fields";
import { Preview } from "./preview";
import { ContentFields, LookFields } from "./style-fields";

export function DesignEditor({ design }: { design?: Design }) {
  const router = useRouter();
  const [name, setName] = useState(design?.name ?? "");
  const [draft, setDraft] = useState<StyleDraft>(() => toDraft(design?.style ?? DEFAULT_STYLE));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sampleEnd, setSampleEnd] = useState("");
  useEffect(() => setSampleEnd(new Date(Date.now() + 3.5 * 86_400_000).toISOString()), []);

  const { style, adjusted } = parseDraft(draft);
  const isValid = adjusted.length === 0;
  const change = (patch: Partial<StyleDraft>) => setDraft({ ...draft, ...patch });

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const saved = design
        ? await send<Design>("PUT", `/api/designs/${design.id}`, { name, style })
        : await send<Design>("POST", "/api/designs", { name, style });
      router.push(`/designs/${saved.id}`);
      router.refresh();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };

  return (
    <form className="layout" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div>
        <fieldset>
          <legend>Name</legend>
          <Field label="Name of this design" hint="For example the name of the brand.">
            <input type="text" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </fieldset>
        <LookFields draft={draft} invalid={adjusted} onChange={change} />
        <ContentFields draft={draft} invalid={adjusted} onChange={change} />
      </div>
      <div className="output">
        <Preview timer={isValid && sampleEnd ? { end: sampleEnd, style, expired: style.lang === "de" ? "Die Zeit ist abgelaufen" : "Time is up" } : null} />
        <section>
          <div className="actions">
            <button type="submit" className="primary" disabled={!isValid || !name.trim() || busy}>
              {design ? "Save changes" : "Save design"}
            </button>
            <Link className="button" href={design ? `/designs/${design.id}` : "/designs"}>Cancel</Link>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {design && <p className="hint">Changes apply to new timers only. Existing timers keep their look.</p>}
        </section>
      </div>
    </form>
  );
}
