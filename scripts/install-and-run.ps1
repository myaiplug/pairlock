# PAIRLOCK / Liminal Edge – local web instance installer (Windows)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "==> PAIRLOCK / Liminal Edge installer" -ForegroundColor Cyan
Write-Host "    $(Get-Location)"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js 18+ required: https://nodejs.org" -ForegroundColor Red
  exit 1
}

Write-Host "==> npm install"
npm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not (Test-Path ".env.local")) {
  Copy-Item ".env.example" ".env.local"
  Write-Host "Created .env.local – add Kalshi demo keys for live paper trading" -ForegroundColor Yellow
}

Write-Host "==> starting http://localhost:3000 (LIMINAL tab)" -ForegroundColor Green
npm run dev
