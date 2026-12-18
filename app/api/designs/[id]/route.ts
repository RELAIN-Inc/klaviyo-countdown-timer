import { deleteDesign, getDesign, parseDesignInput, saveDesign } from "@/lib/records";
import { storageApi } from "@/lib/server";

type Context = { params: Promise<{ id: string }> };

export const PUT = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getDesign(store, (await params).id);
    return existing && saveDesign(store, parseDesignInput(await request.json()), existing);
  });

export const DELETE = (request: Request, { params }: Context) =>
  storageApi(request, async (store) => {
    const existing = await getDesign(store, (await params).id);
    return existing && deleteDesign(store, existing.id);
  });
