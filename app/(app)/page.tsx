import Link from "next/link";
import { TimerEditor } from "@/components/timer-editor";
import { listDesigns } from "@/lib/records";
import { currentOrigin, requireLogin } from "@/lib/server";
import { getStore } from "@/lib/store";

/** With storage, every timer is saved, because only a saved timer can be changed after sending. */
export default async function StartPage() {
  await requireLogin();
  const store = await getStore();
  const designs = store ? await listDesigns(store) : undefined;
  return (
    <>
      <header>
        <h1>{designs ? "New timer" : "Quick timer"}</h1>
        <p>
          {designs
            ? "First choose a design. Then set the deadline and save the timer to get its code."
            : "Try out a deadline and a look in the preview. To get code for your emails, connect storage first. The Setup page explains how."}
        </p>
      </header>
      {designs?.length === 0 ? (
        <div className="empty">
          <p>You have no design yet. A design holds the fonts, colors and layout of a brand.</p>
          <Link className="button primary" href="/designs/new">Create design</Link>
        </div>
      ) : (
        <TimerEditor {...await currentOrigin()} designs={designs} />
      )}
    </>
  );
}
