@echo off
cd /d "%~dp0"
echo Para pausar o simulador, pressione Ctrl+C nesta janela.
call npm run paper:run
pause
