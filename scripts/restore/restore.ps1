<#
.SYNOPSIS
  Phục hồi và diễn tập kiểm chứng bản sao lưu PostgreSQL + Garage Object Storage.
  - MẶC ĐỊNH chạy ở chế độ diễn tập cô lập (-TestMode):
    1) Kiểm tra SHA-256 của bản dump PostgreSQL và toàn bộ file ảnh Garage.
    2) Phục hồi PostgreSQL vào database tạm riêng biệt (`webshop_v2_restore_verify_<ts>`).
    3) Diễn tập nạp toàn bộ object lên Garage trong không gian khóa cô lập (`__restore_rehearsal_<ts>/...`),
       đọc ngược kiểm tra SHA-256 round-trip, và đối chiếu 100% ảnh sản phẩm (detail + thumbnail) từ database tạm!
    4) Tự động dọn sạch database tạm và các khóa diễn tập trên Garage.
  - Khi chạy phục hồi thật (-LiveRestore -ConfirmToken "RESTORE-LIVE"):
    1) Nạp và xác minh toàn bộ ảnh lên Garage TRƯỚC (tránh lỗi giữa chừng làm sản phẩm/đơn hàng trỏ tới ảnh thiếu).
    2) Chạy `pg_restore --single-transaction` nguyên tử vào PostgreSQL.
    3) Đối chiếu toàn bộ ảnh sản phẩm đang hoạt động trong PostgreSQL tồn tại thực tế trên Garage.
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
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$HelperScriptHost = Join-Path $RepoRoot "scripts\backup\s3-archive-helper.mjs"
$SnapshotDir = Resolve-Path $BackupDir
$ManifestPath = Join-Path $SnapshotDir "backup-manifest.json"

if (-not (Test-Path $ManifestPath)) {
  throw "Không tìm thấy backup-manifest.json trong thư mục: $SnapshotDir"
}
if (-not (Test-Path $HelperScriptHost)) {
  throw "Không tìm thấy s3-archive-helper.mjs tại: $HelperScriptHost"
}

$Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
$DumpPath = Join-Path $SnapshotDir ($Manifest.postgresql.file -replace "/", "\")
if (-not (Test-Path $DumpPath)) {
  throw "Không tìm thấy file dump PostgreSQL: $DumpPath"
}

Write-Host "[1/5] Xác minh mã băm toàn vẹn SHA-256 của bản sao lưu PostgreSQL..."
$ActualPgHash = (Get-FileHash -Path $DumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($ActualPgHash -ne $Manifest.postgresql.sha256) {
  throw "SAI LỆCH CHECKSUM PostgreSQL! Expected=$($Manifest.postgresql.sha256), Actual=$ActualPgHash"
}
Write-Host "      -> Checksum PostgreSQL khớp 100% ($ActualPgHash)."

Write-Host "[2/5] Xác minh toàn vẹn toàn bộ objects & SHA-256 của Garage Object Storage..."
$GarageDir = Join-Path $SnapshotDir "garage"
$GarageManifestPath = Join-Path $GarageDir "garage-manifest.json"
if (-not (Test-Path $GarageManifestPath)) {
  throw "Không tìm thấy garage-manifest.json tại: $GarageManifestPath"
}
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
Write-Host "      -> Đã xác minh toàn vẹn $VerifiedObjects/$($GarageManifest.totalObjects) Garage objects trên đĩa."

$ProductMediaKeysSql = @"
SELECT DISTINCT m.bucket || '|' || m.object_key
FROM media m
WHERE m.id IN (
  SELECT p.primary_media_id FROM products p WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL
  UNION
  SELECT pi.media_id FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE p.deleted_at IS NULL
)
OR m.parent_media_id IN (
  SELECT p.primary_media_id FROM products p WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL
  UNION
  SELECT pi.media_id FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE p.deleted_at IS NULL
)
ORDER BY 1;
"@

$BrokenMediaFkSql = "SELECT COUNT(*) FROM products p LEFT JOIN media m ON m.id = p.primary_media_id WHERE p.deleted_at IS NULL AND p.primary_media_id IS NOT NULL AND m.id IS NULL;"

$Timestamp = Get-Date -Format "yyyyMMddHHmmss"
$ContainerDumpTmp = "/tmp/restore_pg_$Timestamp.dump"
$ContainerGarageTmp = "/tmp/garage-restore-$Timestamp"
$ContainerHelperTmp = "/app/s3-archive-helper-runtime-$Timestamp.mjs"
$HostExpectedKeysTmp = Join-Path ([System.IO.Path]::GetTempPath()) "webshop-expected-media-$Timestamp.txt"

# Preflight: ensure Docker Engine and required containers are running before touching containers
$PrevEapCheck = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$null = docker info 2>$null
$DockerInfoExit = $LASTEXITCODE
$RunningContainers = if ($DockerInfoExit -eq 0) { @(docker ps --format "{{.Names}}" 2>$null) } else { @() }
$ErrorActionPreference = $PrevEapCheck

if ($DockerInfoExit -ne 0) {
  throw "Docker Engine hiện chưa chạy. Vui lòng khởi động Docker Desktop và chạy 'docker compose up -d' trước khi thực hiện phục hồi."
}
if (($RunningContainers -notcontains $PostgresContainer) -or ($RunningContainers -notcontains $BackendContainer)) {
  throw "Container '$PostgresContainer' hoặc '$BackendContainer' chưa chạy. Vui lòng chạy 'docker compose up -d' trước khi phục hồi."
}

if (-not $LiveRestore) {
  $TempDb = "${PostgresDb}_restore_verify_${Timestamp}"
  $RehearsalPrefix = "__restore_rehearsal_${Timestamp}"

  Write-Host "[3/5] Phục hồi diễn tập PostgreSQL (-TestMode) vào database tạm '$TempDb' (KHÔNG chạm database thật)..."
  $PrevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  docker cp $DumpPath "${PostgresContainer}:${ContainerDumpTmp}"
  if ($LASTEXITCODE -ne 0) { $ErrorActionPreference = $PrevEap; throw "Không thể copy file dump vào container '$PostgresContainer'." }
  docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "CREATE DATABASE `"$TempDb`";" | Out-Null
  if ($LASTEXITCODE -ne 0) { $ErrorActionPreference = $PrevEap; throw "Không thể tạo database tạm '$TempDb'." }

  try {
    docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -c "CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;" | Out-Null
    docker exec $PostgresContainer pg_restore -U $PostgresUser -d $TempDb --single-transaction --no-owner --no-privileges $ContainerDumpTmp
    if ($LASTEXITCODE -ne 0) {
      throw "pg_restore vào database kiểm thử '$TempDb' gặp lỗi."
    }

    $BrokenFkCount = ((docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -t -A -c $BrokenMediaFkSql) -join "").Trim()
    if ($BrokenFkCount -ne "0") {
      throw "Phát hiện $BrokenFkCount sản phẩm trỏ tới bản ghi media không tồn tại trong database phục hồi!"
    }

    $CountsSql = "SELECT 'users=' || (SELECT COUNT(*) FROM users) || ', categories=' || (SELECT COUNT(*) FROM categories) || ', products=' || (SELECT COUNT(*) FROM products) || ', media=' || (SELECT COUNT(*) FROM media) || ', orders=' || (SELECT COUNT(*) FROM orders);"
    $CountsSummary = ((docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -t -A -c $CountsSql) -join "").Trim()
    Write-Host "      -> Bản ghi PostgreSQL trong '$TempDb': $CountsSummary"

    $ExpectedMediaLines = docker exec $PostgresContainer psql -U $PostgresUser -d $TempDb -t -A -c $ProductMediaKeysSql
    if ($LASTEXITCODE -ne 0) {
      throw "Không thể truy vấn danh sách ảnh sản phẩm từ database tạm '$TempDb'."
    }
    $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($HostExpectedKeysTmp, @($ExpectedMediaLines), $Utf8NoBom)

    Write-Host "[4/5] Diễn tập phục hồi Garage Object Storage vào prefix cô lập '$RehearsalPrefix' & kiểm tra ảnh sản phẩm..."
    docker exec $BackendContainer node /app/bootstrap-garage.mjs | Out-Null
    docker cp $HelperScriptHost "${BackendContainer}:${ContainerHelperTmp}"
    docker cp $GarageDir "${BackendContainer}:${ContainerGarageTmp}"
    docker cp $HostExpectedKeysTmp "${BackendContainer}:${ContainerGarageTmp}/expected-product-media.txt"

    $RehearseOutput = docker exec $BackendContainer node $ContainerHelperTmp rehearse $ContainerGarageTmp $RehearsalPrefix "$ContainerGarageTmp/expected-product-media.txt"
    if ($LASTEXITCODE -ne 0) {
      throw "Diễn tập phục hồi Garage và đối chiếu ảnh sản phẩm thất bại!"
    }
    Write-Host "      -> Kết quả diễn tập Garage & ảnh sản phẩm: $RehearseOutput"
    Write-Host "[5/5] Đang dọn sạch môi trường diễn tập tạm thời..."
  } finally {
    $ErrorActionPreference = "Continue"
    if (Test-Path $HostExpectedKeysTmp) {
      Remove-Item -Force $HostExpectedKeysTmp -ErrorAction SilentlyContinue
    }
    $null = docker exec -u 0 $BackendContainer rm -rf $ContainerGarageTmp $ContainerHelperTmp 2>&1
    $null = docker exec $PostgresContainer rm -f $ContainerDumpTmp 2>&1
    $null = docker exec $PostgresContainer psql -U $PostgresUser -d postgres -c "DROP DATABASE IF EXISTS `"$TempDb`";" 2>&1
    $ErrorActionPreference = $PrevEap
    Write-Host "      -> Đã dọn sạch database tạm '$TempDb' và prefix diễn tập '$RehearsalPrefix'."
  }

  Write-Host "DIỄN TẬP PHỤC HỒI TOÀN DIỆN (POSTGRESQL + GARAGE + ẢNH SẢN PHẨM) THÀNH CÔNG 100% — DỮ LIỆU ĐANG CHẠY ĐƯỢC GIỮ NGUYÊN."
  exit 0
}

# Live restore safety gate
if ($ConfirmToken -ne "RESTORE-LIVE") {
  throw "CHẶN AN TOÀN: Để ghi đè lên database/storage đang hoạt động, bạn PHẢI xác nhận tường minh bằng tham số: -LiveRestore -ConfirmToken `"RESTORE-LIVE`""
}

$PrevEapLive = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  Write-Host "[3/5] Phục hồi và xác minh toàn bộ ảnh Garage Object Storage TRƯỚC khi cắt chuyển PostgreSQL..."
  docker exec $BackendContainer node /app/bootstrap-garage.mjs
  if ($LASTEXITCODE -ne 0) {
    throw "Khởi tạo bucket Garage thất bại; hủy phục hồi trước khi chạm vào PostgreSQL."
  }
  docker cp $HelperScriptHost "${BackendContainer}:${ContainerHelperTmp}"
  docker cp $GarageDir "${BackendContainer}:${ContainerGarageTmp}"

  $ImportOutput = docker exec $BackendContainer node $ContainerHelperTmp import $ContainerGarageTmp
  if ($LASTEXITCODE -ne 0) {
    throw "Phục hồi Garage objects thất bại; PostgreSQL đang chạy vẫn nguyên vẹn chưa bị ghi đè."
  }
  Write-Host "      -> Đã nạp và xác minh Garage objects thành công: $ImportOutput"

  Write-Host "[4/5] Phục hồi nguyên tử PostgreSQL (--single-transaction) vào database '$PostgresDb'..."
  docker cp $DumpPath "${PostgresContainer}:${ContainerDumpTmp}"
  docker exec $PostgresContainer pg_restore -U $PostgresUser -d $PostgresDb --single-transaction --clean --if-exists --no-owner --no-privileges $ContainerDumpTmp
  if ($LASTEXITCODE -ne 0) {
    throw "pg_restore nguyên tử thất bại (transaction đã được rollback)."
  }

  Write-Host "[5/5] Đối chiếu 100% ảnh của sản phẩm sau phục hồi tồn tại thực tế trên Garage..."
  $BrokenLiveFk = ((docker exec $PostgresContainer psql -U $PostgresUser -d $PostgresDb -t -A -c $BrokenMediaFkSql) -join "").Trim()
  if ($BrokenLiveFk -ne "0") {
    throw "Cảnh báo toàn vẹn: có $BrokenLiveFk sản phẩm thiếu bản ghi media sau phục hồi!"
  }

  $LiveMediaLines = docker exec $PostgresContainer psql -U $PostgresUser -d $PostgresDb -t -A -c $ProductMediaKeysSql
  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($HostExpectedKeysTmp, @($LiveMediaLines), $Utf8NoBom)
  docker cp $HostExpectedKeysTmp "${BackendContainer}:${ContainerGarageTmp}/expected-product-media.txt"

  $VerifyLiveOutput = docker exec $BackendContainer node $ContainerHelperTmp verify-keys "$ContainerGarageTmp/expected-product-media.txt"
  if ($LASTEXITCODE -ne 0) {
    throw "Đối chiếu ảnh sản phẩm trên Garage sau phục hồi thất bại!"
  }
  Write-Host "      -> Đã xác minh toàn bộ ảnh sản phẩm sau phục hồi: $VerifyLiveOutput"
} finally {
  $ErrorActionPreference = "Continue"
  if (Test-Path $HostExpectedKeysTmp) {
    Remove-Item -Force $HostExpectedKeysTmp -ErrorAction SilentlyContinue
  }
  $null = docker exec $PostgresContainer rm -f $ContainerDumpTmp 2>&1
  $null = docker exec -u 0 $BackendContainer rm -rf $ContainerGarageTmp $ContainerHelperTmp 2>&1
  $ErrorActionPreference = $PrevEapLive
}

Write-Host "PHỤC HỒI TRỰC TIẾP (LIVE RESTORE) VÀ XÁC MINH ẢNH SẢN PHẨM HOÀN TẤT THÀNH CÔNG."
