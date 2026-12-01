@echo off
title Spotlight Studio
echo Starting Spotlight Studio. Your browser opens it in a few seconds:
echo   http://127.0.0.1:8765/
echo Keep this window open while you work. Close it to stop the Studio.
echo.
start "" cmd /c "timeout /t 5 >nul & start http://127.0.0.1:8765/"
wsl -d Ubuntu -- bash -lc "~/spotlight-studio/studio --no-open"
echo.
echo Spotlight Studio stopped.
pause
