<#
.SYNOPSIS
  Sao lưu toàn diện PostgreSQL (pg_dump -Fc) + Garage Object Storage (S3 API export) + Cấu hình hệ thống.
  Hỗ trợ lưu ra ổ đĩa ngoài, NAS hoặc thư mục tùy chỉnh (BACKUP_TARGET_DIR / -TargetDir).
  Tuyệt đối KHÔNG ghi lộ secret ra console log.
#>
param(
  [string]$TargetDir = "",
  [string]$PostgresContainer = "webshop-postgres",
  [string]$BackendContainer = "webshop-backend",
  [string]$PostgresUser = "webshop_app",
  [string]$PostgresDb = "webshop_v2"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")

# Read non-secret defaults from .env if present without printing values
$EnvFile = Join-Path $RepoRoot ".env"
$EnvMap = @{}
if (Test-Path $EnvFile) {
  Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $parts = $line.Split("=", 2)
      $k = $parts[0].Trim()
      $v = $parts[1].Trim().Trim('"').Trim("'")
      $EnvMap[$k] = $v
    }
  }
}

if (-not $TargetDir) {
  if ($EnvMap.ContainsKey("BACKUP_TARGET_DIR") -and $EnvMap["BACKUP_TARGET_DIR"]) {
    $TargetDir = $EnvMap["BACKUP_TARGET_DIR"]
  } else {
    $TargetDir = Join-Path $RepoRoot "backups"
  }
}
if (-not [System.IO.Path]::IsPathRooted($TargetDir)) {
  $TargetDir = Join-Path $RepoRoot $TargetDir
}

if ($EnvMap.ContainsKey("POSTGRES_USER") -and $EnvMap["POSTGRES_USER"]) {
  $PostgresUser = $EnvMap["POSTGRES_USER"]
}
if ($EnvMap.ContainsKey("POSTGRES_DB") -and $EnvMap["POSTGRES_DB"]) {
  $PostgresDb = $EnvMap["POSTGRES_DB"]
}

$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$SnapshotDir = Join-Path $TargetDir "webshop-backup-$Timestamp"
$PgDir = Join-Path $SnapshotDir "postgres"
$GarageDir = Join-Path $SnapshotDir "garage"
$ConfigDir = Join-Path $SnapshotDir "config"

New-Item -ItemType Directory -Force -Path $PgDir | Out-Null
New-Item -ItemType Directory -Force -Path $GarageDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

Write-Host "[1/4] Sao lưu PostgreSQL bằng pg_dump (-Fc) từ container '$PostgresContainer'..."
$ContainerDumpTmp = "/tmp/webshop_pg_$Timestamp.dump"
$HostDumpFile = Join-Path $PgDir "$PostgresDb.dump"

docker exec $PostgresContainer pg_dump -U $PostgresUser -d $PostgresDb -Fc -f $ContainerDumpTmp
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump thất bại trên container $PostgresContainer."
}

# Verify dump TOC inside container before copying
$TocLines = docker exec $PostgresContainer pg_restore --list $ContainerDumpTmp
if ($LASTEXITCODE -ne 0 -or -not $TocLines) {
  docker exec $PostgresContainer rm -f $ContainerDumpTmp | Out-Null
  throw "Kiểm tra cấu trúc pg_restore --list thất bại."
}

docker cp "${PostgresContainer}:${ContainerDumpTmp}" $HostDumpFile
docker exec $PostgresContainer rm -f $ContainerDumpTmp | Out-Null

if (-not (Test-Path $HostDumpFile) -or (Get-Item $HostDumpFile).Length -eq 0) {
  throw "File backup PostgreSQL trống hoặc không tồn tại."
}
$PgHash = (Get-FileHash -Path $HostDumpFile -Algorithm SHA256).Hash.ToLowerInvariant()
$PgSize = (Get-Item $HostDumpFile).Length
Write-Host "      -> Đã kiểm chứng pg_dump ($PgSize bytes, SHA-256: $PgHash)"

