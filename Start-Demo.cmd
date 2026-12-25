@echo off
cd /d "%~dp0"
echo BiteRush local test. Requires Node.js 24. Wait for the local URL.
node demo/server.mjs
pause
