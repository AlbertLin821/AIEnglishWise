#!/bin/sh
set -eu
cd /home/mizu/outwise-ai
backup_dir="backups/qa-20261120/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
docker exec outwise-ai-postgres-1 pg_dump -U outwise -Fc writing > "$backup_dir/writing.dump"
docker exec outwise-ai-postgres-1 pg_dump -U outwise -Fc speaking > "$backup_dir/speaking.dump"
chmod 600 "$backup_dir"/*.dump
docker image inspect outwise-ai-runtime:before-qa-20261120 >/dev/null 2>&1 || docker tag outwise-ai-runtime:20261120 outwise-ai-runtime:before-qa-20261120
docker image inspect outwise-ai-gateway:before-qa-20261120 >/dev/null 2>&1 || docker tag outwise-ai-gateway:20261120 outwise-ai-gateway:before-qa-20261120
docker compose -f deploy/hpserver/compose.yaml build writing-api gateway > backups/qa-20261120/build.log 2>&1
docker compose -f deploy/hpserver/compose.yaml run --rm --no-deps writing-api npx prisma migrate deploy > backups/qa-20261120/migrate.log 2>&1
docker compose -f deploy/hpserver/compose.yaml up -d --no-deps writing-api speaking-api gateway
docker compose -f deploy/hpserver/compose.yaml exec -T gateway nginx -s reload
printf '%s\n' 'QA update deployed; database backups retained; tunnel unchanged.'
