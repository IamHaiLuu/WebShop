#!/bin/sh
# ==============================================================================
# Julie WebShop 2.0 — Cross-Platform Backup Script (Linux / macOS / WSL)
# Sao lưu PostgreSQL (pg_dump -Fc) + Garage Object Storage (S3 API) + Config
# ==============================================================================
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
REPO_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"

TARGET_DIR="${BACKUP_TARGET_DIR:-$REPO_ROOT/backups}"
PG_CONTAINER="${PG_CONTAINER:-webshop-postgres}"
BACKEND_CONTAINER="${BACKEND_CONTAINER:-webshop-backend}"
PG_USER="${POSTGRES_USER:-webshop_app}"
PG_DB="${POSTGRES_DB:-webshop_v2}"

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
SNAPSHOT_DIR="$TARGET_DIR/webshop-backup-$TIMESTAMP"
mkdir -p "$SNAPSHOT_DIR/postgres" "$SNAPSHOT_DIR/garage" "$SNAPSHOT_DIR/config"

echo "[1/4] Running pg_dump (-Fc) from container '$PG_CONTAINER'..."
TMP_DUMP="/tmp/webshop_pg_${TIMESTAMP}.dump"
HOST_DUMP="$SNAPSHOT_DIR/postgres/${PG_DB}.dump"

docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc -f "$TMP_DUMP"
docker exec "$PG_CONTAINER" pg_restore --list "$TMP_DUMP" >/dev/null
docker cp "${PG_CONTAINER}:${TMP_DUMP}" "$HOST_DUMP"
docker exec "$PG_CONTAINER" rm -f "$TMP_DUMP"

PG_SHA256="$(sha256sum "$HOST_DUMP" | awk '{print $1}')"
echo "      -> Verified pg_dump (SHA-256: $PG_SHA256)"

echo "[2/4] Exporting Garage buckets & metadata consistently via S3 API..."
TMP_GARAGE="/tmp/garage-export-${TIMESTAMP}"
docker exec "$BACKEND_CONTAINER" node /app/s3-archive-helper.mjs export "$TMP_GARAGE"
docker cp "${BACKEND_CONTAINER}:${TMP_GARAGE}/." "$SNAPSHOT_DIR/garage"
docker exec "$BACKEND_CONTAINER" rm -rf "$TMP_GARAGE"

echo "[3/4] Saving non-secret infrastructure configurations..."
cp "$REPO_ROOT/docker-compose.yml" "$SNAPSHOT_DIR/config/docker-compose.yml"
cp "$REPO_ROOT/.env.example" "$SNAPSHOT_DIR/config/.env.example"
cp "$REPO_ROOT/infrastructure/nginx/nginx.conf" "$SNAPSHOT_DIR/config/nginx.conf"
cp "$REPO_ROOT/infrastructure/garage/garage.toml" "$SNAPSHOT_DIR/config/garage.toml"

echo "[4/4] Writing backup-manifest.json..."
cat > "$SNAPSHOT_DIR/backup-manifest.json" <<EOF
{
  "version": "2.0.0",
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "verificationStatus": "VERIFIED",
  "postgresql": {
    "database": "$PG_DB",
    "file": "postgres/${PG_DB}.dump",
    "sha256": "$PG_SHA256"
  },
  "garage": {
    "manifestFile": "garage/garage-manifest.json"
  }
}
EOF

echo "BACKUP COMPLETED SUCCESSFULLY: $SNAPSHOT_DIR"
