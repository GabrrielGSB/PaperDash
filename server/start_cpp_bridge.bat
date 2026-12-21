@echo off
title PaperDash C/C++ Bridge Server
where ngspice >nul 2>nul
if errorlevel 1 echo Info: ngspice nao encontrado ^(opcional, para o SPICE Studio nativo^).

echo Iniciando servidor C/C++ Bridge na porta 8765...
python "%~dp0cpp_bridge.py"
pause
