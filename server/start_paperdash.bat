@echo off
title PaperDash
py "%~dp0paperdash_server.py" --open
if errorlevel 1 python "%~dp0paperdash_server.py" --open
pause
