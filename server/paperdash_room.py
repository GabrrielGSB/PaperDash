#!/usr/bin/env python3
"""Salas de colaboração do PaperDash: Lousa e Modelagem 3D (só biblioteca padrão).

Roda no computador do Host, separado do paperdash_server.py:
  - entrega aos convidados apenas os arquivos do app (nunca .git, server/, Planos/ etc.);
  - guarda o estado da sala na memória e repassa as alterações (long polling);
  - não expõe compilador nem bridge nenhuma.

Uso: py server/paperdash_room.py [porta]
"""
import json
import os
import posixpath
import secrets
import socket
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8124

PUBLIC_FILES = {"/", "/index.html", "/sw.js", "/manifest.webmanifest"}
PUBLIC_DIRS = ("/css/", "/js/", "/vendor/", "/icons/")

MAX_BODY = 20 * 1024 * 1024
POLL_SECONDS = 20
AWAY_SECONDS = 35
LOG_LIMIT = 4000
COLLECTIONS = ("nodes", "arrows", "strokes", "cadShapes", "layers")
COLORS = ("#e11d48", "#059669", "#d97706", "#0284c7", "#9333ea", "#db2777")


COLLECTIONS_3D = ("parts", "joints", "meta", "animations")


class Room:
    def __init__(self, collections=COLLECTIONS):
        self.collections = collections
        self.code = secrets.token_urlsafe(9)
        self.host_key = secrets.token_urlsafe(18)
        self.cond = threading.Condition()
        self.reset()

    def reset(self):
        self.ready = False
        self.seq = 0
        self.state = {c: {} for c in self.collections}
        self.assets = {}
        self.log = []
        self.people = {}
        self.guests = 0

    def expire(self):
        now = time.time()
        for pid in [p for p, v in self.people.items() if now - v["seen"] > AWAY_SECONDS]:
            del self.people[pid]
            self.bump()

    def bump(self, op=None, author=None):
        self.seq += 1
        self.log.append((self.seq, author, op))
        del self.log[:-LOG_LIMIT]
        self.cond.notify_all()

    def roster(self):
        return [{"id": pid, "name": v["name"], "color": v["color"], "host": v["host"], "lock": v["lock"]}
                for pid, v in self.people.items()]

    def snapshot(self):
        return {"state": {c: list(self.state[c].values()) for c in self.collections}, "assets": list(self.assets.values())}

    def join(self, body):
        is_host = secrets.compare_digest(str(body.get("hostKey") or ""), self.host_key)
        if is_host:
            board = body.get("board") or {}
            self.reset()  # o Host sempre recomeça a sala a partir da lousa dele
            for c in self.collections:
                self.state[c] = {o["id"]: o for o in board.get(c) or [] if isinstance(o, dict) and isinstance(o.get("id"), str)}
            for asset in body.get("assets") or []:
                self.assets[str(asset.get("asset_id"))] = asset
            self.ready = True
        elif not self.ready:
            return 409, {"error": "O Host ainda não abriu a sala."}
        if not is_host:
            self.guests += 1
        pid = secrets.token_urlsafe(9)
        name = str(body.get("name") or "").strip()[:30] or ("Host" if is_host else f"Convidado {self.guests}")
        color = "#4f46e5" if is_host else COLORS[(self.guests - 1) % len(COLORS)]
        self.people[pid] = {"name": name, "color": color, "host": is_host, "lock": [], "seen": time.time()}
        self.bump()
        return 200, {"id": pid, "seq": self.seq, "people": self.roster(), **self.snapshot()}

    def push(self, pid, body):
        me = self.people[pid]
        lock = [str(x) for x in body.get("lock") or []][:200]
        taken = {i for p, v in self.people.items() if p != pid for i in v["lock"]}
        lock = [i for i in lock if i not in taken]
        if lock != me["lock"]:
            me["lock"] = lock
            self.bump()
        for asset in body.get("assets") or []:
            self.assets[str(asset.get("asset_id"))] = asset
            self.bump({"asset": asset}, pid)
        rejected = []
        for op in body.get("ops") or []:
            col, oid = op.get("col"), op.get("id")
            if col not in self.collections or not isinstance(oid, str):
                continue
            if oid in taken:  # bloco travado por outra pessoa: devolve o valor atual
                rejected.append({"col": col, "id": oid, "value": self.state[col].get(oid)})
                continue
            value = op.get("value")
            if value is None:
                self.state[col].pop(oid, None)
            elif isinstance(value, dict) and value.get("id") == oid:
                self.state[col][oid] = value
            else:
                continue
            self.bump({"col": col, "id": oid, "value": value}, pid)
        return 200, {"rejected": rejected, "seq": self.seq}

    def poll(self, pid, since):
        deadline = time.time() + POLL_SECONDS
        while True:
            self.people[pid]["seen"] = time.time()
            self.expire()
            if self.seq > since or time.time() >= deadline:
                break
            self.cond.wait(min(1.0, max(0.05, deadline - time.time())))
            if pid not in self.people:
                return 410, {"error": "Sessão encerrada."}
        if self.log and since < self.log[0][0] - 1:
            return 410, {"error": "Conexão muito atrasada; entre de novo."}
        # n: a ordem da mudança na sala, para quem recebe saber se a dele é mais nova
        ops = [{**op, "n": seq} for seq, author, op in self.log if seq > since and op and author != pid]
        return 200, {"seq": self.seq, "ops": ops, "people": self.roster()}


