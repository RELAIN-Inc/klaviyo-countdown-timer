import { DesignEditor } from "@/components/design-editor";
import { requireStore } from "@/lib/server";

export default async function NewDesignPage() {
  await requireStore();
  return (
    <>
      <header><h1>New design</h1></header>
      <DesignEditor />
    </>
  );
}
