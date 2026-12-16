#!/usr/bin/env bash
# Nightly verified SQLite backup inside the production container.
set -euo pipefail
cd "$(dirname "$0")"
export APP_DOMAIN="${APP_DOMAIN:-$(grep -E '^APP_URL=' .env.production 2>/dev/null | cut -d= -f2- | sed 's#https\?://##; s#/.*##')}"
docker compose --env-file .env.production exec -T web \
  node scripts/backup.mjs

# Keep an off-volume copy on the host so a damaged Docker volume does not take
# the backups with it. Same files, same sha256 sidecars.
HOST_BACKUP_DIR="${HOST_BACKUP_DIR:-/opt/rent-hub/backups}"
mkdir -p "$HOST_BACKUP_DIR"
docker cp production-web-1:/app/data/backups/. "$HOST_BACKUP_DIR/" >/dev/null 2>&1 || true
echo "[backup] host copy: $HOST_BACKUP_DIR"
