@echo off
setlocal enabledelayedexpansion
title Build Windows Installer - OVERLAY STUDIO v3.0.6 beta
pushd "%~dp0"

echo ============================================================================
echo   OVERLAY STUDIO v3.0.6 beta - Windows Installer (.exe) Builder
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js tidak ditemukan di komputer ini.
  echo Silakan install Node.js v20+ dari https://nodejs.org lalu jalankan ulang file ini.
  echo.
  pause
  popd
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm tidak ditemukan di PATH Windows.
  pause
  popd
  exit /b 1
)

echo [1/5] Memeriksa dependensi proyek...
if not exist "node_modules\.bin\vite.cmd" (
  echo Menginstall paket npm root...
  call npm install --legacy-peer-deps --no-audit --no-fund
  if errorlevel 1 goto :build_error
) else (
  if not exist "node_modules\esbuild\package.json" (
    echo Melengkapi paket npm root...
    call npm install --legacy-peer-deps --no-audit --no-fund
    if errorlevel 1 goto :build_error
  )
)

echo.
echo [2/5] Membangun frontend produksi (Vite)...
call npm run build
if errorlevel 1 goto :build_error

echo.
echo [3/5] Menyiapkan staging Electron + bundling server.mjs...
node electron\prepare-stage.mjs %*
if errorlevel 1 goto :build_error

echo.
echo [4/5] Menginstall runtime Electron ^& electron-builder di release\.desktop-stage...
pushd "release\.desktop-stage"
if errorlevel 1 goto :build_error
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 (
  popd
  goto :build_error
)

echo.
echo [5/5] Mengompilasi Windows Setup Installer (.exe) ^& Portable (.exe)...
call npx --yes electron-builder --win nsis portable --x64
set "EB_ERR=%errorlevel%"
popd
if not "%EB_ERR%"=="0" goto :build_error

echo.
echo ============================================================================
echo   BUILD SELESAI! File Windows (.exe) tersedia di folder: release\
echo ============================================================================
dir /b "release\*.exe" 2>nul
echo.
explorer "release"
pause
popd
exit /b 0

:build_error
echo.
echo [GAGAL] Proses build installer mengalami error. Periksa log di atas.
echo.
pause
popd
exit /b 1