Write-Host "[2/4] Sao lưu nhất quán Garage Object Storage & Metadata qua S3 API..."
$BackendRunning = docker ps --filter "name=^/${BackendContainer}$" --format "{{.Names}}"
if ($BackendRunning -eq $BackendContainer) {
  $ContainerGarageTmp = "/tmp/garage-export-$Timestamp"
  docker exec $BackendContainer node /app/s3-archive-helper.mjs export $ContainerGarageTmp
  if ($LASTEXITCODE -ne 0) {
    throw "Export Garage qua S3 API từ container $BackendContainer thất bại."
  }
  docker cp "${BackendContainer}:${ContainerGarageTmp}/." $GarageDir
  docker exec $BackendContainer rm -rf $ContainerGarageTmp | Out-Null
} else {
  # Fallback for local dev stack when backend runs on host
  $env:S3_ENDPOINT = if ($EnvMap["S3_ENDPOINT"]) { $EnvMap["S3_ENDPOINT"] } else { "http://127.0.0.1:3900" }
  $env:S3_REGION = if ($EnvMap["S3_REGION"]) { $EnvMap["S3_REGION"] } else { "garage" }
  $env:S3_ACCESS_KEY = $EnvMap["S3_ACCESS_KEY"]
  $env:S3_SECRET_KEY = $EnvMap["S3_SECRET_KEY"]
  node (Join-Path $PSScriptRoot "s3-archive-helper.mjs") export $GarageDir
  if ($LASTEXITCODE -ne 0) {
    throw "Export Garage qua S3 API trên host thất bại."
  }
}

$GarageManifestPath = Join-Path $GarageDir "garage-manifest.json"
if (-not (Test-Path $GarageManifestPath)) {
  throw "Không tìm thấy garage-manifest.json sau khi export."
}
$GarageManifest = Get-Content $GarageManifestPath -Raw | ConvertFrom-Json
Write-Host "      -> Đã sao lưu $($GarageManifest.totalObjects) objects ($($GarageManifest.totalBytes) bytes) từ các bucket: $($GarageManifest.buckets -join ', ')"

Write-Host "[3/4] Sao lưu cấu hình phi nhạy cảm (docker-compose, nginx.conf, garage.toml, .env.example)..."
Copy-Item (Join-Path $RepoRoot "docker-compose.yml") (Join-Path $ConfigDir "docker-compose.yml") -Force
Copy-Item (Join-Path $RepoRoot ".env.example") (Join-Path $ConfigDir ".env.example") -Force
Copy-Item (Join-Path $RepoRoot "infrastructure\nginx\nginx.conf") (Join-Path $ConfigDir "nginx.conf") -Force
Copy-Item (Join-Path $RepoRoot "infrastructure\garage\garage.toml") (Join-Path $ConfigDir "garage.toml") -Force

Write-Host "[4/4] Tạo và xác thực backup-manifest.json..."
$ManifestObj = [ordered]@{
  version = "2.0.0"
  createdAt = (Get-Date).ToUniversalTime().ToString("o")
  verificationStatus = "VERIFIED"
  postgresql = [ordered]@{
    database = $PostgresDb
    file = "postgres/$PostgresDb.dump"
    sizeBytes = $PgSize
    sha256 = $PgHash
    tocEntries = $TocLines.Count
  }
  garage = [ordered]@{
    manifestFile = "garage/garage-manifest.json"
    buckets = $GarageManifest.buckets
    totalObjects = $GarageManifest.totalObjects
    totalBytes = $GarageManifest.totalBytes
  }
}

$ManifestJson = $ManifestObj | ConvertTo-Json -Depth 6
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $SnapshotDir "backup-manifest.json"), $ManifestJson, $Utf8NoBom)

Write-Host "HOÀN TẤT SAO LƯU AN TOÀN TẠI: $SnapshotDir"
