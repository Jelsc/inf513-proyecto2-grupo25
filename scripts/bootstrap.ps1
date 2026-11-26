$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$environmentFile = Join-Path $projectRoot '.env'
$environmentExample = Join-Path $projectRoot '.env.example'

Push-Location $projectRoot
try {
    if (-not (Test-Path -LiteralPath $environmentFile)) {
        Copy-Item -LiteralPath $environmentExample -Destination $environmentFile
    }

    & docker compose build api frontend
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron construir los servicios Docker.' }

    $lines = @(Get-Content -LiteralPath $environmentFile)
    $keyLine = $lines | Where-Object { $_ -match '^APP_KEY=' } | Select-Object -First 1
    if (-not $keyLine -or $keyLine -eq 'APP_KEY=') {
        $generatedKey = (& docker compose run --rm --no-deps -T api php artisan key:generate --show | Out-String).Trim()
        if ($LASTEXITCODE -ne 0 -or $generatedKey -notmatch '^base64:[A-Za-z0-9+/=]+$') {
            throw 'Laravel no pudo generar una clave de aplicación válida.'
        }

        if ($keyLine) {
            $lines = @($lines | ForEach-Object { if ($_ -match '^APP_KEY=') { "APP_KEY=$generatedKey" } else { $_ } })
        } else {
            $lines += "APP_KEY=$generatedKey"
        }

        $content = ($lines -join [Environment]::NewLine) + [Environment]::NewLine
        [System.IO.File]::WriteAllText($environmentFile, $content, [System.Text.UTF8Encoding]::new($false))
    }

    & docker compose up -d
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron iniciar los servicios Docker.' }

    & docker compose exec -T api php artisan migrate --force
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron ejecutar las migraciones.' }

    Write-Output 'Repositorio iniciado en http://localhost:8081'
} finally {
    Pop-Location
}
