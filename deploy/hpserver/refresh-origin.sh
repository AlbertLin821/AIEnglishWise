#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
origin=$(docker compose -f deploy/hpserver/compose.yaml logs --tail=200 tunnel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)
test -n "$origin"
python3 deploy/hpserver/configure-origin.py "$origin"
docker compose -f deploy/hpserver/compose.yaml up -d writing-api speaking-api
printf 'Current OutWise AI URL: %s\n' "$origin"
