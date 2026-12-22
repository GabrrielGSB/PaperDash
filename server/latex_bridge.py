#!/usr/bin/env python3
"""
PaperDash — LaTeX Compilation Bridge (motor PDF Real).
Escuta apenas em 127.0.0.1:${LATEX_BRIDGE_PORT:-8766}.
Suporta FastAPI + Uvicorn (preferido) e fallback HTTP stdlib (ThreadingHTTPServer).
Seguranca: sem -shell-escape, diretorio temporario isolado, timeout rigoroso,
validacao estrita de caminhos contra path traversal, headers CORS + PNA.
"""

import base64
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional

try:
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel
    import uvicorn
    HAS_FASTAPI = True
except ImportError:
    HAS_FASTAPI = False

PORT = int(os.environ.get("LATEX_BRIDGE_PORT", "8766"))
COMPILE_TIMEOUT_SEC = int(os.environ.get("LATEX_COMPILE_TIMEOUT", "30"))
JOB_TTL_SEC = 600  # 10 min para consultas SyncTeX

ALLOWED_ENGINES = ("pdflatex", "xelatex", "lualatex", "latexmk", "tectonic")
ALLOWED_BIB_TOOLS = ("bibtex", "biber", "none")
ALL_TOOLS = ("pdflatex", "xelatex", "lualatex", "latexmk", "bibtex", "biber", "synctex", "tectonic")

IS_WINDOWS = sys.platform.startswith("win")
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if IS_WINDOWS else 0

_JOBS: Dict[str, Dict[str, Any]] = {}
_JOBS_LOCK = threading.Lock()

# Cache em memoria para /health responder em <5 ms (nunca roda subprocess no request)
_TOOLS_CACHE: Dict[str, str] = {}
_TOOLS_CACHE_LOCK = threading.Lock()


def init_tools_cache() -> None:
    found: Dict[str, str] = {}
    for t in ALL_TOOLS:
        if shutil.which(t):
            found[t] = "disponivel"
    with _TOOLS_CACHE_LOCK:
        _TOOLS_CACHE.clear()
        _TOOLS_CACHE.update(found)


def _probe_versions_background() -> None:
    # Pula biber --version porque trava (>3.5s) em algumas instalacoes MiKTeX no Windows
    for t in ("pdflatex", "xelatex", "lualatex", "latexmk", "bibtex", "synctex", "tectonic"):
        exe = shutil.which(t)
        if not exe:
            continue
        try:
            kwargs: Dict[str, Any] = {
                "capture_output": True,
                "text": True,
                "encoding": "utf-8",
                "errors": "replace",
                "stdin": subprocess.DEVNULL,
                "timeout": 2,
            }
            if CREATE_NO_WINDOW:
                kwargs["creationflags"] = CREATE_NO_WINDOW
            res = subprocess.run([exe, "--version"], **kwargs)
            lines = (res.stdout or res.stderr or "").strip().splitlines()
            if lines:
                with _TOOLS_CACHE_LOCK:
                    _TOOLS_CACHE[t] = lines[0][:120]
        except Exception:
            pass


def build_health_payload() -> Dict[str, Any]:
    with _TOOLS_CACHE_LOCK:
        available = dict(_TOOLS_CACHE)
    if not available:
        for t in ALL_TOOLS:
            if shutil.which(t):
                available[t] = "disponivel"
    default_engine = None
    for cand in ALLOWED_ENGINES:
        if cand in available:
            default_engine = cand
            break
    return {
        "ok": True,
        "bridge": "paperdash-latex",
        "port": PORT,
        "tools": available,
        "defaultEngine": default_engine,
        "synctexAvailable": "synctex" in available,
    }


def safe_rel_path(raw: str) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    p = raw.replace("\\", "/").strip()
    if not p or p.startswith("/") or re.match(r"^[A-Za-z]:", p):
        return None
    norm = posixpath.normpath(p)
    if norm in ("", ".", "..") or norm.startswith("../") or "/../" in norm:
        return None
    return norm


