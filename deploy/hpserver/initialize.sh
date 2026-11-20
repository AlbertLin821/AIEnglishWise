#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
compose=(docker compose -f deploy/hpserver/compose.yaml)
"${compose[@]}" up -d postgres redis minio
"${compose[@]}" run --rm --no-deps writing-api npx prisma migrate deploy
"${compose[@]}" run --rm --no-deps speaking-api pnpm exec prisma migrate deploy
users=$("${compose[@]}" exec -T postgres psql -U outwise -d speaking -tAc 'SELECT count(*) FROM users')
if [ "$users" = '0' ]; then
  "${compose[@]}" run --rm --no-deps speaking-api pnpm exec prisma db seed > seed.log 2>&1
fi
"${compose[@]}" up -d writing-api speaking-api
"${compose[@]}" exec -T writing-api node -e '
async function ready(){for(let i=0;i<60;i++){try{const a=await fetch("http://writing-api:3000/api/announcements/active"),b=await fetch("http://speaking-api:3002/api/health");if(a.ok&&b.ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error("APIs did not become ready");}ready().catch(e=>{console.error(e);process.exit(1)});
'
"${compose[@]}" run --rm --no-deps -v "$PWD/bootstrap.json:/run/outwise-bootstrap.json:ro" -v "$PWD/deploy/hpserver/bootstrap.cjs:/app/bootstrap.cjs:ro" writing-api node /app/bootstrap.cjs writing
"${compose[@]}" run --rm --no-deps -v "$PWD/bootstrap.json:/run/outwise-bootstrap.json:ro" -v "$PWD/deploy/hpserver/bootstrap.cjs:/app/bootstrap.cjs:ro" -v "$PWD/deploy/hpserver/audio-manifest.json:/run/outwise-audio-manifest.json:ro" speaking-api node /app/bootstrap.cjs speaking
"${compose[@]}" up -d gateway
"${compose[@]}" ps
