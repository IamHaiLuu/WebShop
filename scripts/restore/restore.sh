#!/bin/sh
# ==============================================================================
# Julie WebShop 2.0 — Safe Restore & Verification Script (Linux / macOS / WSL)
# Mặc định chạy kiểm thử phục hồi vào database tạm (--test-mode).
# Để phục hồi đè dữ liệu thật: truyền `--live-restore --confirm RESTORE-LIVE`.
# ==============================================================================
set -eu

BACKUP_DIR="${1:-}"
MODE="${2:---test-mode}"
CONFIRM="${3:-}"

if [ -z "$BACKUP_DIR" ] || [ ! -f "$BACKUP_DIR/backup-manifest.json" ]; then
  echo "Usage: ./restore.sh <backup-snapshot-dir> [--test-mode | --live-restore RESTORE-LIVE]"
  exit 1
fi

PG_CONTAINER="${PG_CONTAINER:-webshop-postgres}"
BACKEND_CONTAINER="${BACKEND_CONTAINER:-webshop-backend}"
PG_USER="${POSTGRES_USER:-webshop_app}"
PG_DB="${POSTGRES_DB:-webshop_v2}"
DUMP_FILE="$BACKUP_DIR/postgres/${PG_DB}.dump"
TS="$(date +%Y%m%d%H%M%S)"
TMP_DUMP="/tmp/restore_pg_${TS}.dump"

if [ "$MODE" != "--live-restore" ]; then
  TEMP_DB="${PG_DB}_restore_verify_${TS}"
  echo "[Test Restore] Restoring into isolated temporary database '$TEMP_DB'..."
  docker cp "$DUMP_FILE" "${PG_CONTAINER}:${TMP_DUMP}"
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$TEMP_DB\";"
  trap 'docker exec "$PG_CONTAINER" rm -f "$TMP_DUMP" >/dev/null 2>&1 || true; docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$TEMP_DB\";" >/dev/null 2>&1 || true' EXIT
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -c "CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;"
  docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TEMP_DB" --no-owner --no-privileges "$TMP_DUMP"
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -t -A -c "SELECT 'users=' || COUNT(*) FROM users;"
  echo "SAFE TEST RESTORE SUCCEEDED — LIVE DATA UNTOUCHED."
  exit 0
fi

if [ "$CONFIRM" != "RESTORE-LIVE" ]; then
  echo "SAFETY BLOCK: Live restore requires '--live-restore RESTORE-LIVE'."
  exit 1
fi

echo "[Live Restore] Restoring PostgreSQL database '$PG_DB'..."
docker cp "$DUMP_FILE" "${PG_CONTAINER}:${TMP_DUMP}"
docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$PG_DB" --clean --if-exists --no-owner --no-privileges "$TMP_DUMP"
docker exec "$PG_CONTAINER" rm -f "$TMP_DUMP"

echo "[Live Restore] Restoring Garage buckets & objects..."
TMP_GARAGE="/tmp/garage-import-${TS}"
docker exec "$BACKEND_CONTAINER" node /app/bootstrap-garage.mjs
docker cp "$BACKUP_DIR/garage" "${BACKEND_CONTAINER}:${TMP_GARAGE}"
docker exec "$BACKEND_CONTAINER" node /app/s3-archive-helper.mjs import "$TMP_GARAGE"
docker exec -u 0 "$BACKEND_CONTAINER" rm -rf "$TMP_GARAGE"
echo "LIVE RESTORE COMPLETED SUCCESSFULLY."
