"use client";

import { useRef, useState } from "react";
import { messageOf } from "./api";

/** A delete button that asks first. */
export function ConfirmButton({ title, text, onConfirm }: {
  title: string; text: string; onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      dialog.current?.close();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="danger" onClick={() => dialog.current?.showModal()}>Delete</button>
      <dialog ref={dialog} aria-label={title} onClose={() => setError("")}>
        <h2>{title}</h2>
        <p>{text}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>Keep it</button>
          <button type="button" className="danger solid" disabled={busy} onClick={confirm}>Delete</button>
        </div>
      </dialog>
    </>
  );
}
