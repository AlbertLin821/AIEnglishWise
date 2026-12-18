#!/usr/bin/env bash
# Local Docker only: back up the three databases, then wipe and reseed through the account center.
# Run from the repo root in Git Bash: bash scripts/demo/reset-unified-accounts.sh
# Stops before any delete if the containers are not the aienglishwise-local stack or a dump is missing or empty.
set -euo pipefail
export MSYS_NO_PATHCONV=1

PROJECT=aienglishwise-local
ACCOUNTS=$PROJECT-accounts-api-1
POSTGRES=$PROJECT-postgres-1
BACKUP_DIR=${AIEW_BACKUP_DIR:-.secrets/backups/$(date +%F)-pre-reseed}

cd "$(dirname "$0")/../.."
for container in "$ACCOUNTS" "$POSTGRES"; do
  label=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$container")
  if [ "$label" != "$PROJECT" ]; then
    echo "Refusing: $container belongs to compose project '$label', not $PROJECT" >&2
    exit 1
  fi
done
[ -f .secrets/local-docker-accounts.json ] || { echo "Missing .secrets/local-docker-accounts.json" >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
stamp=$(date +%H%M%S)
for db in speaking writing accounts; do
  file="$BACKUP_DIR/$db-$stamp.dump"
  docker exec "$POSTGRES" sh -c "pg_dump -U \"\$POSTGRES_USER\" -Fc $db" > "$file"
  if [ ! -s "$file" ]; then echo "Refusing: backup $file is empty" >&2; exit 1; fi
  docker exec -i "$POSTGRES" pg_restore -l < "$file" > /dev/null
  echo "backup $file $(wc -c < "$file") bytes"
done

docker cp .secrets/local-docker-accounts.json "$ACCOUNTS":/tmp/local-docker-accounts.json
docker cp scripts/demo/reset-unified-accounts.cjs "$ACCOUNTS":/tmp/reset-unified-accounts.cjs
docker exec -e AIEW_LOCAL_RESET=1 -e AIEW_COMPOSE_PROJECT="$PROJECT" "$ACCOUNTS" node /tmp/reset-unified-accounts.cjs
