#!/usr/bin/env bash
# Temporary public preview of the real web app when no host is available yet.
# Starts the production container on :3405, exposes it through a Cloudflare
# quick tunnel, and prints the public URL. The URL lives only while this process
# and cloudflared run; use a proper host for production (docs/DEPLOYMENT.md).
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-3405}"
DATA_DIR="${DATA_DIR:-/tmp/rent-hub-preview/data}"
STORAGE_DIR="${STORAGE_DIR:-/tmp/rent-hub-preview/storage}"
mkdir -p "$DATA_DIR" "$STORAGE_DIR"
chmod -R 777 "$(dirname "$DATA_DIR")" 2>/dev/null || true

command -v cloudflared >/dev/null || { echo "cloudflared is required"; exit 1; }

LOG=$(mktemp)
cloudflared tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate > "$LOG" 2>&1 &
TUNNEL_PID=$!
trap 'kill $TUNNEL_PID 2>/dev/null || true' EXIT
for i in $(seq 1 40); do
  URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1 || true)
  [ -n "${URL:-}" ] && break
  sleep 2
done
[ -n "${URL:-}" ] || { cat "$LOG"; exit 1; }

docker rm -f rent-hub-preview >/dev/null 2>&1 || true
docker run -d --name rent-hub-preview -p "${PORT}:3000" \
  -v "${DATA_DIR}:/app/data" -v "${STORAGE_DIR}:/app/storage" \
  -e JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}" \
  -e APP_URL="$URL" \
  -e ADMIN_EMAIL="${ADMIN_EMAIL:-preview@renthub.test}" \
  -e ADMIN_PASSWORD="${ADMIN_PASSWORD:-PreviewPassw0rd!9}" \
  -e SEED_DEMO=1 rent-hub:latest >/dev/null

for i in $(seq 1 45); do
  curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null && break
  sleep 2
done

echo "Rent Hub preview: $URL"
echo "Health:  $URL/api/health"
echo "This URL is temporary. Press Ctrl+C to stop the tunnel."
wait $TUNNEL_PID
