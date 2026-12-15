@echo off
cls
echo ╔════════════════════════════════════════════════════════════╗
echo ║                                                            ║
echo ║         📱 DocSahayak - Run on Android Device                 ║
echo ║                                                            ║
echo ╚════════════════════════════════════════════════════════════╝
echo.
echo [Step 1/3] Starting Backend Server...
echo.

REM Kill any process on port 3008
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3008') do (
    taskkill /F /PID %%a >nul 2>&1
)

REM Start backend in new window
start "DocSahayak Backend - Port 3008" cmd /k "cd /d %~dp0 && node src\server.js"

timeout /t 3 /nobreak >nul

echo [Step 2/3] Starting Expo Dev Server...
echo.

REM Start Expo in new window
start "DocSahayak Expo" cmd /k "cd /d %~dp0frontend && npx expo start"

timeout /t 5 /nobreak >nul

echo.
echo ╔════════════════════════════════════════════════════════════╗
echo ║                                                            ║
echo ║  ✅ Servers Starting!                                      ║
echo ║                                                            ║
echo ║  📱 ON YOUR ANDROID PHONE:                                 ║
echo ║                                                            ║
echo ║  1. Open Expo Go app                                      ║
echo ║  2. Tap "Scan QR code"                                    ║
echo ║  3. Scan the QR code in the Expo window                   ║
echo ║  4. Wait 15-30 seconds for app to load                    ║
echo ║                                                            ║
echo ║  📡 WiFi Connection:                                       ║
echo ║     - Make sure phone and PC are on same WiFi             ║
echo ║                                                            ║
echo ║  🔧 Troubleshooting:                                       ║
echo ║     - If "Backend offline", check your IP in Expo window  ║
echo ║     - Update frontend/src/config/api.js with correct IP   ║
echo ║                                                            ║
echo ╚════════════════════════════════════════════════════════════╝
echo.
echo Press any key to view your computer's IP address...
pause >nul

echo.
echo ========================================
echo Your Computer's IP Addresses:
echo ========================================
ipconfig | findstr /i "IPv4"
echo.
echo ========================================
echo Update this IP in frontend/src/config/api.js if needed:
echo   export const REAL_DEVICE_URL = 'http://YOUR_IP:3008';
echo ========================================
echo.
pause
