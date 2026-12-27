#!/bin/sh
# ==============================================================================
# Julie WebShop 2.0 — Safe Restore & Full Rehearsal Script (Linux / macOS / WSL)
# - Mặc định (--test-mode):
#   1) Kiểm tra SHA-256 của bản dump PostgreSQL và toàn bộ file Garage.
#   2) Phục hồi PostgreSQL vào database tạm cô lập.
#   3) Diễn tập phục hồi toàn bộ ảnh vào Garage dưới prefix cô lập (__restore_rehearsal_<ts>),
#      đọc ngược kiểm tra SHA-256 round-trip, và xác minh 100% ảnh sản phẩm của DB tạm!
#   4) Dọn sạch database tạm và các object diễn tập.
# - Chế độ phục hồi thật (--live-restore RESTORE-LIVE):
#   1) Nạp và xác minh toàn bộ ảnh Garage TRƯỚC khi chạm vào PostgreSQL.
#   2) Chạy pg_restore --single-transaction nguyên tử vào PostgreSQL.
#   3) Đối chiếu toàn bộ ảnh sản phẩm tồn tại trên Garage sau phục hồi.
# ==============================================================================
set -eu

BACKUP_DIR="${1:-}"
MODE="${2:---test-mode}"
CONFIRM="${3:-}"

if [ -z "$BACKUP_DIR" ] || [ ! -f "$BACKUP_DIR/backup-manifest.json" ]; then
  echo "Usage: ./restore.sh <backup-snapshot-dir> [--test-mode | --live-restore RESTORE-LIVE]"
  exit 1
fi

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
REPO_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"
HELPER_SCRIPT="$REPO_ROOT/scripts/backup/s3-archive-helper.mjs"

if [ ! -f "$HELPER_SCRIPT" ]; then
  echo "Missing helper script: $HELPER_SCRIPT"
  exit 1
fi

PG_CONTAINER="${PG_CONTAINER:-webshop-postgres}"
BACKEND_CONTAINER="${BACKEND_CONTAINER:-webshop-backend}"
PG_USER="${POSTGRES_USER:-webshop_app}"
PG_DB="${POSTGRES_DB:-webshop_v2}"
DUMP_FILE="$BACKUP_DIR/postgres/${PG_DB}.dump"
GARAGE_DIR="$BACKUP_DIR/garage"

if [ ! -f "$DUMP_FILE" ]; then
  echo "Missing PostgreSQL dump file: $DUMP_FILE"
  exit 1
fi

if [ ! -f "$GARAGE_DIR/garage-manifest.json" ]; then
  echo "Missing Garage manifest file: $GARAGE_DIR/garage-manifest.json"
  exit 1
fi

echo "[1/5] Verifying PostgreSQL dump SHA-256 checksum..."
if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_PG_HASH="$(sha256sum "$DUMP_FILE" | awk '{print tolower($1)}')"
elif command -v shasum >/dev/null 2>&1; then
  ACTUAL_PG_HASH="$(shasum -a 256 "$DUMP_FILE" | awk '{print tolower($1)}')"
else
  echo "Neither sha256sum nor shasum is available to verify dump integrity."
  exit 1
fi

EXPECTED_PG_HASH="$(grep -i '"sha256"' "$BACKUP_DIR/backup-manifest.json" | head -n 1 | sed -E 's/.*"sha256"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/' | tr '[:upper:]' '[:lower:]')"
if [ -z "$EXPECTED_PG_HASH" ] || [ "$ACTUAL_PG_HASH" != "$EXPECTED_PG_HASH" ]; then
  echo "CHECKSUM MISMATCH for PostgreSQL dump! Expected=$EXPECTED_PG_HASH, Actual=$ACTUAL_PG_HASH"
  exit 1
fi
echo "      -> PostgreSQL SHA-256 verified ($ACTUAL_PG_HASH)."

PRODUCT_MEDIA_SQL="SELECT DISTINCT m.bucket || '|' || m.object_key FROM media m WHERE m.id IN (SELECT p.primary_media_id FROM products p WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL UNION SELECT pi.media_id FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE p.deleted_at IS NULL) OR m.parent_media_id IN (SELECT p.primary_media_id FROM products p WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL UNION SELECT pi.media_id FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE p.deleted_at IS NULL) ORDER BY 1;"
BROKEN_FK_SQL="SELECT COUNT(*) FROM products p LEFT JOIN media m ON m.id = p.primary_media_id WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL AND m.id IS NULL;"

TS="$(date +%Y%m%d%H%M%S)"
TMP_DUMP="/tmp/restore_pg_${TS}.dump"
TMP_GARAGE="/tmp/garage-restore-${TS}"
TMP_HELPER="/app/s3-archive-helper-runtime-${TS}.mjs"
HOST_EXPECTED_KEYS="/tmp/webshop-expected-media-${TS}.txt"

