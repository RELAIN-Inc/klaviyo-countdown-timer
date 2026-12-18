"use client";

import { useEffect, useState } from "react";
import { FRAME_COUNT } from "@/lib/time";
import { DARK_BACKGROUND } from "@/lib/style";
import { buildTimerUrl, type TimerUrlOptions } from "@/lib/timer";
import { Checkbox } from "./fields";

/** Shows the GIF as the endpoint renders it. Pass null while the form has errors. */
export function Preview({ timer }: { timer: TimerUrlOptions | null }) {
  const [showExpired, setShowExpired] = useState(false);
  const [run, setRun] = useState(0);
  const [image, setImage] = useState<{ src: string; width: number }>();

  const url = timer && buildTimerUrl("", showExpired ? { ...timer, end: "2000-01-01T00:00:00Z" } : timer);
  const style = timer?.style;
  const width = style?.width;
  // Shows the timer on the color it will have around it in the email.
  const background = style && `#${!style.transparent ? style.bg : style.edges === "smooth" ? style.emailBg : "ffffff"}`;

  // Wait for a pause in typing. The extra parameter forces a new request, the endpoint ignores it.
  useEffect(() => {
    if (!url || !width) return;
    const timeout = setTimeout(() => setImage({ src: `${url}&preview=${Date.now()}`, width }), 300);
    return () => clearTimeout(timeout);
  }, [url, width, run]);

  // The GIF stops after its last frame, so load a fresh one to keep the preview live.
  useEffect(() => {
    const interval = setInterval(() => setRun((n) => n + 1), FRAME_COUNT * 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <section>
      <div className="section-head">
        <h2>Preview</h2>
        <Checkbox label="Show after the deadline" checked={showExpired} onChange={setShowExpired} />
      </div>
      <div className="preview" style={{ background }}>
        {image && <img src={image.src} width={image.width} alt="Preview of the countdown timer" />}
      </div>
      {style?.transparent && (
        <>
          <p className="hint preview-label">In dark mode, if the app turns the email dark</p>
          <div className="preview" style={{ background: `#${DARK_BACKGROUND}` }}>
            {image && <img src={image.src} width={image.width} alt="Preview in dark mode" />}
          </div>
        </>
      )}
      {!timer && <p className="notice">Fix the marked fields to update the preview.</p>}
    </section>
  );
}
