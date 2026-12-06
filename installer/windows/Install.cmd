@echo off
rem Ship DevOps server setup: runs install.ps1 as administrator. Options are passed on, e.g.
rem   Install.cmd -RootPassword "MyPass#1"
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%*' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
echo.
pause
