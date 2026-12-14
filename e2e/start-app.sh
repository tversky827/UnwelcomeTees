#!/usr/bin/env bash
# Starts the production build with the E2E environment (local Supabase + test doubles).
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(node --input-type=module -e 'import { env } from "./e2e/env.mjs"; for (const [k,v] of Object.entries(env)) console.log(`export ${k}=${JSON.stringify(v)}`)')"
exec npx next start -p 3000