ROOM = Room()
ROOM_3D = Room(COLLECTIONS_3D)


def lan_address():
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("10.255.255.255", 1))  # não envia nada; só escolhe a interface
        return probe.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        probe.close()


def is_local_origin(origin):
    host = urlsplit(origin or "").hostname
    return host in ("localhost", "127.0.0.1", "::1")


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        origin = self.headers.get("Origin") if self.headers else None
        # só o PaperDash aberto no próprio computador pode falar com a sala de outra porta
        if origin and is_local_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-PaperDash")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        super().end_headers()

    # ---- arquivos ----
    def public_path(self):
        path = posixpath.normpath(unquote(urlsplit(self.path).path))
        if "\\" in path or any(part.startswith(".") for part in path.split("/") if part):
            return False
        return path in PUBLIC_FILES or (path.startswith(PUBLIC_DIRS) and os.path.isfile(os.path.join(ROOT, path.lstrip("/"))))

    def do_GET(self):
        if not self.public_path():
            return self.send_error(404)
        super().do_GET()

    def do_HEAD(self):
        if not self.public_path():
            return self.send_error(404)
        super().do_HEAD()

    def list_directory(self, path):
        self.send_error(404)

    # ---- sala ----
    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def reply(self, status, data):
        raw = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def is_this_computer(self):
        """Pedido feito no próprio PC do Host, e não vindo por túnel ou pela rede."""
        forwarded = any(self.headers.get(h) for h in ("X-Forwarded-For", "Cf-Connecting-Ip", "Forwarded"))
        return (not forwarded and self.client_address[0] == "127.0.0.1"
                and self.headers.get("Host") in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")
                and self.headers.get("X-PaperDash") == "1")

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                return self.reply(413, {"error": "Conteúdo grande demais."})
            body = json.loads(self.rfile.read(length) or b"{}")
            if path == "/api/room/info":
                origin = self.headers.get("Origin")
                if not self.is_this_computer() or (origin and not is_local_origin(origin)):
                    return self.reply(403, {"error": "Só o Host pode ver isto."})
                room, query = (ROOM_3D, "room3d") if body.get("kind") == "model3d" else (ROOM, "room")
                return self.reply(200, {"code": room.code, "hostKey": room.host_key, "link": f"http://{lan_address()}:{PORT}/?{query}={room.code}"})
            code = str(body.get("code") or "")
            room = next((r for r in (ROOM, ROOM_3D) if secrets.compare_digest(code, r.code)), None)
            if room is None:
                time.sleep(0.5)
                return self.reply(403, {"error": "Código de sala inválido."})
            with room.cond:
                room.expire()
                if path == "/api/room/join":
                    status, data = room.join(body)
                else:
                    pid = body.get("id")
                    if pid not in room.people:
                        status, data = 410, {"error": "Sessão encerrada."}
                    elif path == "/api/room/push":
                        room.people[pid]["seen"] = time.time()
                        status, data = room.push(pid, body)
                    elif path == "/api/room/poll":
                        status, data = room.poll(pid, int(body.get("since") or 0))
                    elif path == "/api/room/leave":
                        del room.people[pid]
                        room.bump()
                        status, data = 200, {}
                    else:
                        status, data = 404, {"error": "Rota desconhecida."}
            self.reply(status, data)
        except (ValueError, TypeError, AttributeError, KeyError):
            self.reply(400, {"error": "Pedido inválido."})
        except (BrokenPipeError, ConnectionError):
            pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # o navegador pede dezenas de arquivos de uma vez
    allow_reuse_address = os.name != "nt"


if __name__ == "__main__":
    try:
        server = Server((os.environ.get("PAPERDASH_ROOM_BIND", "0.0.0.0"), PORT), partial(Handler, directory=ROOT))
    except OSError:
        sys.exit(f"A porta {PORT} já está em uso. A sala já está aberta?")
    print("Sala do PaperDash aberta. Deixe esta janela aberta.")
    print(f"  No seu PaperDash: abra a Lousa ou a Modelagem 3D e clique no botão de colaboração.")
    print(f"  Link na mesma rede: http://{lan_address()}:{PORT}/?room={ROOM.code}")
    print(f"  Pela internet (opcional): cloudflared tunnel --url http://localhost:{PORT}")
    print(f"  e envie o endereço do túnel seguido de /?room={ROOM.code}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
