$ErrorActionPreference = 'Stop'
$reviewRoot = Split-Path -Parent $PSScriptRoot
$reviewLogDir = Join-Path $reviewRoot '_codex_artifacts/local-services'
New-Item -ItemType Directory -Path $reviewLogDir -Force | Out-Null
$nodePath = (Get-Command node).Source

function Start-OutwiseService($name, $port, $directory, $arguments, $environment = @{}) {
  if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
    Write-Output "$name already has a listener on port $port."
    return
  }
  $parameters = @{
    FilePath = $nodePath
    ArgumentList = $arguments
    WorkingDirectory = (Join-Path $reviewRoot $directory)
    WindowStyle = 'Hidden'
    RedirectStandardOutput = (Join-Path $reviewLogDir "$name.stdout.log")
    RedirectStandardError = (Join-Path $reviewLogDir "$name.stderr.log")
    PassThru = $true
  }
  $savedEnvironment = @{}
  try {
    foreach ($key in $environment.Keys) {
      $savedEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
      [Environment]::SetEnvironmentVariable($key, $environment[$key], 'Process')
    }
    $process = Start-Process @parameters
    Write-Output "$name started as process $($process.Id)."
  } finally {
    foreach ($key in $savedEnvironment.Keys) { [Environment]::SetEnvironmentVariable($key, $savedEnvironment[$key], 'Process') }
  }
}

docker start speakingwise-postgres speakingwise-redis speakingwise-minio speakingwise-ui-review-redis | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and verify the existing local infrastructure containers.' }
$writingEnvironment = @{ PORT = '3000' }
$speakingEnvironment = @{ PORT = '3002' }
$mediaProbe = Get-Command ffprobe -ErrorAction SilentlyContinue
if ($mediaProbe) { $speakingEnvironment.FFPROBE_PATH = $mediaProbe.Source; $writingEnvironment.FFPROBE_PATH = $mediaProbe.Source }
Start-OutwiseService 'writing-api' 3000 'server' @('dist/src/main.js') $writingEnvironment
Start-OutwiseService 'speaking-api' 3002 'speaking/apps/api' @('dist/main.js') $speakingEnvironment
Start-OutwiseService 'writing-web' 5196 'client' @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5196') @{ VITE_API_URL = 'http://127.0.0.1:3000' }
Start-OutwiseService 'speaking-web' 5174 'speaking/apps/web' @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5174')
Start-OutwiseService 'ui-review' 5198 '.' @('scripts/serve-ui-review.cjs')
Write-Output 'Website: http://127.0.0.1:5196/  UI review: http://127.0.0.1:5198/'
