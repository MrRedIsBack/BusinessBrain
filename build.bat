@echo off
rem Double-click this to build dist\BusinessBrain.exe on your own computer.
cd /d "%~dp0"
rem Windows can't replace the app while it is open.
if exist dist\BusinessBrain.exe (
  2>nul (>>dist\BusinessBrain.exe echo off) || goto open
)
python -m venv .venv || goto failed
.venv\Scripts\python -m pip install --quiet -r requirements-build.txt || goto failed
.venv\Scripts\python -m PyInstaller --noconfirm --onefile --windowed --name BusinessBrain --icon web\icon.ico --add-data "web;web" app.py || goto failed
echo.
echo Done. Your app is dist\BusinessBrain.exe
pause
exit /b 0
:open
echo.
echo BusinessBrain is still open. Close it, then run this again.
pause
exit /b 1
:failed
echo.
echo The build did not finish. The message above says why.
pause
exit /b 1
