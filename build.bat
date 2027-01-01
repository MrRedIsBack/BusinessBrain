@echo off
rem Double-click this to build dist\BusinessBrain.exe on your own computer.
cd /d "%~dp0"
python -m venv .venv || goto failed
.venv\Scripts\python -m pip install --quiet -r requirements-build.txt || goto failed
.venv\Scripts\python -m PyInstaller --noconfirm --onefile --windowed --name BusinessBrain --icon web\icon.ico --add-data "web;web" app.py || goto failed
echo.
echo Done. Your app is dist\BusinessBrain.exe
pause
exit /b 0
:failed
echo.
echo The build did not finish. The message above says why.
pause
exit /b 1
