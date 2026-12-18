import { hasLongPassword, hasPassword, MIN_PASSWORD_LENGTH } from "./auth";
import { readOwnPassword } from "./password";
import { domainState } from "./site";
import { getStore, storeKind } from "./store";

/** Codes are stable, so guides and tools can refer to them. */
export type SetupCode =
  | "PASSWORD_OK" | "PASSWORD_MISSING" | "PASSWORD_TOO_SHORT"
  | "PASSWORD_OWN_OK" | "PASSWORD_OWN_NOT_SET"
  | "STORAGE_OK" | "STORAGE_MISSING" | "STORAGE_UNREACHABLE"
  | "DOMAIN_OK" | "DOMAIN_PREVIEW" | "DOMAIN_LOCAL"
  | "TEST_GIF_OK" | "TEST_GIF_FAILED" | "TEST_GIF_CHECKING";

export interface SetupCheck {
  code: SetupCode;
  title: string;
  ok: boolean;
  /** The app is ready without it. */
  optional?: boolean;
  text: string;
}

function checkPassword(): SetupCheck {
  const title = "Password";
  if (!hasPassword()) {
    return {
      code: "PASSWORD_MISSING", title, ok: false,
      text: "In Vercel, open your project, go to Settings and Environment Variables, add ADMIN_PASSWORD with a long password, then redeploy.",
    };
  }
  if (!hasLongPassword()) {
    return {
      code: "PASSWORD_TOO_SHORT", title, ok: false,
      text: `Change ADMIN_PASSWORD in Vercel to a password with at least ${MIN_PASSWORD_LENGTH} characters, then redeploy.`,
    };
  }
  return { code: "PASSWORD_OK", title, ok: true, text: "A password is set. Only people who know it can create timers." };
}

/** Left out if it cannot be known. The storage check then says what to do. */
async function checkOwnPassword(openStore: typeof getStore): Promise<SetupCheck[]> {
  const title = "Your own password";
  try {
    const store = hasPassword() ? await openStore() : null;
    if (!store) return [];
    return (await readOwnPassword(store))
      ? [{ code: "PASSWORD_OWN_OK", title, ok: true, text: "You set your own password in the app. ADMIN_PASSWORD still works as an emergency access." }]
      : [{ code: "PASSWORD_OWN_NOT_SET", title, ok: true, optional: true, text: "Only ADMIN_PASSWORD is in use. You can set your own password under Settings." }];
  } catch (error) {
    console.error("Password check failed", error);
    return [];
  }
}

async function checkStorage(openStore: typeof getStore): Promise<SetupCheck> {
  const title = "Storage";
  const kind = storeKind();
  if (kind === "none") {
    return {
      code: "STORAGE_MISSING", title, ok: false,
      text: "In Vercel, open your project, go to Storage, create a Blob store with private access, connect it to this project, then redeploy.",
    };
  }
  try {
    await (await openStore())!.list("designs/");
  } catch (error) {
    console.error("Storage check failed", error);
    return {
      code: "STORAGE_UNREACHABLE", title, ok: false,
      text: "In Vercel, open Storage, check that the Blob store is private and connected to this project, then redeploy.",
    };
  }
  return {
    code: "STORAGE_OK", title, ok: true,
    text: kind === "file" ? "Designs and timers are saved in files on this computer." : "Designs and timers can be saved.",
  };
}

function checkDomain(host: string | null): SetupCheck {
  const title = "Address";
  switch (domainState(host)) {
    case "production":
      return { code: "DOMAIN_OK", title, ok: true, text: "You are using the public address of your site." };
    case "preview":
      return {
        code: "DOMAIN_PREVIEW", title, ok: false,
        text: "This is a preview address that recipients may not be able to open. In Vercel, open your project and use the address listed under Domains.",
      };
    case "local":
      return {
        code: "DOMAIN_LOCAL", title, ok: false,
        text: "This copy runs on your own computer. Publish it on Vercel before you use timers in emails.",
      };
  }
}

export async function runSetupChecks(host: string | null, openStore = getStore): Promise<SetupCheck[]> {
  const [own, storage] = await Promise.all([checkOwnPassword(openStore), checkStorage(openStore)]);
  return [checkPassword(), ...own, storage, checkDomain(host)];
}
