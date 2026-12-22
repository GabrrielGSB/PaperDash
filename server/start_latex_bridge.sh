./#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="python3"
elif command -v python >/dev/null 2>&1; then
  PYTHON_BIN="python"
else
  echo "Erro: Python 3 nao encontrado no PATH."
  echo "Instale no Debian/Ubuntu: sudo apt install python3"
  exit 1
fi

FOUND_ENGINE=0
for tool in pdflatex xelatex lualatex latexmk tectonic; do
  if command -v "$tool" >/dev/null 2>&1; then
    FOUND_ENGINE=1
  fi
done

if [ "$FOUND_ENGINE" -eq 0 ]; then
  echo "Aviso: nenhum compilador TeX encontrado no PATH."
  echo "Instale TeX Live (ex.: sudo apt install texlive-latex-base texlive-latex-extra) ou Tectonic."
  echo ""
fi

for tool in bibtex biber synctex; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Info: $tool nao encontrado (opcional)."
  fi
done

echo "Iniciando servidor PaperDash LaTeX Bridge na porta ${LATEX_BRIDGE_PORT:-8766}..."
exec "$PYTHON_BIN" "$SCRIPT_DIR/latex_bridge.py"
