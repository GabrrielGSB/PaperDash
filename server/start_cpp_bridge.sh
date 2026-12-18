#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="python3"
elif command -v python >/dev/null 2>&1; then
  PYTHON_BIN="python"
else
  echo "Erro: Python 3 não encontrado no PATH."
  echo "Instale no Debian/Ubuntu: sudo apt install python3"
  exit 1
fi

MISSING_TOOLS=()
for tool in g++ gcc gdb; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    MISSING_TOOLS+=("$tool")
  fi
done

if [ "${#MISSING_TOOLS[@]}" -gt 0 ]; then
  echo "Aviso: ferramentas ausentes no PATH: ${MISSING_TOOLS[*]}"
  echo "Para instalar no Debian/Ubuntu: sudo apt install g++ gcc gdb"
  echo "Para instalar no Fedora: sudo dnf install gcc-c++ gcc gdb"
  echo "Para instalar no Arch: sudo pacman -S gcc gdb"
  echo ""
fi

echo "Iniciando servidor PaperDash C/C++ Bridge na porta ${CPP_BRIDGE_PORT:-8765}..."
exec "$PYTHON_BIN" "$SCRIPT_DIR/cpp_bridge.py"
