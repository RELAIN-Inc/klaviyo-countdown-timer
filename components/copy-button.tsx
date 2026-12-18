"use client";

import { useEffect, useState } from "react";

export function CopyButton({ text, primary = false }: { text: string; primary?: boolean }) {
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
    <button type="button" className={primary ? "primary" : undefined} disabled={!text} onClick={copy} aria-live="polite">
      {status === "copied" ? "Copied" : status === "failed" ? "Copying failed" : "Copy HTML"}
    </button>
  );
}
