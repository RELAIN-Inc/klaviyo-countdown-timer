"use client";

import { useEffect, useState } from "react";
import type { Design } from "@/lib/records";
import { thumbBackground } from "@/lib/style";
import { buildTimerUrl } from "@/lib/timer";

/** Shows every design as a card with a small preview. */
export function DesignPicker({ designs, currentId, onChoose }: {
  designs: Design[]; currentId: string; onChoose: (design: Design) => void;
}) {
  const [end, setEnd] = useState("");
  useEffect(() => setEnd(new Date(Date.now() + 3.5 * 86_400_000).toISOString()), []);
  return (
    <ul className="design-cards">
      {designs.map((design) => (
        <li key={design.id}>
          <button type="button" className="design-card" onClick={() => onChoose(design)}>
            <span className="design-thumb" style={{ background: thumbBackground(design.style) }}>
              {end && <img src={buildTimerUrl("", { end, style: design.style, expired: "" })} width={280} alt="" />}
            </span>
            <span className="design-name">{design.name}</span>
            {design.id === currentId && <span className="badge">Current</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
