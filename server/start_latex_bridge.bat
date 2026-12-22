@echo off
title PaperDash LaTeX Bridge Server
set "FOUND_TEX=0"
where pdflatex >nul 2>nul && set "FOUND_TEX=1"
where xelatex >nul 2>nul && set "FOUND_TEX=1"
where lualatex >nul 2>nul && set "FOUND_TEX=1"
where latexmk >nul 2>nul && set "FOUND_TEX=1"
where tectonic >nul 2>nul && set "FOUND_TEX=1"
if "%FOUND_TEX%"=="0" echo Aviso: nenhum compilador TeX encontrado ^(instale MiKTeX, TeX Live ou Tectonic^).

where bibtex >nul 2>nul
if errorlevel 1 echo Info: bibtex nao encontrado ^(opcional^).

if "%LATEX_BRIDGE_PORT%"=="" set "LATEX_BRIDGE_PORT=8766"
echo Iniciando servidor LaTeX Bridge na porta %LATEX_BRIDGE_PORT%...
python "%~dp0latex_bridge.py"
pause
