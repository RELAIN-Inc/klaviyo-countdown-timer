"use client";

import { useEffect, useState } from "react";
import type { SetupCheck } from "@/lib/setup";
import { CheckItem } from "./check-item";

const title = "Test timer";

/** Loads a GIF without cookies, just like an email client, so a required login is noticed. */
export function TestGif() {
  const [image, setImage] = useState("");
  const [check, setCheck] = useState<SetupCheck>({
    code: "TEST_GIF_CHECKING", title, ok: false, text: "Loading a test timer.",
  });

  useEffect(() => {
    let address = "";
    const load = async () => {
      const end = new Date(Date.now() + 2 * 86_400_000).toISOString();
      const response = await fetch(`/api/timer.gif?end=${encodeURIComponent(end)}&width=300&scale=2`, {
        credentials: "omit", cache: "no-store",
      });
      const data = await response.blob();
      // The fallback for a failed render is a single pixel, so a real timer has to be larger.
      if (!response.ok || (await data.slice(0, 3).text()) !== "GIF" || data.size < 1000) throw new Error();
      address = URL.createObjectURL(data);
      setImage(address);
      setCheck({ code: "TEST_GIF_OK", title, ok: true, text: "The timer image loads without a login, as it has to in emails." });
    };
    load().catch(() =>
      setCheck({
        code: "TEST_GIF_FAILED", title, ok: false,
        text: "In Vercel, open your project, go to Settings and Deployment Protection, and make sure that your public address does not require a login.",
      }),
    );
    return () => URL.revokeObjectURL(address);
  }, []);

  return <CheckItem check={check}>{image && <img src={image} width={300} alt="Test timer" />}</CheckItem>;
}
