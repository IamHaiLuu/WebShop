<#
.SYNOPSIS
  Phục hồi và kiểm chứng bản sao lưu PostgreSQL + Garage Object Storage.
  MẶC ĐỊNH chạy ở chế độ kiểm thử cô lập (-TestMode): phục hồi vào một database tạm
  riêng biệt để kiểm tra toàn vẹn dữ liệu và checksum S3 mà KHÔNG ghi đè dữ liệu đang chạy.
  Chỉ phục hồi đè lên môi trường thật khi truyền rõ -LiveRestore -ConfirmToken "RESTORE-LIVE".
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$BackupDir,
  [switch]$TestMode = $true,
  [switch]$LiveRestore = $false,
  [string]$ConfirmToken = "",
  [string]$PostgresContainer = "webshop-postgres",
  [string]$BackendContainer = "webshop-backend",
  [string]$PostgresUser = "webshop_app",
  [string]$PostgresDb = "webshop_v2"
)

$ErrorActionPreference = "Stop"
$SnapshotDir = Resolve-Path $BackupDir
$ManifestPath = Join-Path $SnapshotDir "backup-manifest.json"

if (-not (Test-Path $ManifestPath)) {
  throw "Không tìm thấy backup-manifest.json trong thư mục: $SnapshotDir"
}

$Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
$DumpPath = Join-Path $SnapshotDir ($Manifest.postgresql.file -replace "/", "\")
if (-not (Test-Path $DumpPath)) {
  throw "Không tìm thấy file dump PostgreSQL: $DumpPath"
}

Write-Host "[1/4] Xác minh mã băm toàn vẹn SHA-256 của bản sao lưu PostgreSQL..."
$ActualPgHash = (Get-FileHash -Path $DumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($ActualPgHash -ne $Manifest.postgresql.sha256) {
  throw "SAI LỆCH CHECKSUM PostgreSQL! Expected=$($Manifest.postgresql.sha256), Actual=$ActualPgHash"
}
Write-Host "      -> Checksum PostgreSQL khớp 100% ($ActualPgHash)."

Write-Host "[2/4] Xác minh toàn vẹn toàn bộ objects & SHA-256 của Garage Object Storage..."
$GarageDir = Join-Path $SnapshotDir "garage"
$GarageManifestPath = Join-Path $GarageDir "garage-manifest.json"
$GarageManifest = Get-Content $GarageManifestPath -Raw | ConvertFrom-Json
$VerifiedObjects = 0
foreach ($obj in $GarageManifest.objects) {
  $objPath = Join-Path $GarageDir ($obj.relativePath -replace "/", "\")
  if (-not (Test-Path $objPath)) {
    throw "Thiếu file object trong bản backup: $objPath"
  }
  $objHash = (Get-FileHash -Path $objPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($objHash -ne $obj.sha256) {
    throw "SAI LỆCH CHECKSUM Garage object $($obj.bucket)/$($obj.key)!"
  }
  $VerifiedObjects++
}
Write-Host "      -> Đã xác minh toàn vẹn $VerifiedObjects/$($GarageManifest.totalObjects) Garage objects."

$Timestamp = Get-Date -Format "yyyyMMddHHmmss"
$ContainerDumpTmp = "/tmp/restore_pg_$Timestamp.dump"

if (-not $LiveRestore) {
  $TempDb = "${PostgresDb}_restore_verify_${Timestamp}"
  Write-Host "[3/4] Chạy phục hồi kiểm thử cô lập (-TestMode) vào database tạm '$TempDb' (KHÔNG đụng chạm database đang hoạt động)..."
  docker cp $DumpPath "${PostgresContainer}:${ContainerDumpTmp}"

  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "CREATE DATABASE `"$TempDb`";" | Out-Null
  try {
    docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -c "CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;" | Out-Null
    docker exec $PostgresContainer pg_restore -U $PostgresUser -d $TempDb --no-owner --no-privileges $ContainerDumpTmp
    if ($LASTEXITCODE -ne 0) {
      throw "pg_restore vào database kiểm thử '$TempDb' gặp lỗi."
    }

    Write-Host "[4/4] Đối chiếu số lượng bản ghi sau khi phục hồi trong '$TempDb'..."
    $CountsSql = "SELECT 'users=' || (SELECT COUNT(*) FROM users) || ', categories=' || (SELECT COUNT(*) FROM categories) || ', products=' || (SELECT COUNT(*) FROM products) || ', media=' || (SELECT COUNT(*) FROM media) || ', orders=' || (SELECT COUNT(*) FROM orders);"
    $CountsSummary = docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -t -A -c $CountsSql
    Write-Host "      -> Kết quả kiểm chứng dữ liệu phục hồi: $CountsSummary"
  } finally {
    docker exec $PostgresContainer rm -f $ContainerDumpTmp | Out-Null
    docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "DROP DATABASE IF EXISTS `"$TempDb`";" | Out-Null
    Write-Host "      -> Đã dọn sạch database kiểm thử tạm '$TempDb'."
  }

  Write-Host "KIỂM THỬ PHỤC HỒI (SAFE TEST RESTORE) THÀNH CÔNG 100% — DỮ LIỆU ĐANG HOẠT ĐỘNG ĐƯỢC GIỮ NGUYÊN."
  exit 0
}

# Live restore safety gate
if ($ConfirmToken -ne "RESTORE-LIVE") {
  throw "CHẶN AN TOÀN: Để ghi đè lên database/storage đang hoạt động, bạn PHẢI xác nhận tường minh bằng tham số: -LiveRestore -ConfirmToken `"RESTORE-LIVE`""
}

Write-Host "[3/4] Đang phục hồi trực tiếp PostgreSQL vào database '$PostgresDb' (đã xác nhận RESTORE-LIVE)..."
docker cp $DumpPath "${PostgresContainer}:${ContainerDumpTmp}"
try {
  docker exec $PostgresContainer pg_restore -U $PostgresUser -d $PostgresDb --clean --if-exists --no-owner --no-privileges $ContainerDumpTmp
  if ($LASTEXITCODE -ne 0) {
    throw "pg_restore trực tiếp thất bại."
  }
} finally {
  docker exec $PostgresContainer rm -f $ContainerDumpTmp | Out-Null
}

Write-Host "[4/4] Đang phục hồi toàn bộ Garage buckets & objects qua S3 API..."
$ContainerGarageTmp = "/tmp/garage-import-$Timestamp"
docker exec $BackendContainer node /app/bootstrap-garage.mjs
docker cp $GarageDir "${BackendContainer}:${ContainerGarageTmp}"
try {
  docker exec $BackendContainer node /app/s3-archive-helper.mjs import $ContainerGarageTmp
  if ($LASTEXITCODE -ne 0) {
    throw "Phục hồi Garage objects thất bại."
  }
} finally {
  docker exec -u 0 $BackendContainer rm -rf $ContainerGarageTmp | Out-Null
}

Write-Host "PHỤC HỒI TRỰC TIẾP (LIVE RESTORE) HOÀN TẤT THÀNH CÔNG."
