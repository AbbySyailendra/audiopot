@echo off
setlocal EnableDelayedExpansion
title Audiopot - Installer ^& Launcher (Laragon)
cd /d "%~dp0"

echo ========================================================
echo   Audiopot - Instalasi Otomatis untuk Laragon / Windows
echo ========================================================
echo.

set "WARN_COUNT=0"

:: ------------------------------------------------------------------
:: [1/6] Node.js - cari di PATH atau folder Laragon, minimal versi 20
:: ------------------------------------------------------------------
echo [1/6] Memeriksa Node.js...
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
set "NODE_MAJOR=0"
for /f "tokens=1 delims=v." %%M in ("%NODE_VER%") do set "NODE_MAJOR=%%M"
if %NODE_MAJOR% lss 20 (
    echo [ERROR] Node.js %NODE_VER% terlalu lama. Audiopot memerlukan Node.js 20 atau lebih baru.
    echo         Unduh Node.js LTS di https://nodejs.org/ lalu jalankan ulang install.bat ini.
    echo.
    pause
    exit /b 1
)
echo [OK] Node.js %NODE_VER%

where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] npm tidak ditemukan. Pasang ulang Node.js dari https://nodejs.org/
    echo.
    pause
    exit /b 1
)

:: ------------------------------------------------------------------
:: [2/6] ffmpeg + ffprobe - wajib untuk konversi audio/video
:: Bila sudah bisa dipanggil, langkah ini langsung dilewati.
:: ------------------------------------------------------------------
echo.
echo [2/6] Memeriksa ffmpeg dan ffprobe...
call :find_ffmpeg
if not errorlevel 1 goto :ffmpeg_ready

echo [Info] ffmpeg belum terpasang. Mencoba memasang lewat winget...
where winget >nul 2>nul
if errorlevel 1 goto :ffmpeg_fail
winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements
call :find_ffmpeg
if not errorlevel 1 goto :ffmpeg_ready

:ffmpeg_fail
echo.
echo [ERROR] ffmpeg/ffprobe tidak ditemukan dan tidak bisa dipasang otomatis.
echo.
echo Solusi:
echo   1. Buka PowerShell lalu jalankan:  winget install Gyan.FFmpeg
echo   2. Atau unduh di https://www.gyan.dev/ffmpeg/builds/ lalu ekstrak
echo      sehingga ada C:\ffmpeg\bin\ffmpeg.exe dan C:\ffmpeg\bin\ffprobe.exe
echo   3. Jalankan ulang install.bat ini.
echo.
pause
exit /b 1

:ffmpeg_ready
ffmpeg -version >nul 2>nul
if errorlevel 1 (
    echo [ERROR] ffmpeg ditemukan tetapi gagal dijalankan. Pasang ulang ffmpeg.
    echo.
    pause
    exit /b 1
)
for /f "tokens=3" %%V in ('ffmpeg -version 2^>nul ^| findstr /b /c:"ffmpeg version"') do set "FFMPEG_VER=%%V"
echo [OK] ffmpeg %FFMPEG_VER%
if defined FFDIR echo [Info] Lokasi ffmpeg ditambahkan untuk sesi ini: %FFDIR%

:: ------------------------------------------------------------------
:: [3/6] File .env dan API key
:: ------------------------------------------------------------------
echo.
echo [3/6] Memeriksa file .env...
if exist ".env" goto :env_ready
if not exist ".env.example" (
    echo [ERROR] File .env.example tidak ditemukan. Unduh ulang proyek Audiopot.
    echo.
    pause
    exit /b 1
)
copy /y ".env.example" ".env" >nul
echo [Info] File .env dibuat dari .env.example.

:env_ready
set "GEMINI_VAL="
set "CLAUDE_VAL="
set "APP_PORT="
for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="GEMINI_API_KEY" set "GEMINI_VAL=%%B"
    if /i "%%A"=="ANTHROPIC_API_KEY" set "CLAUDE_VAL=%%B"
    if /i "%%A"=="PORT" set "APP_PORT=%%B"
)
if defined GEMINI_VAL set "GEMINI_VAL=%GEMINI_VAL:"=%"
if defined CLAUDE_VAL set "CLAUDE_VAL=%CLAUDE_VAL:"=%"
if defined APP_PORT set "APP_PORT=%APP_PORT:"=%"
if defined APP_PORT set "APP_PORT=%APP_PORT: =%"
if not defined APP_PORT set "APP_PORT=3000"
if "%GEMINI_VAL%"=="MY_GEMINI_API_KEY" set "GEMINI_VAL="
if "%CLAUDE_VAL%"=="MY_ANTHROPIC_API_KEY" set "CLAUDE_VAL="

set "KEY_STATUS=belum diisi"
if defined GEMINI_VAL set "KEY_STATUS=Gemini"
if defined CLAUDE_VAL set "KEY_STATUS=Claude"
if defined GEMINI_VAL if defined CLAUDE_VAL set "KEY_STATUS=Gemini + Claude"
if defined GEMINI_VAL goto :env_ok
if defined CLAUDE_VAL goto :env_ok
set /a WARN_COUNT+=1
echo [PERINGATAN] GEMINI_API_KEY dan ANTHROPIC_API_KEY masih kosong di file .env.
echo              Transkripsi lirik dan Clipper AI tidak akan berfungsi.
echo              Isi salah satunya di file .env, lalu jalankan ulang server.
goto :step_npm

