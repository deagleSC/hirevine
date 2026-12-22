#!/usr/bin/env bash
# Turns on voice interviews in production: copies the LiveKit settings from .env to .env.production (when missing
# there) and sets them on the hirevine-interview Vercel project. Deploy services/voice-agent to the same LiveKit
# project first, or candidates who pick voice meet an empty room.
# Needs either the Vercel CLI signed in (`vercel login`) or VERCEL_TOKEN (vercel.com/account/tokens).
# Redeploy hirevine-interview afterwards: Vercel only gives new variables to new deployments.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="/v10/projects/hirevine-interview/env?upsert=true&teamId=team_POS8E6TthpQoIWBN4USXpkGw"
[ -f .env.production ] || { echo ".env.production is missing: run node scripts/production-env.mjs"; exit 1; }
value() { sed -n "s/^$1=//p" "$2" | tail -1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"; }

body=$(mktemp)
trap 'rm -f "$body"' EXIT
# Check all three before changing anything.
for k in LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET; do
  [ -n "$(value "$k" .env.production)$(value "$k" .env)" ] || { echo "$k isn't set in .env or .env.production"; exit 1; }
done
for k in LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET; do
  v=$(value "$k" .env.production)
  if [ -z "$v" ]; then
    v=$(value "$k" .env)
    printf '\n%s=%s\n' "$k" "$v" >> .env.production
  fi
  type=sensitive
  [ "$k" = LIVEKIT_URL ] && type=plain
  K="$k" V="$v" T="$type" node -e \
    'const e=process.env;process.stdout.write(JSON.stringify({key:e.K,value:e.V,type:e.T,target:["production"]}))' > "$body"
  if [ -n "${VERCEL_TOKEN:-}" ]; then
    curl -sSf -o /dev/null -X POST "https://api.vercel.com$URL" \
      -H "Authorization: Bearer $VERCEL_TOKEN" -H 'Content-Type: application/json' --data-binary "@$body"
  else
    vercel api "$URL" --method POST --input "$body" > /dev/null
  fi
  echo "$k set on hirevine-interview"
done
