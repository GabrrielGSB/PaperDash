@echo off
cd /d "%~dp0.."
py server\paperdash_room.py %*
pause
