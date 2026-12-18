"use client";

import { useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/limits";
import { messageOf, send } from "./api";
import { Field } from "./fields";

const EMPTY = { current: "", next: "", repeated: "" };

export function PasswordForm() {
  const [values, setValues] = useState(EMPTY);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "saved" } | { kind: "error"; text: string }>({ kind: "idle" });

  const tooShort = values.next !== "" && values.next.length < MIN_PASSWORD_LENGTH;
  const different = values.repeated !== "" && values.next !== values.repeated;
  const isComplete = values.current && values.next && values.repeated && !tooShort && !different;

  const save = async () => {
    setStatus({ kind: "busy" });
    try {
      await send("PUT", "/api/password", values);
      setValues(EMPTY);
      setStatus({ kind: "saved" });
    } catch (error) {
      setStatus({ kind: "error", text: messageOf(error) });
    }
  };
  const input = (key: keyof typeof EMPTY) => (
    <input
      type="password" required autoComplete={key === "current" ? "current-password" : "new-password"} value={values[key]}
      onChange={(e) => {
        setStatus({ kind: "idle" });
        setValues({ ...values, [key]: e.target.value });
      }}
    />
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (isComplete) void save(); }}>
      <fieldset>
        <legend>Change password</legend>
        <Field label="Current password">{input("current")}</Field>
        <Field
          label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          error={tooShort && `Use at least ${MIN_PASSWORD_LENGTH} characters.`}
        >
          {input("next")}
        </Field>
        <Field label="Repeat the new password" error={different && "The two new passwords do not match."}>{input("repeated")}</Field>
        <div className="actions">
          <button type="submit" className="primary" disabled={!isComplete || status.kind === "busy"}>Change password</button>
          {status.kind === "saved" && <span role="status">Password changed. All other devices are logged out.</span>}
        </div>
        {status.kind === "error" && <p className="error" role="alert">{status.text}</p>}
      </fieldset>
      <p className="hint">
        Changing the password logs out all other devices. The ADMIN_PASSWORD from your Vercel project keeps working as an
        emergency access in case you forget your own password, so keep it in your password manager.
      </p>
    </form>
  );
}
