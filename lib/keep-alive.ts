/**
 * Authorization check for the daily keep-alive job. Vercel Cron sends
 * `Authorization: Bearer <CRON_SECRET>`; anything else is rejected so the
 * endpoint can't be used to generate load.
 */
export function isAuthorizedCronRequest(
  authorizationHeader: string | null,
  cronSecret: string | undefined,
): boolean {
  if (!cronSecret || !authorizationHeader) return false;
  const expected = `Bearer ${cronSecret}`;
  if (authorizationHeader.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= authorizationHeader.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
