#!/usr/bin/env bash
# Container entrypoint: prepare the data volume, bootstrap the first admin,
# then start the production server. Safe to restart at any time.
set -euo pipefail

mkdir -p /app/data /app/storage/uploads

# A mounted data volume hides the fixtures baked into the image. Showcase
# instances (SEED_DEMO=1) need them; copy them in once if they are missing.
if [ "${SEED_DEMO:-0}" = "1" ] && [ ! -d /app/data/fixtures ] && [ -d /app/seed-fixtures ]; then
  cp -R /app/seed-fixtures /app/data/fixtures
  echo "[entrypoint] demo fixtures copied into the data volume"
fi

# Bootstrap only creates/validates the admin; it never seeds demo data unless
# SEED_DEMO=1 is explicitly set for a showcase instance.
if ! node scripts/bootstrap.mjs; then
  echo "[entrypoint] bootstrap failed; refusing to start" >&2
  exit 1
fi

exec ./node_modules/.bin/next start -p "${PORT:-3000}"
