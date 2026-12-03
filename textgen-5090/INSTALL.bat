@echo off
rem TextGen + abliterated Qwen for the RTX 5090. Double-click to install.
rem Extra options can be passed through, e.g.  INSTALL.bat -Model both -InstallDir D:\TextGen5090
setlocal
cd /d "%~dp0"
title TextGen + Qwen abliterated (RTX 5090) - installer
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" %*
echo.
pause
