"use client";

import { CopyButton } from "./copy-button";

export function SnippetBox({ snippet, isPlaceholder, notice }: {
  snippet: string; isPlaceholder: boolean; notice?: string;
}) {
  return (
    <section>
      <div className="section-head">
        <h2>HTML for Klaviyo</h2>
        <CopyButton text={notice ? "" : snippet} primary />
      </div>
      {notice ? (
        <p className="notice">{notice}</p>
      ) : (
        <>
          <p className="hint">In Klaviyo, add an HTML block to your email and paste the code as plain text.</p>
          <textarea readOnly rows={12} aria-label="HTML for Klaviyo" value={snippet} onFocus={(e) => e.target.select()} />
          {isPlaceholder && (
            <p className="notice">
              You are on a local copy, so the code contains a placeholder address. Copy the code from your published site instead.
            </p>
          )}
        </>
      )}
    </section>
  );
}
