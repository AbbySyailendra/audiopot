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
echo [1/4] Membuat file .env dari .env.example...
copy /y ".env.example" ".env" >nul
echo.
echo [Opsional] Masukkan GEMINI_API_KEY jika ingin memakai Gemini Cloud AI.
echo Tekan ENTER langsung jika ingin memakai Whisper AI tanpa API Key.
set /p "USER_API_KEY=GEMINI_API_KEY: "
if not "!USER_API_KEY!"=="" (
    powershell -Command "(Get-Content '.env') -replace 'MY_GEMINI_API_KEY', '!USER_API_KEY!' | Set-Content '.env'"
    echo [OK] GEMINI_API_KEY berhasil disimpan ke .env.
) else (
    echo [Info] File .env dibuat. Aplikasi siap memakai Whisper AI tanpa API Key.
)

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

:: 4. Impor otomatis database/audiopot.sql ke MySQL Laragon
echo.
echo [3/4] Menyiapkan database MySQL dari database\audiopot.sql...
if exist "config.php" (
    echo [OK] File config.php ditemukan.
) else (
    echo [PERINGATAN] File config.php tidak ditemukan di folder proyek.
)

node database\import-sql.mjs
if %errorlevel% neq 0 (
    echo [Info] MySQL Laragon belum aktif atau kredensial .env berbeda.
    echo        Nyalakan MySQL di Laragon lalu impor database\audiopot.sql lewat phpMyAdmin,
    echo        atau jalankan setup-database.bat kapan saja.
)

:: 5. Deteksi / instalasi opsional Whisper CLI lokal (Python pip)
where whisper >nul 2>nul
if %errorlevel% equ 0 (
    echo [OK] Whisper CLI lokal sudah terpasang di sistem.
    goto :step_build
)

where pip >nul 2>nul
if %errorlevel% neq 0 goto :step_build

echo.
echo [Opsional] Python pip terdeteksi. Whisper AI sudah langsung jalan di browser tanpa API Key.
set /p "INSTALL_WHISPER=Pasang juga Whisper CLI lokal di server lewat pip? [y/N]: "
if /i "!INSTALL_WHISPER!"=="y" (
    echo [Info] Memasang openai-whisper lewat pip...
    pip install -U openai-whisper
    where ffmpeg >nul 2>nul
    if %errorlevel% neq 0 (
        echo [Info] Pastikan ffmpeg juga terpasang agar Whisper CLI lokal dapat membaca MP3/M4A.
    )
)

:step_build
:: 6. Build produksi untuk memastikan aplikasi siap dijalankan
echo.
echo [4/4] Memeriksa kompilasi aplikasi (npm run build)...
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
echo   - Admin Panel  : http://localhost:3000/admin-panel
echo   - Koneksi PHP  : config.php + database\audiopot.sql
echo   Tekan Ctrl+C di jendela ini untuk menghentikan server.
echo ========================================================
echo.

:: Buka browser setelah 3 detik di background
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"

call npm run dev
pause
