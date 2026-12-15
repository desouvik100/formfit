@echo off
cls
echo ╔════════════════════════════════════════════════════════════╗
echo ║                                                            ║
echo ║              🚀 DocSahayak Application Launcher               ║
echo ║                                                            ║
echo ╚════════════════════════════════════════════════════════════╝
echo.

REM Kill any existing processes on port 3008
echo [1/4] Checking for existing backend processes...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3008') do (
    echo      Killing process %%a
    taskkill /F /PID %%a >nul 2>&1
)
echo      ✓ Port 3008 is clear

echo.
echo [2/4] Starting Backend Server (Port 3008)...
start "DocSahayak Backend" /MIN cmd /k "cd /d %~dp0 && node src\server.js"
timeout /t 5 /nobreak >nul

echo      ✓ Backend starting...
echo.

echo [3/4] Testing backend connection...
curl -s http://localhost:3008/api/v1/health >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo      ✓ Backend is online!
) else (
    echo      ⚠ Backend may still be starting...
)

echo.
echo [4/4] Starting Frontend (Expo)...
start "DocSahayak Frontend" cmd /k "cd /d %~dp0frontend && npx expo start"

echo.
echo ╔════════════════════════════════════════════════════════════╗
echo ║                                                            ║
echo ║  ✅ DocSahayak is starting!                                   ║
echo ║                                                            ║
echo ║  Backend:  http://localhost:3008                          ║
echo ║  Frontend: Scan QR code in the new window                 ║
echo ║                                                            ║
echo ║  📱 On your phone:                                         ║
echo ║     1. Open Expo Go app                                   ║
echo ║     2. Scan the QR code                                   ║
echo ║     3. Wait for app to load                               ║
echo ║     4. Test document conversion!                          ║
echo ║                                                            ║
echo ╚════════════════════════════════════════════════════════════╝
echo.
echo Press any key to exit this launcher (servers will keep running)
pause >nul
