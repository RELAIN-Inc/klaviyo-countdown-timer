import { createTimer, parseTimerFields } from "@/lib/records";
import { storageApi } from "@/lib/server";

export const POST = (request: Request) =>
  storageApi(request, async (store) => {
    const body = (await request.json()) as { designId?: unknown } | null;
    return createTimer(store, String(body?.designId ?? ""), parseTimerFields(body));
  });
