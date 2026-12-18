"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Design } from "@/lib/records";
import { thumbBackground } from "@/lib/style";
import { buildTimerUrl } from "@/lib/timer";
import { copyName, messageOf, send } from "./api";
import { ConfirmButton } from "./confirm-button";

export function DesignList({ designs, sampleEnd }: { designs: Design[]; sampleEnd: string }) {
  const router = useRouter();
  const [error, setError] = useState("");

  const duplicate = async ({ name, style }: Design) => {
    setError("");
    try {
      const copy = await send<Design>("POST", "/api/designs", { name: copyName(name), style });
      router.push(`/designs/${copy.id}/edit`);
      router.refresh();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };

  if (designs.length === 0) {
    return (
      <div className="empty">
        <p>A design holds the fonts, colors and layout of a brand. Create one, then add timers to it.</p>
        <Link className="button primary" href="/designs/new">Create design</Link>
      </div>
    );
  }
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="list">
        {designs.map((design) => (
          <li key={design.id}>
            <Link className="thumb" href={`/designs/${design.id}`} aria-label={`Timers for ${design.name}`} style={{ background: thumbBackground(design.style) }}>
              <img src={buildTimerUrl("", { end: sampleEnd, style: design.style, expired: "" })} width={240} alt="" />
            </Link>
            <div className="info"><Link href={`/designs/${design.id}`}><strong>{design.name}</strong></Link></div>
            <div className="actions">
              <Link className="button" href={`/designs/${design.id}`}>Timers</Link>
              <Link className="button" href={`/designs/${design.id}/edit`}>Edit</Link>
              <button type="button" onClick={() => duplicate(design)}>Duplicate</button>
              <ConfirmButton
                title={`Delete the design "${design.name}"?`}
                text="This cannot be undone. A design can only be deleted once it has no timers."
                onConfirm={async () => {
                  await send("DELETE", `/api/designs/${design.id}`);
                  router.refresh();
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
