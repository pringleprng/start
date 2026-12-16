@echo off
rem Qwen4 abliterated + Open WebUI for the RTX 5090. Double-click to install.
rem Extra options can be passed through, e.g.  INSTALL.bat -InstallDir D:\Qwen4-OpenWebUI
setlocal
cd /d "%~dp0"
title Qwen4 abliterated + Open WebUI (RTX 5090) - installer
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" %*
echo.
pause
