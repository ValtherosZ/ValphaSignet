# PowerShell version of dev.sh — loads .env and starts the Go RSI service.
# Usage:  Copy-Item .env.example .env  →  edit .env  →  .\dev.ps1

$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
            $key = $matches[1].Trim()
            $val = $matches[2].Trim()
            Set-Item -Path "Env:$key" -Value $val
        }
    }
    Write-Host "Loaded .env" -ForegroundColor Green
} else {
    Write-Host "No .env found. Run: Copy-Item .env.example .env" -ForegroundColor Red
    exit 1
}

$port = if ($env:PORT) { $env:PORT } else { "8787" }
Write-Host "Starting RSI service on :$port..." -ForegroundColor Cyan
go run ./cmd/server
