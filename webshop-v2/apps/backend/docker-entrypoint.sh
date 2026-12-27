#!/bin/sh
set -eu

if [ "${GARAGE_AUTO_BOOTSTRAP:-true}" = "true" ] && [ -n "${GARAGE_ADMIN_TOKEN:-}" ]; then
  echo "[Entrypoint] Ensuring Garage single-node layout, private buckets, and app key..."
  node /app/bootstrap-garage.mjs
fi

if [ "${PRISMA_AUTO_MIGRATE:-true}" = "true" ]; then
  echo "[Entrypoint] Applying versioned Prisma PostgreSQL migrations..."
  node /app/node_modules/prisma/build/index.js migrate deploy --schema=/app/prisma/schema.prisma
fi

if [ "${PRISMA_AUTO_SEED_IF_EMPTY:-false}" = "true" ]; then
  USER_COUNT=$(node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); p.user.count().then(c => { console.log(c); return p.\$disconnect(); }).catch(() => { console.log('err'); process.exit(0); });")
  if [ "$USER_COUNT" = "0" ]; then
    echo "[Entrypoint] Empty database detected and PRISMA_AUTO_SEED_IF_EMPTY=true -> seeding demo data..."
    node /app/dist/seed.js
  fi
fi

exec "$@"
