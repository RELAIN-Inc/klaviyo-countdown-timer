import { notFound } from "next/navigation";
import { TimerEditor } from "@/components/timer-editor";
import { listDesigns } from "@/lib/records";
import { currentOrigin, requireStore } from "@/lib/server";

export default async function NewTimerPage({ params }: { params: Promise<{ id: string }> }) {
  const designs = await listDesigns(await requireStore());
  const { id } = await params;
  if (!designs.some((design) => design.id === id)) notFound();
  return (
    <>
      <header>
        <h1>New timer</h1>
        <p>Set the deadline and save the timer to get its code.</p>
      </header>
      <TimerEditor {...await currentOrigin()} designs={designs} designId={id} />
    </>
  );
}
