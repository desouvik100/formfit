@echo off
echo Stopping FormFit servers...

REM Kill backend processes
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3008') do (
    echo Killing backend process %%a
    taskkill /F /PID %%a
)

REM Kill Expo processes
taskkill /F /IM node.exe /FI "WINDOWTITLE eq FormFit*" >nul 2>&1

echo.
echo All FormFit processes stopped.
pause
