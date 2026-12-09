@echo off
cd /d "%~dp0"
start "CryptoBridge painel" cmd /k "npm run paper:panel"
start "" "http://127.0.0.1:4783/"
