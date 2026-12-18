import { TimerEditor } from "@/components/timer-editor";
import { currentOrigin, requireLogin } from "@/lib/server";
import { storeKind } from "@/lib/store";

export default async function QuickTimerPage() {
  await requireLogin();
  return (
    <>
      <header>
        <h1>Quick timer</h1>
        <p>
          Set a deadline, check the preview, then copy the HTML into your email.
          {storeKind() !== "none" && " A quick timer is not saved and cannot be changed later."}
        </p>
      </header>
      <TimerEditor {...await currentOrigin()} />
    </>
  );
}
