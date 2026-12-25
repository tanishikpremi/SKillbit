@echo off
setlocal

set "ROOT=%~dp0"
set "BACKEND_DIR=%ROOT%resume-builder\backend"
set "FRONTEND_DIR=%ROOT%resume-builder\frontend"
set "VENV_PYTHON=%ROOT%venv\Scripts\python.exe"

echo Starting SkillBit...

if not exist "%VENV_PYTHON%" (
    echo [ERROR] Virtual environment not found at "%VENV_PYTHON%"
    echo Create it and run: pip install -r resume-builder\backend\requirements.txt
    pause
    exit /b 1
)

if not exist "%FRONTEND_DIR%\node_modules" (
    echo [ERROR] Frontend dependencies not found at "%FRONTEND_DIR%\node_modules"
    echo Run "npm install" inside resume-builder\frontend first.
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\.env" (
    echo [WARNING] Missing "%BACKEND_DIR%\.env". Copy .env.example to .env if the backend fails to start.
)

REM Start the local Postgres Docker container if it exists and is stopped
where docker >nul 2>nul
if %errorlevel%==0 (
    docker ps --format "{{.Names}}" 2>nul | findstr /x /i "skillbit-postgres" >nul
    if errorlevel 1 (
        docker start skillbit-postgres >nul 2>nul
        if %errorlevel%==0 (
            echo Started Docker container: skillbit-postgres
            timeout /t 2 /nobreak >nul
        )
    )
)

REM Launch backend and frontend in separate windows so logs and dev OTPs stay visible
start "SkillBit Backend" /D "%BACKEND_DIR%" cmd /k ""%VENV_PYTHON%" -m uvicorn main:app --reload --host 127.0.0.1 --port 8000"
start "SkillBit Frontend" /D "%FRONTEND_DIR%" cmd /k "npm run dev -- --host localhost --port 5173 --strictPort"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo SkillBit is starting:
echo   Frontend: http://localhost:5173
echo   Backend:  http://127.0.0.1:8000
echo   API Docs: http://127.0.0.1:8000/docs
echo.
echo Close the "SkillBit Backend" and "SkillBit Frontend" windows to stop the servers.
pause
