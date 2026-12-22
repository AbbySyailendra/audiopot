@echo off
setlocal EnableDelayedExpansion
title Audiopot - Impor Cepat Database MySQL (Laragon)
cd /d "%~dp0"

echo ========================================================
echo   Audiopot - Impor Langsung Database MySQL (audiopot.sql)
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    for %%D in ("%~dp0..\..\bin\nodejs" "C:\laragon\bin\nodejs" "D:\laragon\bin\nodejs" "E:\laragon\bin\nodejs") do (
        if exist "%%~D" (
            for /f "delims=" %%F in ('dir /b /ad /o-n "%%~D\node-*" 2^>nul') do (
                if exist "%%~D\%%F\node.exe" (
                    set "PATH=%%~D\%%F;%PATH%"
                    goto :node_ready
                )
            )
            if exist "%%~D\node.exe" (
                set "PATH=%%~D;%PATH%"
                goto :node_ready
            )
        )
    )
)

:node_ready
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js tidak ditemukan. Jalankan install.bat terlebih dahulu.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [Info] Menginstall dependensi terlebih dahulu...
    call npm install || call npm install --legacy-peer-deps
)

if not exist ".env" (
    copy /y ".env.example" ".env" >nul
    echo [Info] File .env dibuat dengan konfigurasi MySQL default Laragon (root / tanpa password).
)

echo [Info] Mengimpor database\audiopot.sql ke MySQL...
echo.
node database\import-sql.mjs
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Gagal mengimpor database\audiopot.sql ke MySQL.
    echo Pastikan layanan MySQL di Laragon sudah Start dan cek pengaturan MYSQL_* di file .env atau config.php.
    pause
    exit /b 1
)

echo.
echo [OK] Database audiopot, tabel, dan data awal berhasil diimpor!
pause
