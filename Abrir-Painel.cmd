@echo off
cd /d "%~dp0"
if /i "%~1"=="--headless" (
  call npm run paper:panel
  exit /b
)
start "CryptoBridge painel" cmd /k "npm run paper:panel"
powershell -NoProfile -Command "for ($i=0;$i -lt 30;$i++){try{Invoke-WebRequest 'http://127.0.0.1:4783/' -TimeoutSec 1 -UseBasicParsing ^| Out-Null;exit 0}catch{Start-Sleep -Seconds 1}};exit 1"
if errorlevel 1 (
  echo Painel indisponivel. Consulte a janela do servidor.
  exit /b 1
)
start "" "http://127.0.0.1:4783/"
