import { isLoginBlocked, recordLogin } from "@/lib/auth";
import { isPasswordCorrect, parseNewPassword, readOwnPassword, saveOwnPassword } from "@/lib/password";
import { InputError } from "@/lib/records";
import { clientOf, startSession, storageApi } from "@/lib/server";

export const PUT = (request: Request) =>
  storageApi(request, async (store) => {
    const client = clientOf(request);
    if (isLoginBlocked(client)) throw new InputError("Too many attempts. Wait 10 minutes and try again.");

    const body = (await request.json()) as { current?: unknown; next?: unknown; repeated?: unknown } | null;
    const next = parseNewPassword(body?.next, body?.repeated);
    const isCorrect = typeof body?.current === "string" && (await isPasswordCorrect(body.current, await readOwnPassword(store)));
    recordLogin(client, isCorrect);
    if (!isCorrect) throw new InputError("The current password is not correct.");

    // The new epoch ends every session. This browser gets a new one and stays logged in.
    await startSession((await saveOwnPassword(store, next)).epoch);
  });
