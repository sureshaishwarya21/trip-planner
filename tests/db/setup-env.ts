import { existsSync } from "node:fs";

// Load .env.local (written by `npm run db:env`) in each test worker. Next's
// own loader skips .env.local when NODE_ENV is "test", so use Node's.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