def cleanup_old_jobs() -> None:
    now = time.time()
    expired_dirs: List[str] = []
    with _JOBS_LOCK:
        for jid, info in list(_JOBS.items()):
            if now - info["created_at"] > JOB_TTL_SEC:
                expired_dirs.append(info["workdir"])
                _JOBS.pop(jid, None)
        if len(_JOBS) > 6:
            oldest = sorted(_JOBS.items(), key=lambda kv: kv[1]["created_at"])[: len(_JOBS) - 6]
            for jid, info in oldest:
                expired_dirs.append(info["workdir"])
                _JOBS.pop(jid, None)
    for wd in expired_dirs:
        shutil.rmtree(wd, ignore_errors=True)


def parse_tex_log(raw_log: str, default_file: str = "main.tex") -> List[Dict[str, Any]]:
    diagnostics: List[Dict[str, Any]] = []
    lines = raw_log.splitlines()
    cur_file = default_file

    file_push_re = re.compile(r"\(\./([^()\s]+\.(?:tex|bib|sty|cls))")
    err_re = re.compile(r"^!\s+(.+)$")
    file_line_re = re.compile(r"^([^\s:]+):(\d+):\s+(.+)$")
    line_num_re = re.compile(r"^l\.(\d+)\b")
    warn_re = re.compile(r"^(?:LaTeX|Package\s+\S+)\s+Warning:\s+(.+)$", re.IGNORECASE)

    i = 0
    while i < len(lines):
        ln = lines[i]
        fm = file_push_re.search(ln)
        if fm:
            cur_file = fm.group(1)

        flm = file_line_re.match(ln)
        if flm and flm.group(1).endswith((".tex", ".bib", ".sty", ".cls")):
            msg = flm.group(3).strip()
            for j in range(i + 1, min(i + 8, len(lines))):
                ctx_line = lines[j].strip()
                if line_num_re.match(ctx_line):
                    msg = f"{msg} ({ctx_line[:100]})"
                    break
            diagnostics.append({
                "severity": "erro",
                "file": safe_rel_path(flm.group(1)) or default_file,
                "line": int(flm.group(2)),
                "message": msg,
            })
            i += 1
            continue

        em = err_re.match(ln)
        if em:
            msg = em.group(1).strip()
            line_no = 1
            for j in range(i + 1, min(i + 8, len(lines))):
                ctx_line = lines[j].strip()
                lm = line_num_re.match(ctx_line)
                if lm:
                    line_no = int(lm.group(1))
                    msg = f"{msg} ({ctx_line[:100]})"
                    break
            diagnostics.append({
                "severity": "erro",
                "file": cur_file,
                "line": line_no,
                "message": msg,
            })
            i += 1
            continue

        wm = warn_re.match(ln)
        if wm:
            msg = wm.group(1).strip()
            lm = re.search(r"on input line (\d+)", msg)
            diagnostics.append({
                "severity": "aviso",
                "file": cur_file,
                "line": int(lm.group(1)) if lm else 1,
                "message": msg,
            })
        i += 1

    return diagnostics[:80]


def write_project_files(workdir: str, files: List[Dict[str, Any]]) -> Optional[str]:
    for pf in files:
        raw_path = str(pf.get("path", ""))
        content = str(pf.get("content", ""))
        kind = str(pf.get("kind") or "tex")
        rel = safe_rel_path(raw_path)
        if not rel:
            return f"Caminho de arquivo invalido: {raw_path!r}"
        dest = os.path.join(workdir, *rel.split("/"))
        if not os.path.abspath(dest).startswith(os.path.abspath(workdir) + os.sep):
            return f"Caminho fora do diretorio isolado: {raw_path!r}"
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if kind == "image" or content.startswith("data:image/"):
            _, _, b64 = content.partition(",")
            if b64:
                with open(dest, "wb") as fp:
                    fp.write(base64.b64decode(b64))
            continue
        with open(dest, "w", encoding="utf-8", newline="\n") as fp:
            fp.write(content)
    return None


def run_step(cmd: List[str], cwd: str, timeout: float) -> subprocess.CompletedProcess:
    kwargs: Dict[str, Any] = {
        "cwd": cwd,
        "capture_output": True,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "stdin": subprocess.DEVNULL,
        "timeout": timeout,
    }
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    return subprocess.run(cmd, **kwargs)


