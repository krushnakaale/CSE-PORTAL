@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>&1 || goto fail
where npm >nul 2>&1 || goto fail
if not exist backend\main.py goto fail
if not exist frontend\package.json goto fail
if not exist backend\.env copy backend\.env.example backend\.env
if not exist backend\.venv\Scripts\python.exe (
 python -m venv backend\.venv
 if errorlevel 1 goto fail
)
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
if errorlevel 1 goto fail
pushd frontend
call npm install
if errorlevel 1 (
 popd
 goto fail
)
popd
start "CSE Frontend" /D "%~dp0frontend" cmd /k "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"
start "CSE Backend" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe setup_db.py && .venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {} ; Start-Sleep -Seconds 2 }; exit 1"
if errorlevel 1 goto fail
start "" "http://127.0.0.1:5173"
echo Frontend responding. Check backend window for MongoDB setup or errors.
echo API health: http://127.0.0.1:8000/api/health
pause
exit /b 0
:fail
echo Startup failed. Review the errors above and server windows.
pause
exit /b 1
