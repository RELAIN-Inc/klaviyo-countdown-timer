import { parseDesignInput, saveDesign } from "@/lib/records";
import { storageApi } from "@/lib/server";

export const POST = (request: Request) =>
  storageApi(request, async (store) => saveDesign(store, parseDesignInput(await request.json())));
