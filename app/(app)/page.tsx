import { redirect } from "next/navigation";
import { TimerEditor } from "@/components/timer-editor";
import { listDesigns } from "@/lib/records";
import { currentOrigin, requireLogin } from "@/lib/server";
import { getStore } from "@/lib/store";

/** With storage, every timer is saved, because only a saved timer can be changed after sending. */
export default async function StartPage() {
  await requireLogin();
  const store = await getStore();
  const designs = store ? await listDesigns(store) : undefined;
  // Timers belong to a design. This page explains how to create the first one.
  if (designs?.length === 0) redirect("/designs");
  return (
    <>
      <header>
        <h1>{designs ? "New timer" : "Quick timer"}</h1>
        <p>
          {designs
            ? "Choose a design, set a deadline and save the timer to get its code."
            : "Set a deadline, check the preview, then copy the HTML into your email."}
        </p>
      </header>
      <TimerEditor {...await currentOrigin()} designs={designs} />
    </>
  );
}