def handle_compile(payload: Dict[str, Any]) -> Dict[str, Any]:
    cleanup_old_jobs()
    t0 = time.time()

    raw_entry = str(payload.get("entrypoint") or "main.tex")
    entry = safe_rel_path(raw_entry)
    req_engine = str(payload.get("engine") or "pdflatex")
    req_bib = str(payload.get("bibTool") or "bibtex")
    req_synctex = bool(payload.get("synctex", True))
    raw_files = payload.get("files") if isinstance(payload.get("files"), list) else []

    if not entry:
        return {
            "ok": False,
            "pdfBase64": "",
            "compileMs": 0,
            "engineUsed": req_engine,
            "diagnostics": [{"severity": "erro", "file": raw_entry, "line": 1, "message": "Entrypoint invalido."}],
            "rawLog": "Entrypoint invalido.",
        }

    engine = req_engine if req_engine in ALLOWED_ENGINES else "pdflatex"
    if not shutil.which(engine):
        for fallback in ALLOWED_ENGINES:
            if shutil.which(fallback):
                engine = fallback
                break
        else:
            return {
                "ok": False,
                "pdfBase64": "",
                "compileMs": 0,
                "engineUsed": engine,
                "diagnostics": [{
                    "severity": "erro",
                    "file": entry,
                    "line": 1,
                    "message": "Nenhum compilador TeX encontrado no PATH (instale TeX Live, MiKTeX ou Tectonic).",
                }],
                "rawLog": "Nenhum compilador TeX encontrado no PATH.",
            }

    bib_tool = req_bib if req_bib in ALLOWED_BIB_TOOLS else "bibtex"
    workdir = tempfile.mkdtemp(prefix="paperdash_latex_")
    logs: List[str] = []
    job_stem = os.path.splitext(entry)[0]
    synctex_flag = "-synctex=1" if req_synctex else "-synctex=0"
    ok = False

    try:
        err = write_project_files(workdir, raw_files)
        if err:
            shutil.rmtree(workdir, ignore_errors=True)
            return {
                "ok": False,
                "pdfBase64": "",
                "compileMs": int((time.time() - t0) * 1000),
                "engineUsed": engine,
                "diagnostics": [{"severity": "erro", "file": entry, "line": 1, "message": err}],
                "rawLog": err,
            }

        entry_abs = os.path.join(workdir, *entry.split("/"))
        if not os.path.isfile(entry_abs):
            shutil.rmtree(workdir, ignore_errors=True)
            msg = f"Arquivo principal nao encontrado: {entry}"
            return {
                "ok": False,
                "pdfBase64": "",
                "compileMs": int((time.time() - t0) * 1000),
                "engineUsed": engine,
                "diagnostics": [{"severity": "erro", "file": entry, "line": 1, "message": msg}],
                "rawLog": msg,
            }

        remaining = lambda: max(1.0, COMPILE_TIMEOUT_SEC - (time.time() - t0))

        if engine == "tectonic":
            cmd = [engine, "-X", "compile", entry, "--keep-logs"]
            res = run_step(cmd, workdir, remaining())
            logs.append(f"$ {' '.join(cmd)}\n{res.stdout}\n{res.stderr}")
            ok = res.returncode == 0
        elif engine == "latexmk":
            cmd = [engine, "-pdf", "-interaction=nonstopmode", "-halt-on-error", synctex_flag, entry]
            res = run_step(cmd, workdir, remaining())
            logs.append(f"$ {' '.join(cmd)}\n{res.stdout}\n{res.stderr}")
            ok = res.returncode == 0
        else:
            cmd = [engine, "-interaction=nonstopmode", "-halt-on-error", "-file-line-error", synctex_flag, entry]
            res1 = run_step(cmd, workdir, remaining())
            logs.append(f"$ {' '.join(cmd)}\n{res1.stdout}\n{res1.stderr}")

            has_bib = any(str(f.get("path", "")).lower().endswith(".bib") for f in raw_files)
            if res1.returncode == 0 and has_bib and bib_tool != "none" and shutil.which(bib_tool):
                bcmd = [bib_tool, os.path.basename(job_stem)]
                bres = run_step(bcmd, workdir, remaining())
                logs.append(f"$ {' '.join(bcmd)}\n{bres.stdout}\n{bres.stderr}")

            if res1.returncode == 0:
                res2 = run_step(cmd, workdir, remaining())
                logs.append(f"$ {' '.join(cmd)} (2)\n{res2.stdout}\n{res2.stderr}")
                if res2.returncode == 0:
                    res3 = run_step(cmd, workdir, remaining())
                    logs.append(f"$ {' '.join(cmd)} (3)\n{res3.stdout}\n{res3.stderr}")
                    ok = res3.returncode == 0
                else:
                    ok = False
            else:
                ok = False

        pdf_path = os.path.join(workdir, *job_stem.split("/")) + ".pdf"
        log_path = os.path.join(workdir, *job_stem.split("/")) + ".log"
        tex_log = ""
        if os.path.isfile(log_path):
            with open(log_path, "r", encoding="utf-8", errors="replace") as fp:
                tex_log = fp.read()

        raw_log = "\n\n".join(logs) + ("\n\n" + tex_log if tex_log else "")
        diagnostics = parse_tex_log(tex_log or raw_log, entry)

        pdf_b64 = ""
        job_id = ""
        if os.path.isfile(pdf_path):
            with open(pdf_path, "rb") as fp:
                pdf_b64 = base64.b64encode(fp.read()).decode("ascii")
            job_id = uuid.uuid4().hex
            with _JOBS_LOCK:
                _JOBS[job_id] = {
                    "workdir": workdir,
                    "pdf_path": pdf_path,
                    "entry": entry,
                    "created_at": time.time(),
                }
        else:
            ok = False
            shutil.rmtree(workdir, ignore_errors=True)

        return {
            "ok": ok and bool(pdf_b64),
            "pdfBase64": pdf_b64,
            "compileMs": int((time.time() - t0) * 1000),
            "engineUsed": engine,
            "diagnostics": diagnostics,
            "rawLog": raw_log[-40000:],
            "jobId": job_id,
        }
    except subprocess.TimeoutExpired:
        shutil.rmtree(workdir, ignore_errors=True)
        msg = f"Tempo limite de compilacao excedido ({COMPILE_TIMEOUT_SEC}s)."
        return {
            "ok": False,
            "pdfBase64": "",
            "compileMs": int((time.time() - t0) * 1000),
            "engineUsed": engine,
            "diagnostics": [{"severity": "erro", "file": entry, "line": 1, "message": msg}],
            "rawLog": "\n\n".join(logs + [msg]),
        }
    except Exception as exc:
        shutil.rmtree(workdir, ignore_errors=True)
        msg = f"Erro interno na bridge LaTeX: {exc}"
        return {
            "ok": False,
            "pdfBase64": "",
            "compileMs": int((time.time() - t0) * 1000),
            "engineUsed": engine,
            "diagnostics": [{"severity": "erro", "file": entry, "line": 1, "message": msg}],
            "rawLog": msg,
        }


