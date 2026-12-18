import { notFound } from "next/navigation";
import { TimerEditor } from "@/components/timer-editor";
import { getTimer } from "@/lib/records";
import { currentOrigin, requireStore } from "@/lib/server";

export default async function EditTimerPage({ params }: { params: Promise<{ id: string }> }) {
  const timer = await getTimer(await requireStore(), (await params).id);
  if (!timer) notFound();
  return (
    <>
      <header>
        <h1>{timer.name}</h1>
        {timer.archived && <p>This timer is archived. It keeps working in emails.</p>}
      </header>
      <TimerEditor key={timer.id} {...await currentOrigin()} timer={timer} />
    </>
  );
}
