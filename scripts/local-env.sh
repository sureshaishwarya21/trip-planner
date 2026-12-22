#!/usr/bin/env bash
# Writes .env.local from the running local Supabase stack, for development
# and CI. Run `npm run db:start` first. Overwrites .env.local.
set -euo pipefail
cd "$(dirname "$0")/.."

npx supabase status -o env \
  --override-name api.url=NEXT_PUBLIC_SUPABASE_URL \
  --override-name auth.publishable_key=NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
  --override-name auth.secret_key=SUPABASE_SECRET_KEY \
  | grep -E '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)=' \
  > .env.local

{
  echo "CRON_SECRET=local-cron-secret"
  # Trip import calls Anthropic. Replace with a real key in .env.local only
  # if you want live extraction locally; tests mock the API.
  echo "ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY:-not-set}"
} >> .env.local

echo "Wrote .env.local from local Supabase."
