#!/usr/bin/env bash
# Sets the Vercel production branch on every hirevine project (main by default; BRANCH=... for another).
# Needs either the Vercel CLI signed in (`vercel login`) or VERCEL_TOKEN (vercel.com/account/tokens).
set -euo pipefail
BRANCH="${BRANCH:-main}"
TEAM="team_POS8E6TthpQoIWBN4USXpkGw"
PROJECTS="identity template listing builder application screening notification plan admin assessment interview outcome analytics gateway manager candidate admin-app"
body=$(printf '{"branch":"%s"}' "$BRANCH")
for p in $PROJECTS; do
  name="hirevine-$p"
  if [ -n "${VERCEL_TOKEN:-}" ]; then
    code=$(curl -s -o /tmp/vpb.json -w '%{http_code}' -X PATCH \
      "https://api.vercel.com/v9/projects/$name/branch?teamId=$TEAM" \
      -H "Authorization: Bearer $VERCEL_TOKEN" -H 'Content-Type: application/json' -d "$body")
    echo "$name: HTTP $code $(head -c 200 /tmp/vpb.json)"
  else
    echo "$body" > /tmp/vpb-body.json
    echo -n "$name: "
    vercel api "/v9/projects/$name/branch?teamId=$TEAM" --method PATCH --input /tmp/vpb-body.json | head -c 200
    echo
  fi
done
