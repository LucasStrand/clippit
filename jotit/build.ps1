# Build jotit.exe (x64 assembly) and the PowerToys Run plugin, then install both.
param(
    [switch]$Install
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bin = Join-Path $root "bin"
New-Item -ItemType Directory -Force -Path $bin | Out-Null

function Find-Tool([string]$name) {
    $cmd = Get-Command $name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $roots = @(
        (Join-Path $env:LOCALAPPDATA "jotit-buildtools"),
        (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages")
    )
    foreach ($candidate in $roots) {
        if (-not (Test-Path $candidate)) { continue }
        $hit = Get-ChildItem $candidate -Recurse -Filter $name -ErrorAction SilentlyContinue |
            Select-Object -First 1 -ExpandProperty FullName
        if ($hit) { return $hit }
    }
    return $null
}

$nasm = Find-Tool "nasm.exe"
$clang = Find-Tool "x86_64-w64-mingw32-clang.exe"
if (-not $clang) { $clang = Find-Tool "gcc.exe" }
if (-not $nasm) { throw "nasm.exe not found" }
if (-not $clang) { throw "x86_64-w64-mingw32-clang.exe not found" }

& $nasm -f win64 (Join-Path $root "jotit.asm") -o (Join-Path $bin "jotit.obj")
if ($LASTEXITCODE -ne 0) { throw "nasm failed" }

& $clang -nostdlib -o (Join-Path $bin "jotit.exe") (Join-Path $bin "jotit.obj") `
    "-Wl,-e,start" "-Wl,-subsystem,windows" `
    -lwinhttp -ladvapi32 -lshell32 -luser32 -lkernel32
if ($LASTEXITCODE -ne 0) { throw "link failed" }

$dotnet = Join-Path $env:LOCALAPPDATA "jotit-buildtools\dotnet\dotnet.exe"
if (-not (Test-Path $dotnet)) { $dotnet = "dotnet" }
& $dotnet build (Join-Path $root "plugin\JotitPlugin.csproj") -c Release -o (Join-Path $bin "plugin")
if ($LASTEXITCODE -ne 0) { throw "plugin build failed" }

Write-Output "built $(Join-Path $bin 'jotit.exe')"

if (-not $Install) { return }

$dest = Join-Path $env:LOCALAPPDATA "Microsoft\PowerToys\PowerToys Run\Plugins\jotit"
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Join-Path $dest "Images") | Out-Null
Copy-Item (Join-Path $bin "jotit.exe") (Join-Path $dest "jotit.exe")
Copy-Item (Join-Path $bin "plugin\JotitPlugin.dll") (Join-Path $dest "JotitPlugin.dll")
Copy-Item (Join-Path $root "plugin\plugin.json") (Join-Path $dest "plugin.json")
$deps = Join-Path $bin "plugin\JotitPlugin.deps.json"
if (Test-Path $deps) { Copy-Item $deps (Join-Path $dest "JotitPlugin.deps.json") }

$uriDark = Join-Path $env:LOCALAPPDATA "PowerToys\RunPlugins\Uri\Images\uri.dark.png"
$uriLight = Join-Path $env:LOCALAPPDATA "PowerToys\RunPlugins\Uri\Images\uri.light.png"
if ((Test-Path $uriDark) -and (Test-Path $uriLight)) {
    Copy-Item $uriDark (Join-Path $dest "Images\jotit.dark.png")
    Copy-Item $uriLight (Join-Path $dest "Images\jotit.light.png")
}

New-Item -Path "HKCU:\Software\Classes\input" -Force | Out-Null
Set-Item -Path "HKCU:\Software\Classes\input" -Value "URL:jotit"
New-ItemProperty -Path "HKCU:\Software\Classes\input" -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
New-Item -Path "HKCU:\Software\Classes\input\shell\open\command" -Force | Out-Null
$exe = Join-Path $dest "jotit.exe"
Set-Item -Path "HKCU:\Software\Classes\input\shell\open\command" -Value "`"$exe`" `"%1`""

Write-Output "installed $dest"
