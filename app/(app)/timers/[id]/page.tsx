import { notFound } from "next/navigation";
import { TimerEditor } from "@/components/timer-editor";
import { getTimer, listDesigns } from "@/lib/records";
import { currentOrigin, requireStore } from "@/lib/server";

export default async function EditTimerPage({ params }: { params: Promise<{ id: string }> }) {
  const store = await requireStore();
  const [timer, designs] = await Promise.all([getTimer(store, (await params).id), listDesigns(store)]);
  if (!timer) notFound();
  return (
    <>
      <header>
        <h1>{timer.name}</h1>
        {timer.archived && <p>This timer is archived. It keeps working in emails.</p>}
      </header>
      <TimerEditor key={timer.id} {...await currentOrigin()} designs={designs} timer={timer} />
    </>
  );
}
