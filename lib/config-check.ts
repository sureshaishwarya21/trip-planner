import { parseAppUrl } from "@/lib/url";
/**
 * F9: flags malformed configuration by variable name, never by value. Run at
 * server start (instrumentation.ts logs the names) and in /api/health.
 * Catches the setup mistakes we hit on preview: a Supabase URL that isn't
 * https://<ref>.supabase.co, keys of the wrong kind, stray spaces or line
 * breaks from pasting, and half-configured messaging.
 */
export function configProblems(env: Record<string, string | undefined> = process.env): string[] {
  const problems: string[] = [];
  const onVercel = !!env.VERCEL;
  const padded = (name: string) => {
    const v = env[name];
    if (v !== undefined && v !== v.trim()) problems.push(`${name} has spaces or a line break around it`);
  };

  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) problems.push("NEXT_PUBLIC_SUPABASE_URL missing");
  else {
    padded("NEXT_PUBLIC_SUPABASE_URL");
    try {
      const u = new URL(url.trim());
      if (onVercel && (u.protocol !== "https:" || !/^[a-z0-9]{20}\.supabase\.co$/.test(u.host) || (u.pathname !== "/" && u.pathname !== "")))
        problems.push("NEXT_PUBLIC_SUPABASE_URL should be exactly https://<project ref>.supabase.co, with nothing after it");
    } catch {
      problems.push("NEXT_PUBLIC_SUPABASE_URL isn't a URL");
    }
  }

  const keyChecks: [string, string, boolean][] = [
    ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_", true],
    ["SUPABASE_SECRET_KEY", "sb_secret_", true],
    // Local and test runs use a fake Anthropic key; /api/health also tests the real one live.
    ...(onVercel ? ([["ANTHROPIC_API_KEY", "sk-ant-", false]] as [string, string, boolean][]) : []),
  ];
  for (const [name, prefix, required] of keyChecks) {
    const v = env[name];
    if (!v) {
      if (required) problems.push(`${name} missing`);
      continue;
    }
    padded(name);
    if (!v.trim().startsWith(prefix)) problems.push(`${name} should start with ${prefix}`);
  }
  if (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_secret_")) problems.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a secret key; it is sent to browsers, so replace it and rotate that key");

  if (env.VERCEL_ENV === "production" && !env.CRON_SECRET) problems.push("CRON_SECRET missing in production");

  const messaging = ["MESSAGING_API_KEY_ID", "MESSAGING_API_SECRET", "MESSAGING_FROM_NUMBER", "MESSAGING_WEBHOOK_SECRET"];
  const set = messaging.filter((n) => env[n]);
  if (set.length && set.length < messaging.length) problems.push(`iMessage is half set up: missing ${messaging.filter((n) => !env[n]).join(", ")}`);
  messaging.forEach(padded);
  if (env.MESSAGING_FROM_NUMBER && !/^\+[1-9]\d{7,14}$/.test(env.MESSAGING_FROM_NUMBER.trim())) problems.push("MESSAGING_FROM_NUMBER should look like +15551234567");
  if (env.MESSAGING_GROUP_MODE && !["group", "direct"].includes(env.MESSAGING_GROUP_MODE)) problems.push("MESSAGING_GROUP_MODE should be group or direct");

  // Calendar (Wave 2): Google needs both halves and a key to encrypt tokens at rest.
  const google = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
  for (const n of [...google, "CALENDAR_TOKEN_KEY"]) padded(n);
  const g = google.filter((n) => env[n]);
  if (g.length === 1) problems.push(`Google Calendar is half set up: missing ${google.find((n) => !env[n])}`);
  if (env.GOOGLE_CLIENT_ID && !env.GOOGLE_CLIENT_ID.trim().endsWith(".apps.googleusercontent.com")) problems.push("GOOGLE_CLIENT_ID should end with .apps.googleusercontent.com");
  if (env.CALENDAR_TOKEN_KEY && Buffer.from(env.CALENDAR_TOKEN_KEY.trim(), "base64").length !== 32) problems.push("CALENDAR_TOKEN_KEY should be 32 random bytes in base64 (openssl rand -base64 32)");
  if ((g.length || env.CALENDAR_FAKE === "1") && !env.CALENDAR_TOKEN_KEY) problems.push("CALENDAR_TOKEN_KEY missing: calendars can't be connected without it");
  if (env.VERCEL_ENV === "production" && env.CALENDAR_FAKE === "1") problems.push("CALENDAR_FAKE is on in production; remove it");
  // Wave 3: flights, maps, weather.
  if (env.VERCEL_ENV === "production" && env.FLIGHTS_FAKE === "1") problems.push("FLIGHTS_FAKE is on in production; remove it");
  const maps = (env.MAPS_PROVIDER ?? "geoapify").trim().toLowerCase();
  if (!["geoapify", "google", "none"].includes(maps)) problems.push("MAPS_PROVIDER should be geoapify, google or none");
  if (maps === "google" && !env.GOOGLE_MAPS_API_KEY) problems.push("MAPS_PROVIDER is google but GOOGLE_MAPS_API_KEY is missing: map lookups are off");
  if (env.VERCEL_ENV === "production" && (env.GEOAPIFY_BASE_URL || env.OPEN_METEO_BASE_URL)) problems.push("GEOAPIFY_BASE_URL or OPEN_METEO_BASE_URL is set in production; these are for tests only");
  const sw = ["SPLITWISE_CLIENT_ID", "SPLITWISE_CLIENT_SECRET"].filter((n) => env[n]);
  if (sw.length === 1) problems.push(`Splitwise is half set up: missing ${["SPLITWISE_CLIENT_ID", "SPLITWISE_CLIENT_SECRET"].find((n) => !env[n])}`);
  if ((sw.length || env.SPLITWISE_FAKE === "1") && !env.CALENDAR_TOKEN_KEY) problems.push("CALENDAR_TOKEN_KEY missing: Splitwise can't be connected without it");
  if (env.VERCEL_ENV === "production" && env.SPLITWISE_FAKE === "1") problems.push("SPLITWISE_FAKE is on in production; remove it");
  if (env.VERCEL_ENV === "production" && !env.WAITLIST_HASH_SALT) problems.push("WAITLIST_HASH_SALT missing in production; the landing page signup won't work");
  if (env.WAITLIST_HASH_SALT && env.WAITLIST_HASH_SALT.trim().length < 32) problems.push("WAITLIST_HASH_SALT should be at least 32 characters (openssl rand -hex 32)");
  if (env.VERCEL_ENV === "production" && !env.APP_URL) problems.push("APP_URL missing in production; links fall back to Vercel's production domain");
  if (env.APP_URL && !parseAppUrl(env.APP_URL)) problems.push("APP_URL should be an https address with no path, like https://quorumtrips.vercel.app");
  if (env.VERCEL_ENV === "production" && !env.CONTACT_EMAIL) problems.push("CONTACT_EMAIL missing in production; /privacy and /terms show no email address");
  if (env.VERCEL_ENV === "production" && (env.ANTHROPIC_BASE_URL || env.MESSAGING_API_BASE_URL)) problems.push("ANTHROPIC_BASE_URL or MESSAGING_API_BASE_URL is set in production; these are for tests only");

  return problems;
}
