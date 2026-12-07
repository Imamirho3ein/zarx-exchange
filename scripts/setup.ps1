#Requires -Version 5.1
<#
.SYNOPSIS
    Creates a local .env with strong random secrets for ZarX Exchange.
.DESCRIPTION
    Refuses to overwrite an existing .env. Passwords are generated as hex so
    they can be embedded in a PostgreSQL connection URL without escaping.
#>
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $root ".env"
$templatePath = Join-Path $root ".env.example"

if (Test-Path $envPath) {
    Write-Host ".env already exists at $envPath - leaving it untouched." -ForegroundColor Yellow
    exit 0
}

if (-not (Test-Path $templatePath)) {
    throw ".env.example not found at $templatePath"
}

function New-HexSecret([int]$bytes) {
    $buffer = New-Object byte[] $bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($buffer)
    }
    finally {
        $rng.Dispose()
    }
    return -join ($buffer | ForEach-Object { $_.ToString("x2") })
}

$postgresPassword = New-HexSecret 24
$jwtSecret = New-HexSecret 48

$content = Get-Content -Path $templatePath -Raw
$content = $content.Replace("REPLACE_WITH_LONG_RANDOM_PASSWORD", $postgresPassword)
$content = $content.Replace("REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS", $jwtSecret)

[System.IO.File]::WriteAllText($envPath, $content, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Created $envPath with fresh random secrets." -ForegroundColor Green
Write-Host "Next: docker compose up --build"
