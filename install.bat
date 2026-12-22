@echo off
setlocal EnableDelayedExpansion
title Audiopot - Installer & Launcher (Laragon)
cd /d "%~dp0"

echo ========================================================
echo   Audiopot - Instalasi Otomatis untuk Laragon / Windows
echo ========================================================
echo.

:: 1. Deteksi Node.js di PATH atau folder Laragon
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [Info] Mencari Node.js di folder instalasi Laragon...
    for %%D in ("%~dp0..\..\bin\nodejs" "C:\laragon\bin\nodejs" "D:\laragon\bin\nodejs" "E:\laragon\bin\nodejs") do (
        if exist "%%~D" (
            for /f "delims=" %%F in ('dir /b /ad /o-n "%%~D\node-*" 2^>nul') do (
                if exist "%%~D\%%F\node.exe" (
                    set "PATH=%%~D\%%F;%PATH%"
                    goto :node_found
                )
            )
            if exist "%%~D\node.exe" (
                set "PATH=%%~D;%PATH%"
                goto :node_found
            )
        )
    )
)

:node_found
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js tidak ditemukan di sistem maupun di folder Laragon.
    echo.
    echo Solusi:
    echo   1. Buka Laragon ^> klik kanan ^> Tools ^> Quick add ^> Node.js
    echo   2. Atau unduh Node.js LTS di https://nodejs.org/
    echo   3. Setelah terpasang, jalankan ulang install.bat ini.
    echo.
    pause
    exit /b 1
)

for /f "delims=" %%V in ('node -v') do set "NODE_VER=%%V"
echo [OK] Node.js terdeteksi: %NODE_VER%

:: 2. Siapkan file .env jika belum ada
if exist ".env" (
    echo [OK] File .env sudah ada.
    goto :step_npm
)

echo.
echo [1/3] Membuat file .env dari .env.example...
copy /y ".env.example" ".env" >nul
echo [Info] File .env dibuat. Isi GEMINI_API_KEY dan/atau ANTHROPIC_API_KEY di dalamnya bila diperlukan.

:step_npm
:: 3. Install seluruh dependensi npm
echo.
echo [2/4] Memasang dependensi aplikasi Node.js (npm install)...
call npm install
if %errorlevel% neq 0 (
    echo [Info] Mencoba ulang npm install dengan --legacy-peer-deps...
    call npm install --legacy-peer-deps
)
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Gagal menjalankan npm install. Pastikan koneksi internet aktif.
    pause
    exit /b 1
)

:step_build
:: 6. Build produksi untuk memastikan aplikasi siap dijalankan
echo.
echo [3/3] Memeriksa kompilasi aplikasi (npm run build)...
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Build gagal. Periksa pesan error di atas.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   Instalasi Selesai! Menjalankan Audiopot di port 3000...
echo   - Studio Utama : http://localhost:3000
echo   Tekan Ctrl+C di jendela ini untuk menghentikan server.
echo ========================================================
echo.

:: Buka browser setelah 3 detik di background
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"

call npm run dev
pause
