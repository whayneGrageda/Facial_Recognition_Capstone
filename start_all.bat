@echo off
setlocal EnableExtensions
title FaceTrack - Starting All Services
cd /d "%~dp0"

echo ============================================
echo  FaceTrack - Starting All Services
echo ============================================
echo.

set "ROOT=%~dp0"
set "BACKEND=%ROOT%Facial_Recognition_Backend"
set "FRONTEND=%ROOT%Facial_Recognition_Frontend"
set "LOGIC=%ROOT%Facial_Recognition_Logic"

echo [Preflight] Checking required commands...
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Install Node.js 18+ and reopen this file.
    goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH. Install Node.js 18+ and reopen this file.
    goto :fail
)
where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python was not found in PATH. Install Python 3.9+ and reopen this file.
    goto :fail
)

if not exist "%BACKEND%\node_modules" (
    echo [ERROR] Backend dependencies are missing. Run: cd Facial_Recognition_Backend ^&^& npm install
    goto :fail
)
if not exist "%FRONTEND%\node_modules" (
    echo [ERROR] Frontend dependencies are missing. Run: cd Facial_Recognition_Frontend ^&^& npm install
    goto :fail
)
if not exist "%BACKEND%\.env" (
    echo [WARNING] Facial_Recognition_Backend\.env is missing. Copy it from .env.example and configure it.
)
if not exist "%LOGIC%\.env" (
    echo [WARNING] Facial_Recognition_Logic\.env is missing. Copy it from .env.example and configure it.
)

if not exist "%FRONTEND%\public\models\face_landmarker.task" (
    echo [WARNING] Face pose model missing: Facial_Recognition_Frontend\public\models\face_landmarker.task
    echo           Registration pose gating will not work until this file is restored.
)
if not exist "%FRONTEND%\public\mediapipe\wasm\vision_wasm_internal.wasm" (
    echo [WARNING] MediaPipe WASM runtime missing from Facial_Recognition_Frontend\public\mediapipe\wasm
)
if not exist "%LOGIC%\models\MiniFASNetV2.onnx" (
    echo [WARNING] Anti-spoof model missing from Facial_Recognition_Logic\models.
    echo           The logic service will try to download it on first run; anti-spoofing fails closed.
)

netstat -ano 2>nul | findstr /R /C:":3002 .*LISTENING" >nul
if not errorlevel 1 (
    echo [WARNING] Port 3002 is already in use. Close the old backend window before continuing.
)
netstat -ano 2>nul | findstr /R /C:":5173 .*LISTENING" >nul
if not errorlevel 1 (
    echo [WARNING] Port 5173 is already in use. Close the old frontend window before continuing.
)

echo.
echo [1/3] Starting Backend on port 3002...
start "FaceTrack Backend" /D "%BACKEND%" cmd /k "npm run dev"

echo      Waiting for backend health check...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok=$false; for($i=0; $i -lt 40; $i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3002/health' -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if($ok){ exit 0 } else { exit 1 }" >nul 2>nul
if errorlevel 1 (
    echo [WARNING] Backend health check did not respond yet. Check the "FaceTrack Backend" window for errors.
) else (
    echo      Backend is healthy.
)

echo.
echo [2/3] Starting Frontend on port 5173...
start "FaceTrack Frontend" /D "%FRONTEND%" cmd /k "npm run dev"

echo.
echo [3/3] Starting Facial Recognition Logic...
echo      Camera windows will open. Press q in either camera window to quit.
start "FaceTrack Logic" /D "%LOGIC%" cmd /k "python main.py"

echo.
echo ============================================
echo  Services started in separate windows:
echo    Backend  -^> http://localhost:3002
echo    Health   -^> http://localhost:3002/health
echo    Frontend -^> http://localhost:5173
echo    Anti-spoof toggle -^> press A in either camera window (or click its button)
echo    Logic    -^> Python camera windows (Time In / Time Out)
echo.
echo  Notes:
echo   - Registration works even if the camera logic window is closed;
echo     the backend starts a one-off local enrollment validator automatically.
echo   - The live camera windows are required for attendance recognition.
echo   - First run may download InsightFace/MiniFASNet models into models/.
echo   - Camera backend/resolution is selected automatically (MSMF preferred).
echo ============================================
echo.
echo Press any key to close this launcher window. The services keep running.
pause >nul
exit /b 0

:fail
echo.
echo Startup stopped because prerequisites are missing.
pause
exit /b 1
