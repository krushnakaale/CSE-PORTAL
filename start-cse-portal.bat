@echo off
setlocal enableextensions enabledelayedexpansion
cd /d "%~dp0"

echo ============================================================
echo   CSE-PORTAL Local Development Launcher (Windows 11)
echo ============================================================

if not exist "backend\app\main.py" (
  echo [ERROR] Run this script from the repository root containing backend\app\main.py.
  goto fail
)
if not exist "frontend\package.json" (
  echo [ERROR] Missing frontend\package.json.
  goto fail
)

if not exist "storage\temporary" mkdir "storage\temporary"
set "BACKEND_LOG=%~dp0storage\temporary\backend.log"
set "FRONTEND_LOG=%~dp0storage\temporary\frontend.log"

:: 1. Verify or initialize backend virtual environment
set "VENV_PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%VENV_PY%" (
  where python >nul 2>&1 || (
    echo [ERROR] Python not found in PATH and backend\.venv is missing.
    goto fail
  )
  echo [STEP 1/5] Creating backend virtual environment...
  python -m venv "backend\.venv"
  if errorlevel 1 goto fail
  "%VENV_PY%" -m pip install -r "backend\requirements.txt"
  if errorlevel 1 goto fail
) else (
  echo [STEP 1/5] Using existing Python virtual environment: backend\.venv
)

:: 2. Verify frontend toolchain & node_modules
for /d %%D in ("%~dp0storage\tools\node-*-win-x64") do (
  if exist "%%~fD\node.exe" if exist "%%~fD\npm.cmd" set "PATH=%%~fD;!PATH!"
)
where npm >nul 2>&1 || (
  echo [ERROR] Node.js / npm not found in PATH.
  goto fail
)
if not exist "backend\.env" (
  echo [STEP 2/5] Creating backend\.env from backend\.env.example...
  copy "backend\.env.example" "backend\.env" >nul
)
if not exist "frontend\node_modules\.bin\vite.cmd" (
  echo [STEP 2/5] Installing frontend dependencies cleanly...
  pushd frontend
  call npm install
  if errorlevel 1 (
    popd
    goto fail
  )
  popd
) else (
  echo [STEP 2/5] Frontend node_modules detected.
)

:: 3. Preflight check: dependencies, sanitized env validation, and MongoDB readiness
echo [STEP 3/5] Running backend environment and MongoDB diagnostics...
"%VENV_PY%" "backend\scripts\check_env_and_db.py"
if errorlevel 1 (
  echo [ERROR] Backend preflight check failed. Resolve the database/environment issue above before starting servers.
  goto fail
)

:: 4. Check ports 8000 and 5173 without killing unrelated processes
set "START_BACKEND=1"
set "START_FRONTEND=1"
powershell -NoProfile -Command "$b = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; $f = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; $bOk = $false; if ($b) { try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 2; if ($r.database -eq 'connected') { $bOk = $true } } catch {} }; $fOk = $false; if ($f) { try { $rf = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2; if ($rf.StatusCode -eq 200) { $fOk = $true } } catch {} }; if ($b -and -not $bOk) { $p = Get-Process -Id $b.OwningProcess -ErrorAction SilentlyContinue; Write-Host ('[ERROR] Port 8000 already occupied by PID ' + $b.OwningProcess + ' (' + $p.ProcessName + '). Free port 8000 and retry.'); exit 2 }; if ($f -and -not $fOk) { $p = Get-Process -Id $f.OwningProcess -ErrorAction SilentlyContinue; Write-Host ('[ERROR] Port 5173 already occupied by PID ' + $f.OwningProcess + ' (' + $p.ProcessName + '). Free port 5173 and retry.'); exit 2 }; if ($bOk -and $fOk) { Write-Host '[INFO] CSE-PORTAL Backend (8000) and Frontend (5173) are already running cleanly.'; exit 10 }; if ($bOk) { exit 11 }; if ($fOk) { exit 12 }; exit 0"
set "PORT_CODE=%ERRORLEVEL%"
if "%PORT_CODE%"=="2" goto fail
if "%PORT_CODE%"=="10" (
  goto wait_frontend
)
if "%PORT_CODE%"=="11" set "START_BACKEND=0"
if "%PORT_CODE%"=="12" set "START_FRONTEND=0"

:: 5. Start FastAPI Backend FIRST and wait until /api/v1/health responds BEFORE starting Vite
if not "%START_BACKEND%"=="1" (
  echo [STEP 4/5] Existing healthy backend detected on http://127.0.0.1:8000.
  goto wait_backend
)
echo [STEP 4/5] Starting FastAPI backend on http://127.0.0.1:8000 ...
start "CSE Backend" /D "%~dp0backend" powershell -NoProfile -NoExit -Command "& '.venv\Scripts\python.exe' -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload 2>&1 | Tee-Object -FilePath '..\storage\temporary\backend.log'"

:wait_backend
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { Write-Host '[OK]    Backend /api/v1/health is up and MongoDB is connected.'; exit 0 } } catch {} ; Start-Sleep -Milliseconds 700 }; Write-Host '[ERROR] Backend did not become healthy on 127.0.0.1:8000 within timeout. Check storage\temporary\backend.log.'; exit 1"
if errorlevel 1 goto fail

if not "%START_FRONTEND%"=="1" (
  echo [STEP 5/5] Existing frontend dev server detected on http://127.0.0.1:5173.
  goto wait_frontend
)
echo [STEP 5/5] Starting Vite frontend on http://127.0.0.1:5173 ...
start "CSE Frontend" /D "%~dp0frontend" powershell -NoProfile -NoExit -Command "npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort 2>&1 | Tee-Object -FilePath '..\storage\temporary\frontend.log'"

:wait_frontend
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r1 = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2; $r2 = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/api/v1/health' -TimeoutSec 2; if ($r1.StatusCode -eq 200 -and $r2.StatusCode -eq 200) { Write-Host '[OK]    Frontend and /api/v1 proxy verified ready.'; exit 0 } } catch {} ; Start-Sleep -Milliseconds 700 }; Write-Host '[ERROR] Frontend or /api/v1 proxy failed readiness check. Check storage\temporary\frontend.log.'; exit 1"
if errorlevel 1 goto fail

:ready
if /i "%~1"=="--lan" (
  powershell -NoProfile -File "%~dp0frontend\scripts\start-lan-preview.ps1" "%~2"
  if errorlevel 1 exit /b 1
)
start "" "http://127.0.0.1:5173"
echo ============================================================
echo   Ready: http://127.0.0.1:5173 (API: http://127.0.0.1:8000)
echo   Logs : storage\temporary\backend.log , storage\temporary\frontend.log
echo ============================================================
exit /b 0

:fail
echo.
echo [FAILED] Launcher stopped safely. Resolve the diagnostic message above and re-run start-cse-portal.bat.
pause
exit /b 1
