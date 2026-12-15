# MyMyAi 초기 설정 스크립트 (Windows PowerShell)
# 이 폴더에서 한 번만 실행: powershell -ExecutionPolicy Bypass -File .\setup.ps1
#
# 하는 일:
#   1. 최신 Expo 빈 TypeScript 템플릿을 임시 폴더에 만든다
#   2. 템플릿의 기본 파일(package.json, tsconfig.json, index.ts, assets 등)만 이 폴더로 가져온다
#      App.tsx, app.json, src/ 는 덮어쓰지 않는다
#   3. 이 프로젝트에 필요한 패키지를 현재 Expo SDK에 맞는 버전으로 설치한다

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (Test-Path "package.json") {
  Write-Host "package.json이 이미 있어요. 패키지 설치만 진행합니다."
} else {
  npx --yes create-expo-app@latest _base --template blank-typescript --no-install
  $keep = @("App.tsx", "app.json", "README.md")
  Get-ChildItem "_base" -Force | Where-Object { $_.Name -ne ".git" -and $keep -notcontains $_.Name } | ForEach-Object {
    Copy-Item $_.FullName -Destination $PSScriptRoot -Recurse -Force
  }
  Remove-Item "_base" -Recurse -Force
}

npm install
npx expo install llama.rn expo-sensors expo-sqlite expo-file-system expo-device expo-battery expo-dev-client react-native-ble-plx

Write-Host ""
Write-Host "설치 끝. 다음 순서로 진행하세요:"
Write-Host "  1) npx tsc --noEmit            # 타입 오류 확인"
Write-Host "  2) npx expo prebuild -p android"
Write-Host "  3) npx expo run:android --device   # S22 Ultra를 USB 디버깅으로 연결"
