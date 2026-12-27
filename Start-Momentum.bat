@echo off
cd /d "%~dp0"

start "Momentum Backend" cmd /k "node server\server.cjs"
timeout /t 2 /nobreak >nul
start "Momentum Frontend" cmd /k "npm run dev -- --host 0.0.0.0"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

exit

