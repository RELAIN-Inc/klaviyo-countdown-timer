import { deleteTimer, getTimer, parseTimerFields, updateTimer } from "@/lib/records";
import { imageSize } from "@/lib/render";
import { forgetTimer, storageApi } from "@/lib/server";
import type { Style } from "@/lib/style";

type Context = { params: Promise<{ id: string }> };

/** The HTML in an email contains the size of the image, so a new size needs new HTML. */
async function hasNewSize(before: Style, after: Style): Promise<boolean> {
  if (JSON.stringify(before) === JSON.stringify(after)) return false;
  try {
    const [a, b] = await Promise.all([imageSize(before), imageSize(after)]);
    return a.width !== b.width || a.height !== b.height;
  } catch (error) {
    console.error("The image size could not be measured", error);
    return before.width !== after.width;
  }
}

export const PUT = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getTimer(store, (await params).id);
    if (!existing) return null;
    const timer = await updateTimer(store, existing, parseTimerFields(await request.json()));
    forgetTimer(timer.id);
    return { ...timer, sizeChanged: await hasNewSize(existing.style, timer.style) };
  });

export const DELETE = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getTimer(store, (await params).id);
    if (!existing) return null;
    await deleteTimer(store, existing.id);
    forgetTimer(existing.id);
  });
