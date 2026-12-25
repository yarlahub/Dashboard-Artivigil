@echo off
title ARTIVIGIL Full-Stack Server (SQLite + REST Ingest + SSE)
echo ==============================================================
echo  Menjalankan ARTIVIGIL Full-Stack Server...
echo  Buka di browser: http://127.0.0.1:8080
echo ==============================================================
start "" http://127.0.0.1:8080
node "%~dp0backend\server.mjs"
pause
