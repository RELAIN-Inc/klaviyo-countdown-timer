"use client";

import { useState } from "react";
import { messageOf, send } from "@/components/api";
import { Field } from "@/components/fields";

export function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const login = async () => {
    setBusy(true);
    setError("");
    try {
      await send("POST", "/api/login", { password });
      window.location.assign("/");
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void login(); }}>
      <Field label="Password" error={error} hint="Your own password, or ADMIN_PASSWORD from Vercel.">
        <input
          type="password" autoComplete="current-password" required autoFocus
          value={password} onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <button type="submit" className="primary" disabled={busy || !password}>Log in</button>
    </form>
  );
}
