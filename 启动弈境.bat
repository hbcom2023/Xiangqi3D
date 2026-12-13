@echo off
setlocal
cd /d "%~dp0"
where pythonw.exe >nul 2>nul
if not errorlevel 1 (
  start "" pythonw.exe -B "%~dp0game.py"
  exit /b
)
py -3 -B game.py
if errorlevel 1 pause