def handle_synctex(payload: Dict[str, Any]) -> Dict[str, Any]:
    if not shutil.which("synctex"):
        return {"ok": False, "error": "Ferramenta synctex nao disponivel."}
    job_id = str(payload.get("jobId") or "")
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
    if not job:
        return {"ok": False, "error": "Sessao de compilacao expirada."}

    workdir = job["workdir"]
    pdf_path = job["pdf_path"]
    mode = str(payload.get("mode") or "forward")

    try:
        if mode == "forward":
            rel = safe_rel_path(str(payload.get("file") or job["entry"]))
            line = payload.get("line")
            col = payload.get("col") or 1
            if not rel or not line:
                return {"ok": False, "error": "Arquivo ou linha invalidos."}
            src = os.path.join(workdir, *rel.split("/"))
            cmd = ["synctex", "view", "-i", f"{int(line)}:{int(col)}:{src}", "-o", pdf_path]
            res = run_step(cmd, workdir, 5.0)
            pm = re.search(r"Page:(\d+)", res.stdout)
            xm = re.search(r"x:([\d.]+)", res.stdout)
            ym = re.search(r"y:([\d.]+)", res.stdout)
            if pm:
                return {
                    "ok": True,
                    "page": int(pm.group(1)),
                    "x": float(xm.group(1)) if xm else 0.0,
                    "y": float(ym.group(1)) if ym else 0.0,
                }
            return {"ok": False, "error": "Posicao nao encontrada no SyncTeX."}

        page = payload.get("page")
        if not page:
            return {"ok": False, "error": "Pagina invalida."}
        cmd = ["synctex", "edit", "-o", f"{int(page)}:{float(payload.get('x') or 0)}:{float(payload.get('y') or 0)}:{pdf_path}"]
        res = run_step(cmd, workdir, 5.0)
        im = re.search(r"Input:(.+)", res.stdout)
        lm = re.search(r"Line:(\d+)", res.stdout)
        if im and lm:
            raw_in = im.group(1).strip()
            try:
                rel_out = os.path.relpath(raw_in, workdir).replace("\\", "/")
            except ValueError:
                rel_out = os.path.basename(raw_in)
            return {"ok": True, "file": rel_out, "line": int(lm.group(1))}
        return {"ok": False, "error": "Linha nao encontrada no SyncTeX."}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


