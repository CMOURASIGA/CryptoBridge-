@echo off
cd /d "%~dp0"
echo Para pausar o simulador, pressione Ctrl+C nesta janela.
if not "%~1"=="" (
  call npm run paper:run -- "%~1"
  exit /b
)
call npm run paper:run
pause
