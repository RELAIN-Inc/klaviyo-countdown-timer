import { notFound } from "next/navigation";
import { TimerEditor } from "@/components/timer-editor";
import { getDesign } from "@/lib/records";
import { currentOrigin, requireStore } from "@/lib/server";

export default async function NewTimerPage({ params }: { params: Promise<{ id: string }> }) {
  const design = await getDesign(await requireStore(), (await params).id);
  if (!design) notFound();
  return (
    <>
      <header>
        <h1>New timer</h1>
        <p>Uses the design {design.name}.</p>
      </header>
      <TimerEditor {...await currentOrigin()} designs={[design]} />
    </>
  );
}
