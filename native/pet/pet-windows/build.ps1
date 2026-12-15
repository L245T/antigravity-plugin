param(
  [ValidateSet("x64", "ARM64")]
  [string]$Arch = "x64"
)
$ErrorActionPreference = "Stop"
$BuildDir = Join-Path $PSScriptRoot "build-$Arch"
cmake -S $PSScriptRoot -B $BuildDir -G "Visual Studio 17 2022" -A $Arch
cmake --build $BuildDir --config Release
$Exe = Join-Path $BuildDir "Release\antigravity-pet-windows.exe"
Get-Item $Exe | Select-Object Name, Length
