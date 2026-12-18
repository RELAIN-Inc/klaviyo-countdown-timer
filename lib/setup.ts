import { hasLongPassword, hasPassword, MIN_PASSWORD_LENGTH } from "./auth";
import { domainState } from "./site";
import { getStore, storeKind } from "./store";

/** Codes are stable, so guides and tools can refer to them. */
export type SetupCode =
  | "PASSWORD_OK" | "PASSWORD_MISSING" | "PASSWORD_TOO_SHORT"
  | "STORAGE_OK" | "STORAGE_MISSING" | "STORAGE_UNREACHABLE"
  | "DOMAIN_OK" | "DOMAIN_PREVIEW" | "DOMAIN_LOCAL"
  | "TEST_GIF_OK" | "TEST_GIF_FAILED" | "TEST_GIF_CHECKING";

export interface SetupCheck {
  code: SetupCode;
  title: string;
  ok: boolean;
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

async function checkStorage(): Promise<SetupCheck> {
  const title = "Storage";
  const kind = storeKind();
  if (kind === "none") {
    return {
      code: "STORAGE_MISSING", title, ok: false,
      text: "In Vercel, open your project, go to Storage, create a Blob store with private access, connect it to this project, then redeploy.",
    };
  }
  try {
    await (await getStore())!.list("designs/");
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

export async function runSetupChecks(host: string | null): Promise<SetupCheck[]> {
  return [checkPassword(), await checkStorage(), checkDomain(host)];
}
