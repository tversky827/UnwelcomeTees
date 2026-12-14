#!/usr/bin/env bash
# Builds the app with the E2E environment (NEXT_PUBLIC_* values are inlined at build time).
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(node --input-type=module -e 'import { env } from "./e2e/env.mjs"; for (const [k,v] of Object.entries(env)) console.log(`export ${k}=${JSON.stringify(v)}`)')"
exec npx next build
