# Development startup: Docker -> infra services -> database -> apps
# Usage:  pwsh -File scripts/dev-up.ps1
#
# Messages are kept in ASCII on purpose: Windows PowerShell 5.1 reads
# BOM-less UTF-8 files as ANSI, which corrupts non-ASCII text.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Write-Step($message) {
  Write-Host "==> $message" -ForegroundColor Cyan
}

function Stop-Port($port) {
  $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($listener in $listeners) {
    $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
    if (-not $process) { continue }

    # Only stop our own dev servers. A Docker published port is owned by
    # com.docker.backend, and killing that would take the container down.
    if ($process.ProcessName -ne 'node') {
      Write-Host "    port $port is held by $($process.ProcessName), leaving it alone"
      continue
    }

    Write-Host "    stopping dev server $($process.ProcessName) ($($listener.OwningProcess)) on port $port"
    Stop-Process -Id $listener.OwningProcess -Force -ErrorAction SilentlyContinue
  }
}

Write-Step 'Checking Docker'
$dockerReady = $false
for ($i = 0; $i -lt 60; $i += 1) {
  $version = docker info --format '{{.ServerVersion}}' 2>$null
  if ($version) { $dockerReady = $true; break }
  if ($i -eq 0) {
    Write-Host 'Docker is not running, starting Docker Desktop...'
    Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe' -ArgumentList '-Autostart' -WindowStyle Hidden
  }
  Start-Sleep -Seconds 5
}

if (-not $dockerReady) {
  throw 'Docker did not start in time. Start Docker Desktop manually and try again.'
}
Write-Host "Docker ready: $version"

Write-Step 'Checking speaking ports 3002 and 5174'
foreach ($port in @(3002, 5174)) {
  if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $port is in use. Stop the speaking dev server before restarting."
  }
}
Start-Sleep -Seconds 2

Write-Step 'Starting infra services (postgres / redis / minio)'
docker compose -f infra/docker/docker-compose.yml --env-file .env up -d | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to start infra services.' }

Write-Step 'Waiting for PostgreSQL'
$dbReady = $false
for ($i = 0; $i -lt 60; $i += 1) {
  $status = docker inspect --format '{{.State.Health.Status}}' speakingwise-postgres 2>$null
  if ($status -eq 'healthy') { $dbReady = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $dbReady) { throw 'PostgreSQL did not become healthy in time.' }

Write-Step 'Applying database migrations'
# prisma generate rewrites the query engine DLL. On Windows it fails with EPERM
# when a running API still holds the file, so this step is best effort.
pnpm db:generate | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host '    prisma generate skipped (client already generated or API was running)' -ForegroundColor Yellow
}

pnpm db:deploy | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to apply database migrations.' }

Write-Step 'Starting web and api dev servers'
Write-Host 'Web: http://localhost:5174/speaking/'
Write-Host 'API: http://localhost:3002/api'
Write-Host 'Socket.IO: ws://localhost:3002/ws'
Write-Host 'MinIO console: http://localhost:9001 (minioadmin / minioadmin)'
Write-Host 'Demo account: student@speakingwise.ai / speakingwise2026'
Write-Host 'Press Ctrl+C to stop.'
pnpm dev