if HAS_FASTAPI:
    from fastapi import Response
    app = FastAPI(title="PaperDash LaTeX Bridge")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_pna_and_nocache_headers(request, call_next):
        origin = request.headers.get("origin") or "*"
        if request.method == "OPTIONS":
            resp = Response(status_code=204)
            resp.headers["Access-Control-Allow-Origin"] = origin
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            resp.headers["Access-Control-Allow-Headers"] = request.headers.get("access-control-request-headers") or "*"
            resp.headers["Access-Control-Allow-Private-Network"] = "true"
            resp.headers["Cache-Control"] = "no-store"
            return resp
        response = await call_next(request)
        response.headers.setdefault("Access-Control-Allow-Origin", origin)
        response.headers["Access-Control-Allow-Private-Network"] = "true"
        response.headers["Cache-Control"] = "no-store"
        return response

    class ProjectFile(BaseModel):
        path: str
        content: str = ""
        kind: Optional[str] = "tex"

    class CompileRequest(BaseModel):
        files: List[ProjectFile]
        entrypoint: str = "main.tex"
        engine: str = "pdflatex"
        bibTool: str = "bibtex"
        synctex: bool = True

    class SynctexRequest(BaseModel):
        jobId: str
        mode: str = "forward"
        file: Optional[str] = None
        line: Optional[int] = None
        col: Optional[int] = 1
        page: Optional[int] = None
        x: Optional[float] = None
        y: Optional[float] = None

    @app.get("/health")
    def health() -> Dict[str, Any]:
        return build_health_payload()

    @app.post("/compile")
    def compile_project(req: CompileRequest) -> Dict[str, Any]:
        return handle_compile(req.model_dump() if hasattr(req, "model_dump") else req.dict())

    @app.post("/synctex")
    def synctex_lookup(req: SynctexRequest) -> Dict[str, Any]:
        return handle_synctex(req.model_dump() if hasattr(req, "model_dump") else req.dict())


class _StdlibHandler(BaseHTTPRequestHandler):
    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _send_json(self, code: int, data: Dict[str, Any]) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/health":
            self._send_json(200, build_health_payload())
            return
        self._send_json(404, {"ok": False, "error": "Endpoint nao encontrado."})

    def do_POST(self) -> None:
        path = self.path.split("?")[0]
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": f"JSON invalido: {exc}"})
            return

        if path == "/compile":
            self._send_json(200, handle_compile(body))
        elif path == "/synctex":
            self._send_json(200, handle_synctex(body))
        else:
            self._send_json(404, {"ok": False, "error": "Endpoint nao encontrado."})

    def log_message(self, format: str, *args: Any) -> None:
        pass


if __name__ == "__main__":
    init_tools_cache()
    threading.Thread(target=_probe_versions_background, daemon=True).start()
    if HAS_FASTAPI:
        print(f"PaperDash LaTeX Bridge (FastAPI) ouvindo em http://127.0.0.1:{PORT}")
        uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
    else:
        print(f"PaperDash LaTeX Bridge (modo stdlib) ouvindo em http://127.0.0.1:{PORT}")
        server = ThreadingHTTPServer(("127.0.0.1", PORT), _StdlibHandler)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
