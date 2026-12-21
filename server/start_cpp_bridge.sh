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

if ! command -v ngspice >/dev/null 2>&1; then
  echo "Info: ngspice não encontrado (opcional, para o SPICE Studio nativo). Debian/Ubuntu: sudo apt install ngspice"
  echo ""
fi

# Passo 5.1: LTspice/QSPICE opcionais, configurados só por variáveis de ambiente do host.
# Exemplo: export SPICE_WINE_PREFIX="$HOME/.wine"
#          export SPICE_LTSPICE_CMD="$HOME/.wine/drive_c/Program Files/ADI/LTspice/LTspice.exe"
for v in SPICE_LTSPICE_CMD SPICE_QSPICE_CMD SPICE_QUX_CMD; do
  p="${!v:-}"
  if [ -n "$p" ] && [ ! -f "$p" ]; then echo "Aviso: $v aponta para um arquivo inexistente."; fi
  if [ -n "$p" ] && [[ "${p,,}" == *.exe ]] && ! command -v wine >/dev/null 2>&1; then
    echo "Aviso: $v é um .exe, mas o wine não está no PATH (sudo apt install wine)."
  fi
done

echo "Iniciando servidor PaperDash C/C++ Bridge na porta ${CPP_BRIDGE_PORT:-8765}..."
exec "$PYTHON_BIN" "$SCRIPT_DIR/cpp_bridge.py"
