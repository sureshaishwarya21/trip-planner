/**
 * Reads required environment variables, failing loudly when one is missing.
 * Every variable used here is listed in .env.example.
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
