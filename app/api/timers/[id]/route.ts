import { deleteTimer, getTimer, parseTimerFields, updateTimer } from "@/lib/records";
import { forgetTimer, storageApi } from "@/lib/server";

type Context = { params: Promise<{ id: string }> };

export const PUT = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getTimer(store, (await params).id);
    if (!existing) return null;
    const timer = await updateTimer(store, existing, parseTimerFields(await request.json()));
    forgetTimer(timer.id);
    return timer;
  });

export const DELETE = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getTimer(store, (await params).id);
    if (!existing) return null;
    await deleteTimer(store, existing.id);
    forgetTimer(existing.id);
  });
