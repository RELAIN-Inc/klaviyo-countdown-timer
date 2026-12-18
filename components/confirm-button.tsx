"use client";

import { useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";

/** A delete button that asks first. */
export function ConfirmButton({ title, text, onConfirm }: {
  title: string; text: string; onConfirm: () => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>Delete</button>
      {isOpen && (
        <ConfirmDialog
          title={title} text={text} confirmLabel="Delete" cancelLabel="Keep it"
          onConfirm={onConfirm} onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
