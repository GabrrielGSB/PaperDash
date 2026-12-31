#!/usr/bin/env python3
"""
PaperDash 3D Preview Server (Porta 8200)
Serve os arquivos estaticos do PaperDash sem cache (IPv4 + IPv6 dual-stack)
e fornece POST /api/save-print para salvar capturas em:
  <Area de Trabalho>/Prints dos Modelos/<Nome da Peca>/<angulo>_<NNN>.png
"""

import argparse
import base64
import json
import mimetypes
import os
import re
import socket
import sys
import threading
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

# Garante MIME types corretos no Windows para ES Modules (.js / .mjs)
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


def sanitize_windows_name(name: str, fallback: str = "Modelo_3D") -> str:
    """Remove caracteres invalidos de caminhos no Windows mantendo acentos e espacos."""
    if not name:
        return fallback
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", str(name))
    cleaned = re.sub(r"\s+", " ", cleaned).strip().rstrip(". ")
    return cleaned or fallback


def next_sequence_number(folder: str) -> int:
    """Retorna o proximo indice sequencial (1, 2, 3...) considerando PNGs ja existentes na pasta."""
    max_num = 0
    if os.path.isdir(folder):
        for fname in os.listdir(folder):
            if not fname.lower().endswith(".png"):
                continue
            m = re.search(r"_(\d{3,})\.png$", fname, re.IGNORECASE)
            if m:
                max_num = max(max_num, int(m.group(1)))
            else:
                max_num = max(max_num, 1)
    return max_num + 1


class DualStackHTTPServer(ThreadingHTTPServer):
    """Escuta simultaneamente em IPv6 (::1) e IPv4 (127.0.0.1) para evitar falhas em localhost no Windows."""
    address_family = socket.AF_INET6
    allow_reuse_address = True

    def server_bind(self):
        try:
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        except OSError:
            pass
        super().server_bind()


def make_handler(root_dir: str, prints_dir: str):
    class PreviewHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=root_dir, **kwargs)

        def end_headers(self):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
            super().end_headers()

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self):
            # Ignora revalidacao condicional (304) para sempre servir arquivos atualizados do disco
            if "If-Modified-Since" in self.headers:
                del self.headers["If-Modified-Since"]
            if "If-None-Match" in self.headers:
                del self.headers["If-None-Match"]

            if self.path.split("?", 1)[0] == "/api/health":
                payload = json.dumps({
                    "ok": True,
                    "server": "paperdash_preview_v3",
                    "root": root_dir,
                    "printsDir": prints_dir,
                }, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return
            super().do_GET()

        def do_POST(self):
            if self.path.split("?", 1)[0] != "/api/save-print":
                self.send_error(404, "Endpoint nao encontrado")
                return

            try:
                content_len = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(content_len)
                data = json.loads(raw_body.decode("utf-8"))

                piece_raw = data.get("pieceName") or "Modelo_3D"
                view_raw = data.get("viewLabel") or "VISTA"
                image_data = data.get("imageData") or ""

                if "," in image_data:
                    image_data = image_data.split(",", 1)[1]
                png_bytes = base64.b64decode(image_data)

                piece_folder = sanitize_windows_name(piece_raw, "Modelo_3D")
                view_slug = sanitize_windows_name(view_raw, "VISTA").replace(" ", "_")

                # Cria "Prints dos Modelos" e a subpasta da peca automaticamente caso nao existam
                target_dir = os.path.join(prints_dir, piece_folder)
                os.makedirs(target_dir, exist_ok=True)

                seq = next_sequence_number(target_dir)
                filename = f"{view_slug}_{seq:03d}.png"
                full_path = os.path.join(target_dir, filename)

                with open(full_path, "wb") as f:
                    f.write(png_bytes)

                resp = {
                    "ok": True,
                    "pieceFolder": piece_folder,
                    "filename": filename,
                    "fullPath": full_path,
                    "relativePath": os.path.join("Prints dos Modelos", piece_folder, filename),
                }
                payload = json.dumps(resp, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                print(f"[PRINT SALVO] {full_path}", flush=True)
            except Exception as exc:
                err = json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(err)))
                self.end_headers()
                self.wfile.write(err)
                print(f"[ERRO AO SALVAR PRINT] {exc}", file=sys.stderr, flush=True)

    return PreviewHandler


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    default_root = os.path.abspath(os.path.join(script_dir, "..", "..", ".."))
    default_prints = os.path.join(os.path.dirname(default_root), "Prints dos Modelos")

    parser = argparse.ArgumentParser(description="Servidor local do Preview 3D PaperDash")
    parser.add_argument("--port", type=int, default=8200)
    parser.add_argument("--root", type=str, default=default_root)
    parser.add_argument("--prints-dir", type=str, default=default_prints)
    parser.add_argument("--open-browser", action="store_true")
    args = parser.parse_args()

    root_dir = os.path.abspath(args.root)
    prints_dir = os.path.abspath(args.prints_dir)
    handler = make_handler(root_dir, prints_dir)

    try:
        server = DualStackHTTPServer(("::", args.port), handler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)

    preview_url = f"http://localhost:{args.port}/js/componentes/eletronica-3d/preview.html?t={int(time.time())}"
    print(f"Servidor PaperDash 3D ativo em http://localhost:{args.port}", flush=True)
    print(f"Raiz: {root_dir}", flush=True)
    print(f"Pasta de prints: {prints_dir}", flush=True)

    if args.open_browser:
        threading.Timer(0.25, lambda: webbrowser.open(preview_url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
