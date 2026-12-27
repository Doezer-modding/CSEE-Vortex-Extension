# Copies one of the S.T.A.L.K.E.R. Enhanced Edition extensions into Vortex
# .\deploy-extension.ps1 [-Game stalker-soc-ee | stalker-cop-ee]
param([ValidateSet('stalker-clear-sky-ee', 'stalker-soc-ee', 'stalker-cop-ee')] [string]$Game = 'stalker-clear-sky-ee')
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'stalker-clear-sky-ee'
$own = Join-Path $PSScriptRoot $Game
$destination = Join-Path $env:APPDATA "Vortex\plugins\$Game"
$files = @(Join-Path $source 'index.js') + ('game.js', 'info.json' | ForEach-Object { Join-Path $own $_ })
if ($Game -ne 'stalker-cop-ee') { $files += Join-Path $own 'gameart.png' }

# Remove nothing if the source is incomplete
foreach ($file in $files) {
    if (-not (Test-Path $file)) { throw "Missing file: $file" }
}

if (Test-Path $destination) { Remove-Item -Path $destination -Recurse -Force }
New-Item -ItemType Directory -Path $destination | Out-Null
Copy-Item -Path $files -Destination $destination
Copy-Item -Path (Join-Path $source 'lib') -Destination $destination -Recurse
# the shared lib holds Clear Sky's data: the game's own replaces it, or there is none
$data = Join-Path $own 'lib\classic-data.json.gz'
if ($Game -ne 'stalker-clear-sky-ee') {
    Remove-Item (Join-Path $destination 'lib\classic-data.json.gz') -ErrorAction SilentlyContinue
    if (Test-Path $data) { Copy-Item $data (Join-Path $destination 'lib') }
}

Write-Host "Deployed to $destination. Restart Vortex."
