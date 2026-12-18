"use client";

import { useEffect, useState } from "react";
import type { SetupCheck } from "@/lib/setup";
import { CheckItem } from "./check-item";

const title = "Test timer";

const PROTECTED =
  "In Vercel, open your project, go to Settings and Deployment Protection, and make sure that your public address does not require a login.";
const NOT_RENDERED = "The test timer could not be created. Log in again, then reload this page.";

/**
 * Renders a test timer with the login of this page. Then asks for it without cookies, just like
 * an email client, so a login that Vercel requires in front of this app is noticed.
 */
export function TestGif() {
  const [image, setImage] = useState("");
  const [check, setCheck] = useState<SetupCheck>({
    code: "TEST_GIF_CHECKING", title, ok: false, text: "Loading a test timer.",
  });

  useEffect(() => {
    let address = "";
    const load = async () => {
      const end = new Date(Date.now() + 2 * 86_400_000).toISOString();
      const url = `/api/timer.gif?end=${encodeURIComponent(end)}&width=300&scale=2`;
      const anonymous = await fetch(url, { credentials: "omit", cache: "no-store" }).catch(() => null);
      // This app refuses the request, but its header shows that it was reached.
      if (!anonymous?.headers.has("X-Timer-Source")) throw new Error(PROTECTED);
      const response = await fetch(url, { cache: "no-store" });
      const data = await response.blob();
      // The fallback for a failed render is a single pixel, so a real timer has to be larger.
      if (!response.ok || (await data.slice(0, 3).text()) !== "GIF" || data.size < 1000) throw new Error(NOT_RENDERED);
      address = URL.createObjectURL(data);
      setImage(address);
      setCheck({ code: "TEST_GIF_OK", title, ok: true, text: "A test timer was created, and emails can reach the image address without a Vercel login." });
    };
    load().catch((error: Error) =>
      setCheck({
        code: "TEST_GIF_FAILED", title, ok: false,
        text: error.message === PROTECTED ? PROTECTED : NOT_RENDERED,
      }),
    );
    return () => URL.revokeObjectURL(address);
  }, []);

  return <CheckItem check={check}>{image && <img src={image} width={300} alt="Test timer" />}</CheckItem>;
}
