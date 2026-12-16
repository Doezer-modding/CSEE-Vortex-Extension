# Copies the S.T.A.L.K.E.R. Clear Sky EE extension into Vortex
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'stalker-clear-sky-ee'
$destination = Join-Path $env:APPDATA 'Vortex\plugins\stalker-clear-sky-ee'
$files = 'info.json', 'index.js', 'gameart.png' | ForEach-Object { Join-Path $source $_ }

# Remove nothing if the source is incomplete
foreach ($file in $files) {
    if (-not (Test-Path $file)) { throw "Missing file: $file" }
}

if (Test-Path $destination) { Remove-Item -Path $destination -Recurse -Force }
New-Item -ItemType Directory -Path $destination | Out-Null
Copy-Item -Path $files -Destination $destination
Copy-Item -Path (Join-Path $source 'lib') -Destination $destination -Recurse

Write-Host "Deployed to $destination. Restart Vortex."
