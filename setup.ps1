# MyMyAi first-time setup (Windows PowerShell)
# Run once in this folder: powershell -ExecutionPolicy Bypass -File .\setup.ps1
#
# This file is ASCII-only on purpose: Windows PowerShell 5 misreads UTF-8 text without a BOM.
#
# What it does:
#   1. Creates the latest blank TypeScript Expo template in a temp folder
#   2. Copies only the base files (package.json, tsconfig.json, index.ts, assets) into this folder.
#      App.tsx, app.json and src/ are never overwritten.
#   3. Installs the packages this project needs at versions matching the current Expo SDK

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (Test-Path "package.json") {
  Write-Host "package.json already exists. Installing packages only."
} else {
  npx --yes create-expo-app@latest _base --template blank-typescript --no-install
  foreach ($f in @("package.json", "tsconfig.json", "index.ts")) {
    if (Test-Path "_base\$f") { Copy-Item "_base\$f" -Destination $PSScriptRoot -Force }
  }
  if (-not (Test-Path "assets")) { Copy-Item "_base\assets" -Destination $PSScriptRoot -Recurse }
  Remove-Item "_base" -Recurse -Force
}

npm install
npx expo install llama.rn expo-sensors expo-sqlite expo-file-system expo-device expo-battery react-native-ble-plx

Write-Host ""
Write-Host "Setup done. Next:"
Write-Host "  npm install -g eas-cli"
Write-Host "  eas login"
Write-Host "  eas build -p android --profile preview"
Write-Host "(No git installed? Run this first:  `$env:EAS_NO_VCS = '1')"