:env_ok
echo [OK] File .env siap. API key terisi: %KEY_STATUS%

:: ------------------------------------------------------------------
:: [4/6] Dependensi npm
:: ------------------------------------------------------------------
:step_npm
echo.
echo [4/6] Memasang dependensi aplikasi Node.js (npm install)...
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

:: ------------------------------------------------------------------
:: [5/6] Build produksi untuk memastikan aplikasi bisa dikompilasi
:: ------------------------------------------------------------------
echo.
echo [5/6] Memeriksa kompilasi aplikasi (npm run build)...
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Build gagal. Periksa pesan error di atas.
    pause
    exit /b 1
)

:: ------------------------------------------------------------------
:: [6/6] Ringkasan dan pemeriksaan port
:: ------------------------------------------------------------------
echo.
echo [6/6] Ringkasan pemeriksaan
echo   Node.js      : %NODE_VER%
echo   ffmpeg       : %FFMPEG_VER%
echo   API key      : %KEY_STATUS%
echo   Dependensi   : terpasang
echo   Build        : berhasil
echo   Port server  : %APP_PORT%
if %WARN_COUNT% gtr 0 echo   Peringatan   : %WARN_COUNT% - lihat pesan [PERINGATAN] di atas

netstat -ano | findstr /r /c:":%APP_PORT% .*LISTENING" >nul 2>nul
if errorlevel 1 goto :launch

echo.
echo ========================================================
echo   Instalasi selesai, tetapi port %APP_PORT% sedang dipakai.
echo   Kemungkinan Audiopot sudah berjalan di jendela lain.
echo.
echo   Hentikan server lama dengan Ctrl+C di jendelanya, lalu
echo   jalankan jalankan.bat supaya pengaturan terbaru terpakai.
echo ========================================================
echo.
pause
exit /b 0

:launch
echo.
echo ========================================================
echo   Instalasi Selesai! Menjalankan Audiopot di port %APP_PORT%...
echo   - Studio Utama : http://localhost:%APP_PORT%
echo   Tekan Ctrl+C di jendela ini untuk menghentikan server.
echo ========================================================
echo.

:: Buka browser setelah 3 detik di background
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:%APP_PORT%"

call npm run dev
pause
exit /b 0

:: ==================================================================
:: Subrutin :find_ffmpeg
:: Errorlevel 0 = ffmpeg dan ffprobe siap dipakai, 1 = tidak ditemukan.
:: Bila keduanya sudah ada di PATH, langsung selesai. Bila belum,
:: dicari di:
::   1. PATH terbaru di registry (untuk terminal/VS Code yang dibuka
::      sebelum ffmpeg dipasang, sehingga PATH-nya masih yang lama)
::   2. folder umum (C:\ffmpeg\bin, folder bin Laragon)
::   3. folder paket WinGet
:: lalu folder yang ditemukan ditambahkan ke PATH sesi ini.
:: ==================================================================
:find_ffmpeg
set "FFDIR="
set "FF_REG="
where ffmpeg >nul 2>nul
if errorlevel 1 goto :ff_search
where ffprobe >nul 2>nul
if errorlevel 1 goto :ff_search
exit /b 0

:ff_search
for /f "tokens=2,*" %%A in ('reg query "HKCU\Environment" /v Path 2^>nul ^| findstr /c:"REG_"') do set "FF_REG=%%B"
for /f "tokens=2,*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul ^| findstr /c:"REG_"') do set "FF_REG=%FF_REG%;%%B"
if not defined FF_REG goto :ff_common
:: Perluas variabel seperti %USERPROFILE% yang tersimpan mentah di registry
call set "FF_REG=%FF_REG%"
for %%I in ("%FF_REG:;=" "%") do call :ff_try "%%~I"
if defined FFDIR goto :ff_found

:ff_common
for %%I in ("C:\ffmpeg\bin" "D:\ffmpeg\bin" "%~dp0..\..\bin\ffmpeg" "%~dp0..\..\bin\ffmpeg\bin" "%ProgramFiles%\ffmpeg\bin") do call :ff_try "%%~I"
if defined FFDIR goto :ff_found

if not exist "%LOCALAPPDATA%\Microsoft\WinGet\Packages" exit /b 1
for /f "delims=" %%F in ('dir /b /s "%LOCALAPPDATA%\Microsoft\WinGet\Packages\ffmpeg.exe" 2^>nul') do call :ff_try "%%~dpF."
if defined FFDIR goto :ff_found
exit /b 1

:ff_found
set "PATH=%FFDIR%;%PATH%"
exit /b 0

:ff_try
if defined FFDIR exit /b 0
if "%~1"=="" exit /b 0
if exist "%~1\ffmpeg.exe" if exist "%~1\ffprobe.exe" set "FFDIR=%~f1"
exit /b 0
