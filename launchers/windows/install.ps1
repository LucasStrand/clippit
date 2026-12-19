param([string]$Dotnet = "dotnet", [string]$PowerToysDir = "$env:LOCALAPPDATA\PowerToys")
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$exe = Join-Path $root "node_modules\electron\dist\electron.exe"
Push-Location $root
try {
    & npm.cmd test
    if ($LASTEXITCODE) { throw 'Clippit tests failed' }
    & node -p "require('electron')"
    if (!(Test-Path $exe)) { throw 'Run npm ci in Clippit first' }
    & $Dotnet build "$PSScriptRoot\Clippit.csproj" -c Release "-p:PowerToysDir=$PowerToysDir"
    if ($LASTEXITCODE) { throw 'PowerToys plugin build failed' }
    & node --input-type=module -e "import {storage} from './lib/commands.mjs';import {configDir} from './lib/config.mjs';const s=storage(configDir());s.save(s.load())"
    if ($LASTEXITCODE) { throw 'Cannot initialize settings' }
    $dest = "$env:LOCALAPPDATA\Microsoft\PowerToys\PowerToys Run\Plugins\Clippit"
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Copy-Item "$PSScriptRoot\bin\Release\net10.0-windows\Clippit.*" $dest -Force
    Copy-Item "$PSScriptRoot\plugin.json" $dest -Force
    Copy-Item "$root\build\icon.png" $dest -Force
    [IO.File]::WriteAllText("$dest\launcher.json", (@{exe=$exe;root=$root} | ConvertTo-Json))
    Write-Output 'Restart PowerToys Run to load Clippit.'
} finally { Pop-Location }
