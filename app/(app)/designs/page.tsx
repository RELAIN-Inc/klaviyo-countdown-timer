import Link from "next/link";
import { DesignList } from "@/components/design-list";
import { listDesigns } from "@/lib/records";
import { requireStore } from "@/lib/server";

export default async function DesignsPage() {
  const designs = await listDesigns(await requireStore());
  return (
    <>
      <header className="split">
        <h1>Designs</h1>
        {designs.length > 0 && <Link className="button primary" href="/designs/new">New design</Link>}
      </header>
      <DesignList designs={designs} sampleEnd={new Date(Date.now() + 3.5 * 86_400_000).toISOString()} />
    </>
  );
}
