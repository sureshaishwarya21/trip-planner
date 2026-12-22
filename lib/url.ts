/**
 * The app's public base URL, for every link we hand out: invite links, the
 * single-use sign-in links in texts, the calendar feed, and the Google and
 * Splitwise callbacks.
 *
 * Production uses APP_URL when it's set (https://quorumtrips.vercel.app), so
 * links never depend on which of the project's domains Vercel reports as
 * VERCEL_PROJECT_PRODUCTION_URL. Previews use the branch's stable domain, and
 * local runs use the dev server.
 */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL_ENV === "production") {
    const explicit = parseAppUrl(env.APP_URL);
    if (explicit) return explicit;
    if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (env.VERCEL_ENV === "preview" && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return `http://127.0.0.1:${env.PORT ?? 3000}`;
}

/** An https origin with no path (a trailing slash is dropped), or null. */
export function parseAppUrl(raw: string | undefined): string | null {
  const s = raw?.trim().replace(/\/+$/, "");
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.origin === s ? u.origin : null;
  } catch {
    return null;
  }
}
