import Link from "next/link";
import { notFound } from "next/navigation";
import { TimerList } from "@/components/timer-list";
import { getDesign, listTimers } from "@/lib/records";
import { currentOrigin, requireStore } from "@/lib/server";

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const store = await requireStore();
  const design = await getDesign(store, (await params).id);
  if (!design) notFound();
  const timers = await listTimers(store, design.id);
  return (
    <>
      <header className="split">
        <div>
          <Link href="/designs">All designs</Link>
          <h1>{design.name}</h1>
        </div>
        <div className="actions">
          <Link className="button" href={`/designs/${design.id}/edit`}>Edit design</Link>
          {timers.length > 0 && (
            <Link className="button primary" href={`/designs/${design.id}/timers/new`}>New timer</Link>
          )}
        </div>
      </header>
      <TimerList designId={design.id} timers={timers} origin={(await currentOrigin()).origin} now={Date.now()} />
    </>
  );
}
