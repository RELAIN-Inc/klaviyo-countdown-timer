export const PLACEHOLDER_ORIGIN = "https://your-domain.example";

type Env = Record<string, string | undefined>;

const isLocalHost = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$|\.localhost(:\d+)?$/.test(host);

/**
 * The address to use in emails. On Vercel this is the production domain, even if someone opens
 * the app through a preview address. On a local computer it is a placeholder.
 */
export function siteOrigin(host: string | null, env: Env = process.env): { origin: string; isPlaceholder: boolean } {
  if (env.VERCEL && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return { origin: `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`, isPlaceholder: false };
  }
  if (!host || isLocalHost(host)) return { origin: PLACEHOLDER_ORIGIN, isPlaceholder: true };
  return { origin: `https://${host}`, isPlaceholder: false };
}

export type DomainState = "production" | "preview" | "local";

export function domainState(host: string | null, env: Env = process.env): DomainState {
  if (!host || isLocalHost(host)) return "local";
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production") return "preview";
  if (host === env.VERCEL_PROJECT_PRODUCTION_URL || !host.endsWith(".vercel.app")) return "production";
  // Each deployment also has its own vercel.app address, which can require a Vercel login.
  if (env.VERCEL_PROJECT_PRODUCTION_URL?.endsWith(".vercel.app") || host === env.VERCEL_URL) return "preview";
  return /-git-|-(?=[a-z]*\d)[a-z0-9]{9}-/.test(host) ? "preview" : "production";
}
