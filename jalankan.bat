@echo off
setlocal EnableDelayedExpansion
title Audiopot - Server Lokal
cd /d "%~dp0"

:: Cari Node.js di PATH atau folder Laragon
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
    echo [ERROR] Node.js tidak ditemukan. Jalankan install.bat terlebih dahulu atau pasang Node.js di Laragon.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [Info] Folder node_modules belum ada. Menjalankan install.bat...
    call "%~dp0install.bat"
    exit /b %errorlevel%
)

:: ffmpeg/ffprobe wajib ada. Bila belum terjangkau dari jendela ini,
:: serahkan ke install.bat yang akan mencari atau memasangnya.
where ffmpeg >nul 2>nul && where ffprobe >nul 2>nul
if errorlevel 1 (
    echo [Info] ffmpeg belum terjangkau dari jendela ini. Menjalankan install.bat...
    call "%~dp0install.bat"
    exit /b %errorlevel%
)

echo Menjalankan Audiopot di http://localhost:3000 ...
echo Tekan Ctrl+C untuk menghentikan server.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
pause