if [ "$MODE" != "--live-restore" ]; then
  TEMP_DB="${PG_DB}_restore_verify_${TS}"
  REHEARSAL_PREFIX="__restore_rehearsal_${TS}"

  cleanup_test() {
    rm -f "$HOST_EXPECTED_KEYS" >/dev/null 2>&1 || true
    docker exec -u 0 "$BACKEND_CONTAINER" rm -rf "$TMP_GARAGE" "$TMP_HELPER" >/dev/null 2>&1 || true
    docker exec "$PG_CONTAINER" rm -f "$TMP_DUMP" >/dev/null 2>&1 || true
    docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$TEMP_DB\";" >/dev/null 2>&1 || true
  }
  trap cleanup_test EXIT

  echo "[2/5] Restoring PostgreSQL into isolated temporary database '$TEMP_DB'..."
  docker cp "$DUMP_FILE" "${PG_CONTAINER}:${TMP_DUMP}"
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$TEMP_DB\";" >/dev/null
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -c "CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;" >/dev/null
  docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TEMP_DB" --single-transaction --no-owner --no-privileges "$TMP_DUMP"

  echo "[3/5] Auditing restored database counts and product-image foreign keys..."
  BROKEN_COUNT="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -t -A -c "$BROKEN_FK_SQL" | tr -d '[:space:]')"
  if [ "$BROKEN_COUNT" != "0" ]; then
    echo "INTEGRITY ERROR: $BROKEN_COUNT active product(s) reference missing media rows!"
    exit 1
  fi

  COUNTS_SUMMARY="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -t -A -c "SELECT 'users=' || (SELECT COUNT(*) FROM users) || ', categories=' || (SELECT COUNT(*) FROM categories) || ', products=' || (SELECT COUNT(*) FROM products) || ', media=' || (SELECT COUNT(*) FROM media) || ', orders=' || (SELECT COUNT(*) FROM orders);")"
  echo "      -> Restored DB counts: $COUNTS_SUMMARY"

  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$TEMP_DB" -t -A -c "$PRODUCT_MEDIA_SQL" > "$HOST_EXPECTED_KEYS"

  echo "[4/5] Rehearsing Garage S3 restore under '$REHEARSAL_PREFIX' & verifying all product images..."
  docker exec "$BACKEND_CONTAINER" node /app/bootstrap-garage.mjs >/dev/null
  docker cp "$HELPER_SCRIPT" "${BACKEND_CONTAINER}:${TMP_HELPER}"
  docker cp "$GARAGE_DIR" "${BACKEND_CONTAINER}:${TMP_GARAGE}"
  docker cp "$HOST_EXPECTED_KEYS" "${BACKEND_CONTAINER}:${TMP_GARAGE}/expected-product-media.txt"
  REHEARSE_OUT="$(docker exec "$BACKEND_CONTAINER" node "$TMP_HELPER" rehearse "$TMP_GARAGE" "$REHEARSAL_PREFIX" "$TMP_GARAGE/expected-product-media.txt")"
  echo "      -> Garage rehearsal & product-image check: $REHEARSE_OUT"

  echo "[5/5] Cleaning up temporary database '$TEMP_DB' and rehearsal objects..."
  echo "SAFE FULL REHEARSAL (POSTGRESQL + GARAGE + PRODUCT IMAGES) SUCCEEDED — LIVE DATA UNTOUCHED."
  exit 0
fi

if [ "$CONFIRM" != "RESTORE-LIVE" ]; then
  echo "SAFETY BLOCK: Live restore requires '--live-restore RESTORE-LIVE'."
  exit 1
fi

cleanup_live() {
  rm -f "$HOST_EXPECTED_KEYS" >/dev/null 2>&1 || true
  docker exec "$PG_CONTAINER" rm -f "$TMP_DUMP" >/dev/null 2>&1 || true
  docker exec -u 0 "$BACKEND_CONTAINER" rm -rf "$TMP_GARAGE" "$TMP_HELPER" >/dev/null 2>&1 || true
}
trap cleanup_live EXIT

echo "[2/5] Importing and verifying Garage buckets & objects FIRST (before PostgreSQL cutover)..."
docker exec "$BACKEND_CONTAINER" node /app/bootstrap-garage.mjs
docker cp "$HELPER_SCRIPT" "${BACKEND_CONTAINER}:${TMP_HELPER}"
docker cp "$GARAGE_DIR" "${BACKEND_CONTAINER}:${TMP_GARAGE}"
IMPORT_OUT="$(docker exec "$BACKEND_CONTAINER" node "$TMP_HELPER" import "$TMP_GARAGE")"
echo "      -> Garage import verified: $IMPORT_OUT"

echo "[3/5] Atomically restoring PostgreSQL database '$PG_DB' (--single-transaction)..."
docker cp "$DUMP_FILE" "${PG_CONTAINER}:${TMP_DUMP}"
docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$PG_DB" --single-transaction --clean --if-exists --no-owner --no-privileges "$TMP_DUMP"

echo "[4/5] Cross-checking active product media foreign keys and Garage objects..."
BROKEN_LIVE="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -t -A -c "$BROKEN_FK_SQL" | tr -d '[:space:]')"
if [ "$BROKEN_LIVE" != "0" ]; then
  echo "INTEGRITY ERROR: $BROKEN_LIVE active product(s) reference missing media rows after live restore!"
  exit 1
fi

docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -t -A -c "$PRODUCT_MEDIA_SQL" > "$HOST_EXPECTED_KEYS"
docker cp "$HOST_EXPECTED_KEYS" "${BACKEND_CONTAINER}:${TMP_GARAGE}/expected-product-media.txt"
VERIFY_OUT="$(docker exec "$BACKEND_CONTAINER" node "$TMP_HELPER" verify-keys "$TMP_GARAGE/expected-product-media.txt")"
echo "      -> Post-restore product image verification: $VERIFY_OUT"

echo "[5/5] Finalizing cleanup..."
echo "LIVE RESTORE AND PRODUCT IMAGE VERIFICATION COMPLETED SUCCESSFULLY."
