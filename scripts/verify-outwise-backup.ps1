param([Parameter(Mandatory=$true)][string]$BackupDirectory)
$ErrorActionPreference = 'Stop'
$backupAbsolute = (Resolve-Path -LiteralPath $BackupDirectory).Path
$manifest = Get-Content -LiteralPath (Join-Path $backupAbsolute 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.version -ne 'outwise-backup-v1' -or !$manifest.coordinated) { throw 'Unsupported or uncoordinated backup.' }
foreach ($entry in $manifest.files) {
  $target = [System.IO.Path]::GetFullPath((Join-Path $backupAbsolute $entry.path))
  if (!$target.StartsWith($backupAbsolute + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Backup manifest path is outside its directory.' }
  if (!(Test-Path -LiteralPath $target -PathType Leaf) -or (Get-Item -LiteralPath $target).Length -ne $entry.bytes -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $entry.sha256) { throw ('Backup integrity failed: ' + $entry.path) }
}
$restoreTag = (Get-Date -Format 'yyyyMMddHHmmss') + '_' + ([guid]::NewGuid().ToString('N').Substring(0,6))
$reports = @()
foreach ($sourceName in @($manifest.writingDatabase, $manifest.speakingDatabase)) {
  if ($sourceName -notmatch '^[a-zA-Z0-9_]+$') { throw 'Invalid source database name.' }
  $restoreName = 'outwise_restorecheck_' + $restoreTag + '_' + $(if ($sourceName -eq $manifest.writingDatabase) { 'w' } else { 's' })
  $containerDump = '/tmp/' + $restoreName + '.dump'
  docker cp (Join-Path $backupAbsolute ($sourceName + '.dump')) ('speakingwise-postgres:' + $containerDump)
  if ($LASTEXITCODE -ne 0) { throw 'Could not stage restore dump.' }
  docker exec speakingwise-postgres createdb -U speakingwise $restoreName
  if ($LASTEXITCODE -ne 0) { throw 'Restore target already exists or could not be created. Existing databases are never overwritten.' }
  docker exec speakingwise-postgres pg_restore -U speakingwise -d $restoreName --no-owner --exit-on-error $containerDump
  if ($LASTEXITCODE -ne 0) { throw ('Restore failed; isolated database retained for diagnosis: ' + $restoreName) }
  $counts = @($manifest.sourceCounts | Where-Object { $_.database -eq $sourceName })
  if (!$counts.Count) { throw 'Backup lacks source row counts; cannot verify restored history.' }
  foreach ($entry in $counts) {
    if ($entry.table -notmatch '^[a-z_]+$') { throw 'Invalid table name in manifest.' }
    $count = docker exec speakingwise-postgres psql -U speakingwise -d $restoreName -At -c ('SELECT count(*) FROM ' + $entry.table)
    if ($LASTEXITCODE -ne 0 -or [long]$count -ne [long]$entry.rows) { throw ('Restored history count mismatch: ' + $entry.table) }
    $reports += @{ source = $sourceName; restoredDatabase = $restoreName; historyTable = $entry.table; sourceRows = [long]$entry.rows; restoredRows = [long]$count }
  }
}
$report = @{ checkedAt = (Get-Date).ToUniversalTime().ToString('o'); integrity = 'all files SHA256 matched'; liveDatabasesModified = $false; mediaRestoredToLiveStorage = $false; media = 'Backup media hashes verified; live object storage was not overwritten.'; databases = $reports }
[System.IO.File]::WriteAllText((Join-Path $backupAbsolute 'restore-verification.json'), ($report | ConvertTo-Json -Depth 8), [System.Text.UTF8Encoding]::new($false))
Write-Output ($report | ConvertTo-Json -Depth 8)
