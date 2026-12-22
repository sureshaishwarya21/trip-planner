/**
 * The app's public base URL, for links we hand out (invites, sign-in links,
 * the Telegram webhook). Production uses its stable domain, previews use the
 * branch's stable domain, and local runs use the dev server.
 */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (env.VERCEL_ENV === "preview" && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return `http://127.0.0.1:${env.PORT ?? 3000}`;
}
