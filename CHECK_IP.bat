@echo off
echo ========================================
echo Checking Your Computer's IP Address
echo ========================================
echo.
ipconfig | findstr /i "IPv4"
echo.
echo ========================================
echo Your backend should be accessible at:
echo http://[YOUR_IP]:3007/api/v1/health
echo.
echo Update frontend/src/config/api.js if IP is different
echo ========================================
pause
