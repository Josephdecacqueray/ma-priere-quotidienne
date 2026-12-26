# =========================================================
# Lanceur local tout-en-un — Ma prière quotidienne (V17)
# - Garde node_modules, .wrangler et la base D1 locale HORS Google Drive
#   (dans %USERPROFILE%\.mpq-local-runtime)
# - Applique les migrations D1 locales (0001..0007)
# - Démarre le Worker Cloudflare local (127.0.0.1:8787)
# - Démarre le site & /admin sur http://127.0.0.1:4173/
# =========================================================

$ErrorActionPreference = 'Stop'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:USERPROFILE ".mpq-local-runtime"
$D1StateDir = Join-Path $RuntimeDir "d1-state"
$WorkerRunDir = Join-Path $RuntimeDir "worker-run"
$WranglerBin = Join-Path $RuntimeDir "worker-tools\node_modules\.bin\wrangler.cmd"
$WorkerDir = Join-Path $ProjectDir "worker"

if (-not (Test-Path $WranglerBin)) {
  Write-Host "Installation locale de Wrangler hors Google Drive..." -ForegroundColor Cyan
  $ToolsDir = Join-Path $RuntimeDir "worker-tools"
  New-Item -ItemType Directory -Force -Path $ToolsDir | Out-Null
  Copy-Item (Join-Path $WorkerDir "package.json") $ToolsDir -Force
  Copy-Item (Join-Path $WorkerDir "package-lock.json") $ToolsDir -Force
  Push-Location $ToolsDir
  npm ci --no-audit --no-fund
  Pop-Location
}

New-Item -ItemType Directory -Force -Path $D1StateDir, $WorkerRunDir | Out-Null

# Genere un wrangler.toml de runtime HORS Google Drive pointant sur les sources du Bureau
$WorkerMainFwd = (Join-Path $WorkerDir "src\index.js") -replace '\\', '/'
$MigrationsFwd = (Join-Path $WorkerDir "migrations") -replace '\\', '/'
$tomlContent = (Get-Content -LiteralPath (Join-Path $WorkerDir "wrangler.toml") -Raw) `
  -replace 'main\s*=\s*"[^"]+"', "main = `"$WorkerMainFwd`"" `
  -replace 'migrations_dir\s*=\s*"[^"]+"', "migrations_dir = `"$MigrationsFwd`""
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $WorkerRunDir "wrangler.toml"), $tomlContent, $utf8NoBom)

$DevVarsSrc = Join-Path $WorkerDir ".dev.vars"
$DevVarsDst = Join-Path $WorkerRunDir ".dev.vars"
if (Test-Path $DevVarsSrc) {
  Copy-Item -LiteralPath $DevVarsSrc -Destination $DevVarsDst -Force
}

Write-Host "1/3 Application des migrations D1 locales..." -ForegroundColor Cyan
Push-Location $WorkerRunDir
& $WranglerBin d1 migrations apply ma_priere_db --local --persist-to $D1StateDir
Pop-Location

Write-Host "2/3 Demarrage du Worker API local (http://127.0.0.1:8787)..." -ForegroundColor Cyan
$workerProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "`"$WranglerBin`" dev --local --ip 127.0.0.1 --port 8787 --var ENVIRONMENT:development --persist-to `"$D1StateDir`"" `
  -WorkingDirectory $WorkerRunDir `
  -PassThru -NoNewWindow

# Attente active de /health (jusqu'a 20 s) pour eviter tout 503 transitoire au demarrage
$workerReady = $false
for ($i = 0; $i -lt 40; $i++) {
  if ($workerProc.HasExited) { break }
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8787/health" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    if ($resp.StatusCode -eq 200) {
      $workerReady = $true
      break
    }
  } catch { }
  Start-Sleep -Milliseconds 500
}
if (-not $workerReady) {
  Write-Warning "Le Worker API local n'a pas encore repondu sur /health ; demarrage du serveur statique malgre tout."
}

Write-Host "3/3 Demarrage du serveur local Site + Admin (http://127.0.0.1:4173)..." -ForegroundColor Green
try {
  node (Join-Path $ProjectDir "scripts\local-dev-server.mjs")
} finally {
  if ($workerProc -and -not $workerProc.HasExited) {
    cmd /c "taskkill /PID $($workerProc.Id) /T /F" 2>$null | Out-Null
  }
}
