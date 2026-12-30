#!/usr/bin/env python3
"""Servidor local do PaperDash: entrega a interface e liga a bridge LaTeX a pedido.

Uso: python server/paperdash_server.py [porta] [--open]
"""
import json
import os
import socket
import subprocess
import sys
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SERVER_DIR)
BRIDGE_PORT = int(os.environ.get("LATEX_BRIDGE_PORT", "8766"))

_bridge = None  # processo iniciado por este servidor


def port_in_use(port):
    with socket.socket() as sock:
        sock.settimeout(0.3)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def start_latex_bridge():
    global _bridge
    if port_in_use(BRIDGE_PORT) or (_bridge and _bridge.poll() is None):
        return "already-running"
    _bridge = subprocess.Popen(
        [sys.executable, os.path.join(SERVER_DIR, "latex_bridge.py")],
        cwd=SERVER_DIR,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    return "started"


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # revalida sempre: sem isso o navegador segue usando JS antigo após uma atualização
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        if self.path != "/api/bridge/latex/start":
            self.send_error(404)
            return
        # Só a própria página do PaperDash pode pedir: o cabeçalho exige preflight
        # de outras origens (não respondido) e o Host barra DNS rebinding.
        port = self.server.server_address[1]
        allowed = {f"localhost:{port}", f"127.0.0.1:{port}"}
        if self.headers.get("Host") not in allowed or self.headers.get("X-PaperDash") != "1":
            self.send_error(403)
            return
        try:
            body, code = {"ok": True, "status": start_latex_bridge()}, 200
        except OSError as err:
            body, code = {"ok": False, "error": str(err)}, 500
        data = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    args = [a for a in sys.argv[1:] if a != "--open"]
    # PORT (usado por ferramentas de preview) vence o argumento
    port = int(os.environ.get("PORT") or (args[0] if args else 8123))
    # No Windows o reuso de endereço deixa dois servidores na mesma porta: melhor falhar.
    ThreadingHTTPServer.allow_reuse_address = os.name != "nt"
    # A fila padrão (5) recusa conexões quando o navegador pede dezenas de arquivos de uma vez
    ThreadingHTTPServer.request_queue_size = 128
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=ROOT_DIR))
    url = f"http://localhost:{port}/"
    print(f"PaperDash em {url} (Ctrl+C para sair)")
    if "--open" in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if _bridge and _bridge.poll() is None:
            _bridge.terminate()


if __name__ == "__main__":
    main()
