#!/usr/bin/env bash
# One-command production deploy on a Docker host with a public DNS name.
#   APP_DOMAIN=app.example.com ./deploy.sh
# Requires: docker compose, curl, a filled .env.production in this directory.
set -euo pipefail
cd "$(dirname "$0")"

: "${APP_DOMAIN:?Set APP_DOMAIN, e.g. APP_DOMAIN=app.example.com}"
if [ ! -f .env.production ]; then
  echo "Missing deploy/production/.env.production — copy .env.production.example and fill it first." >&2
  exit 1
fi

for key in JWT_SECRET ADMIN_EMAIL ADMIN_PASSWORD APP_URL; do
  if ! grep -qE "^${key}=.+" .env.production; then
    echo "Set ${key} in deploy/production/.env.production" >&2
    exit 1
  fi
done

# Build and start the web/API + Caddy TLS stack.
APP_DOMAIN="$APP_DOMAIN" docker compose --env-file .env.production up -d --build

echo "Waiting for https://${APP_DOMAIN}/api/ready ..."
for i in $(seq 1 60); do
  if curl -fsS "https://${APP_DOMAIN}/api/ready" >/tmp/renthub-ready.json 2>/dev/null; then
    cat /tmp/renthub-ready.json
    echo
    echo "Rent Hub is live at https://${APP_DOMAIN}/"
    exit 0
  fi
  sleep 2
done

echo "Readiness check did not pass. Recent logs:" >&2
APP_DOMAIN="$APP_DOMAIN" docker compose --env-file .env.production logs --tail=120 web caddy >&2
exit 1
