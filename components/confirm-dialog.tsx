"use client";

import { useEffect, useRef, useState } from "react";
import { messageOf } from "./api";

/** Asks before something is lost. Mount it to open it. */
export function ConfirmDialog({ title, text, confirmLabel, cancelLabel, onConfirm, onClose }: {
  title: string; text: string; confirmLabel: string; cancelLabel: string;
  onConfirm: () => void | Promise<void>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  // Closing the dialog itself also returns the focus to where it was.
  const close = () => dialog.current?.close();
  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      close();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };
  return (
    <dialog ref={dialog} aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      <p>{text}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" autoFocus onClick={close}>{cancelLabel}</button>
        <button type="button" className="primary" disabled={busy} onClick={confirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
