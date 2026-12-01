@echo off
setlocal
title Spotlight Studio - install
rem Spotlight Studio runs inside Ubuntu (WSL), where its AI tools install reliably.
rem Safe to run again: it updates the Studio and only adds what's missing.

wsl -d Ubuntu -e true >nul 2>&1
if errorlevel 1 (
  echo Ubuntu ^(WSL^) isn't installed yet. Installing it now: Windows will ask for permission.
  powershell -NoProfile -Command "Start-Process wsl -ArgumentList '--install -d Ubuntu' -Verb RunAs -Wait"
  echo.
  echo Next:
  echo   1. Restart the computer.
  echo   2. Open "Ubuntu" from the Start menu once and choose a username and password.
  echo      ^(Typing the password shows nothing: that's normal.^)
  echo   3. Double-click this file again.
  echo.
  pause
  exit /b
)

set "SRC=%~dp0studio"
for /f "usebackq delims=" %%p in (`wsl -d Ubuntu wslpath -a "%SRC%"`) do set "WSRC=%%p"
if not defined WSRC (
  echo Couldn't find the "studio" folder next to this file. Unzip the whole download first.
  pause
  exit /b 1
)

echo Copying Spotlight Studio into Ubuntu...
echo Then it installs the AI tools: about 3 GB, 10-20 minutes. Ubuntu asks for your
echo Ubuntu password once ^(nothing shows while you type it^).
echo.
wsl -d Ubuntu -- bash -lc "mkdir -p ~/spotlight-studio && cp -r '%WSRC%/.' ~/spotlight-studio/ && cd ~/spotlight-studio && sed -i 's/\r$//' studio setup.sh && chmod +x studio setup.sh && ./setup.sh"
if errorlevel 1 (
  echo.
  echo Something went wrong ^(see above^). Send a photo of this window to Cosmas.
  pause
  exit /b 1
)
echo.
echo All set. Start it any time with "Start Spotlight Studio".
pause
