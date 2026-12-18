"use client";

import { useId, type ReactNode } from "react";
import { normalizeHex } from "@/lib/style";

export function Field({ label, error, hint, children }: {
  label: string; error?: string | false; hint?: string; children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="error" role="alert">{error}</span> : hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Checkbox({ label, checked, onChange }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function ColorField({ label, value, error, onChange }: {
  label: string; value: string; error?: string | false; onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      <span className="color">
        <input
          type="color" aria-label={`${label}, color picker`}
          value={`#${normalizeHex(value) ?? "000000"}`} onChange={(e) => onChange(e.target.value.slice(1))}
        />
        <input id={id} type="text" spellCheck={false} maxLength={7} value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  );
}
