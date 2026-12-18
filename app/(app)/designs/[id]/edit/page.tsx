import { notFound } from "next/navigation";
import { DesignEditor } from "@/components/design-editor";
import { getDesign } from "@/lib/records";
import { requireStore } from "@/lib/server";

export default async function EditDesignPage({ params }: { params: Promise<{ id: string }> }) {
  const design = await getDesign(await requireStore(), (await params).id);
  if (!design) notFound();
  return (
    <>
      <header><h1>Edit {design.name}</h1></header>
      <DesignEditor key={design.id} design={design} />
    </>
  );
}
