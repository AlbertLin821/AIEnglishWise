param(
  [string]$WritingDatabase = 'writewise_ui_development',
  [string]$SpeakingDatabase = 'speakingwise'
)
$ErrorActionPreference = 'Stop'
$backupWorkspace = Split-Path -Parent $PSScriptRoot
foreach ($databaseName in @($WritingDatabase, $SpeakingDatabase)) {
  if ($databaseName -notmatch '^[a-zA-Z0-9_]+$') { throw 'Database names may contain only letters, numbers and underscores.' }
}
if (Get-NetTCPConnection -State Listen -LocalPort 3000,3002 -ErrorAction SilentlyContinue) { throw 'Stop the Writing and Speaking APIs before taking a coordinated database/media backup.' }
$backupName = 'outwise-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + ([guid]::NewGuid().ToString('N').Substring(0,6))
$backupDirectory = Join-Path $backupWorkspace ('.secrets/backups/' + $backupName)
New-Item -ItemType Directory -Path $backupDirectory | Out-Null
$sourceCounts = @()
foreach ($databaseName in @($WritingDatabase, $SpeakingDatabase)) {
  $tables = $(if ($databaseName -eq $WritingDatabase) { @('students','exam_sessions','answers','writing_snapshots','ai_revision_attempts') } else { @('users','attempts','recordings','scores','discussion_rounds') })
  foreach ($table in $tables) {
    $count = docker exec speakingwise-postgres psql -U speakingwise -d $databaseName -At -c ('SELECT count(*) FROM ' + $table)
    if ($LASTEXITCODE -ne 0) { throw ('Source history count failed: ' + $table) }
    $sourceCounts += @{ database = $databaseName; table = $table; rows = [long]$count }
  }
  $containerDump = '/tmp/' + $backupName + '-' + $databaseName + '.dump'
  docker exec speakingwise-postgres pg_dump -U speakingwise -d $databaseName -Fc -f $containerDump
  if ($LASTEXITCODE -ne 0) { throw ('Database dump failed: ' + $databaseName) }
  docker cp ('speakingwise-postgres:' + $containerDump) (Join-Path $backupDirectory ($databaseName + '.dump'))
  if ($LASTEXITCODE -ne 0) { throw 'Could not retrieve database dump.' }
}
$writingUploads = Join-Path $backupWorkspace 'server/uploads'
if (Test-Path -LiteralPath $writingUploads) { Copy-Item -LiteralPath $writingUploads -Destination (Join-Path $backupDirectory 'writing-uploads') -Recurse }
docker cp 'speakingwise-minio:/data' (Join-Path $backupDirectory 'speaking-storage')
if ($LASTEXITCODE -ne 0) { throw 'Could not copy speaking media storage.' }
$backupAbsolute = (Resolve-Path -LiteralPath $backupDirectory).Path
$files = Get-ChildItem -LiteralPath $backupAbsolute -File -Recurse | ForEach-Object {
  @{ path = $_.FullName.Substring($backupAbsolute.Length + 1); bytes = $_.Length; sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
}
$manifest = @{ version = 'outwise-backup-v1'; createdAt = (Get-Date).ToUniversalTime().ToString('o'); coordinated = $true; writingDatabase = $WritingDatabase; speakingDatabase = $SpeakingDatabase; sourceCounts = $sourceCounts; files = @($files); environmentFilesIncluded = $false; storageInternalMetadataIncluded = $true; retention = 'Manual retention; no automated expiry or purge. Keep access restricted.' }
[System.IO.File]::WriteAllText((Join-Path $backupAbsolute 'manifest.json'), ($manifest | ConvertTo-Json -Depth 8), [System.Text.UTF8Encoding]::new($false))
Write-Output ('Backup saved: ' + $backupAbsolute)
Write-Output 'Environment files are excluded. The backup contains private student records, media and storage metadata; do not include it in the offline UI review package.'
