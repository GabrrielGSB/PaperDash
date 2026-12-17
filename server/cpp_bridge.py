import asyncio
import codecs
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from typing import Dict, List, Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import uvicorn

app = FastAPI(title="PaperDash C/C++ Bridge")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

IS_WINDOWS = sys.platform.startswith("win")
EXE_EXT = ".exe" if IS_WINDOWS else ""
ALLOWED_FLAG_RE = re.compile(r"^-(std=[a-zA-Z0-9+]+|O[0-3s]|march=native|Wall|Wextra|Werror|pedantic|g|lm|pthread)$")


class RunRequest(BaseModel):
    code: str
    lang: str = "cpp"          # "cpp" | "c"
    flags: List[str] = ["-std=c++20", "-O2"]
    stdin: str = ""
    timeout: float = 8.0
    detached: bool = False     # True para abrir janelas nativas (ex.: Dear ImGui)
    extra_files: Optional[Dict[str, str]] = None
    interactive_stdin: bool = False
    session_id: Optional[str] = None


class StdinRequest(BaseModel):
    session_id: str
    data: str = ""
    eof: bool = False


_ACTIVE_STREAM_PROCS: Dict[str, subprocess.Popen] = {}
_ACTIVE_STREAM_LOCK = threading.Lock()


def filter_flags(flags: List[str]) -> List[str]:
    return [f for f in flags if isinstance(f, str) and ALLOWED_FLAG_RE.match(f.strip())]


def get_tool_version(cmd: str) -> Optional[str]:
    path = shutil.which(cmd)
    if not path:
        return None
    try:
        res = subprocess.run([path, "--version"], capture_output=True, text=True, timeout=3)
        first_line = (res.stdout or res.stderr or "").strip().splitlines()
        return first_line[0] if first_line else "disponível"
    except Exception:
        return "disponível"


@app.get("/health")
def health():
    return {
        "ok": True,
        "interactive_stdin": True,
        "platform": sys.platform,
        "tools": {
            "g++": get_tool_version("g++"),
            "gcc": get_tool_version("gcc"),
            "gdb": get_tool_version("gdb"),
        },
    }


@app.post("/run")
def compile_and_run(req: RunRequest):
    is_c = req.lang == "c"
    compiler = "gcc" if is_c else "g++"
    if not shutil.which(compiler):
        return {"ok": False, "stage": "setup", "stderr": f"Compilador '{compiler}' não encontrado no PATH."}

    tmpdir = tempfile.mkdtemp(prefix="paperdash_cpp_")
    src_name = "main.c" if is_c else "main.cpp"
    src_path = os.path.join(tmpdir, src_name)
    exe_path = os.path.join(tmpdir, f"main{EXE_EXT}")

    try:
        with open(src_path, "w", encoding="utf-8") as f:
            f.write(req.code)

        if req.extra_files:
            for fname, fcontent in req.extra_files.items():
                if isinstance(fname, str) and isinstance(fcontent, str) and re.match(r"^[A-Za-z_][A-Za-z0-9_]*\.(h|hpp)$", fname):
                    with open(os.path.join(tmpdir, fname), "w", encoding="utf-8") as ef:
                        ef.write(fcontent)

        flags = filter_flags(req.flags)
        t0 = time.perf_counter()
        comp = subprocess.run(
            [compiler, src_path, "-o", exe_path, *flags],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            timeout=15,
        )
        compile_ms = round((time.perf_counter() - t0) * 1000, 1)

        if comp.returncode != 0:
            return {
                "ok": False,
                "stage": "compile",
                "stderr": comp.stderr,
                "exitCode": comp.returncode,
                "compileMs": compile_ms,
            }

        if req.detached:
            proc = subprocess.Popen([exe_path], cwd=tmpdir)
            return {
                "ok": True,
                "detached": True,
                "pid": proc.pid,
                "compileMs": compile_ms,
                "stdout": f"Processo iniciado em janela separada (PID {proc.pid}).",
                "stderr": "",
            }

        t1 = time.perf_counter()
        run_res = subprocess.run(
            [exe_path],
            cwd=tmpdir,
            input=req.stdin,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=max(0.5, min(req.timeout, 30.0)),
        )
        run_ms = round((time.perf_counter() - t1) * 1000, 1)

        return {
            "ok": run_res.returncode == 0,
            "stage": "run",
            "stdout": run_res.stdout,
            "stderr": run_res.stderr,
            "exitCode": run_res.returncode,
            "compileMs": compile_ms,
            "runMs": run_ms,
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "stage": "timeout", "stderr": "Tempo limite de execução excedido."}
    finally:
        if not req.detached:
            shutil.rmtree(tmpdir, ignore_errors=True)


@app.post("/run_stream")
def compile_and_run_stream(req: RunRequest):
    is_c = req.lang == "c"
    compiler = "gcc" if is_c else "g++"
    if not shutil.which(compiler):
        def err_gen():
            yield json.dumps({"type": "done", "ok": False, "stage": "setup", "stderr": f"Compilador '{compiler}' não encontrado no PATH."}) + "\n"
        return StreamingResponse(err_gen(), media_type="application/x-ndjson")

    tmpdir = tempfile.mkdtemp(prefix="paperdash_cpp_")
    src_name = "main.c" if is_c else "main.cpp"
    src_path = os.path.join(tmpdir, src_name)
    exe_path = os.path.join(tmpdir, f"main{EXE_EXT}")

    def event_stream():
        proc = None
        try:
            with open(src_path, "w", encoding="utf-8") as f:
                f.write(req.code)

            if req.extra_files:
                for fname, fcontent in req.extra_files.items():
                    if isinstance(fname, str) and isinstance(fcontent, str) and re.match(r"^[A-Za-z_][A-Za-z0-9_]*\.(h|hpp)$", fname):
                        with open(os.path.join(tmpdir, fname), "w", encoding="utf-8") as ef:
                            ef.write(fcontent)

            flags = filter_flags(req.flags)
            t0 = time.perf_counter()
            comp = subprocess.run(
                [compiler, src_path, "-o", exe_path, *flags],
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=15,
            )
            compile_ms = round((time.perf_counter() - t0) * 1000, 1)

            if comp.returncode != 0:
                yield json.dumps({
                    "type": "done",
                    "ok": False,
                    "stage": "compile",
                    "stderr": comp.stderr,
                    "exitCode": comp.returncode,
                    "compileMs": compile_ms,
                }) + "\n"
                return

            yield json.dumps({"type": "compiled", "compileMs": compile_ms}) + "\n"

            t1 = time.perf_counter()
            is_interactive = bool(req.interactive_stdin and req.session_id)
            timeout_cap = 3600.0 if (is_interactive or req.timeout > 60.0) else 60.0
            max_timeout = max(0.5, min(req.timeout, timeout_cap))
            proc = subprocess.Popen(
                [exe_path],
                cwd=tmpdir,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                bufsize=0,
            )
            if is_interactive:
                with _ACTIVE_STREAM_LOCK:
                    _ACTIVE_STREAM_PROCS[req.session_id] = proc
            if req.stdin and proc.stdin:
                try:
                    proc.stdin.write(req.stdin.encode("utf-8"))
                    proc.stdin.flush()
                except Exception:
                    pass
            if not is_interactive and proc.stdin:
                try:
                    proc.stdin.close()
                except Exception:
                    pass

            q: "queue.Queue[tuple]" = queue.Queue()

            def pump_pipe(pipe, kind: str):
                dec = codecs.getincrementaldecoder("utf-8")(errors="replace")
                fd = pipe.fileno()
                try:
                    while True:
                        data = os.read(fd, 1024)
                        if not data:
                            tail = dec.decode(b"", final=True)
                            if tail:
                                q.put((kind, tail))
                            break
                        text = dec.decode(data, final=False)
                        if text:
                            q.put((kind, text))
                except Exception:
                    pass
                finally:
                    q.put(("eof", kind))

            t_out = threading.Thread(target=pump_pipe, args=(proc.stdout, "stdout"), daemon=True)
            t_err = threading.Thread(target=pump_pipe, args=(proc.stderr, "stderr"), daemon=True)
            t_out.start()
            t_err.start()

            eof_count = 0
            timed_out = False
            while eof_count < 2:
                elapsed = time.perf_counter() - t1
                if elapsed > max_timeout:
                    timed_out = True
                    try:
                        proc.kill()
                    except Exception:
                        pass
                    break
                try:
                    kind, payload = q.get(timeout=min(0.1, max(0.01, max_timeout - elapsed)))
                    if kind == "eof":
                        eof_count += 1
                    else:
                        yield json.dumps({"type": kind, "chunk": payload}) + "\n"
                except queue.Empty:
                    if proc.poll() is not None and eof_count >= 2:
                        break

            rc = proc.wait(timeout=2) if not timed_out else -1
            run_ms = round((time.perf_counter() - t1) * 1000, 1)
            if timed_out:
                yield json.dumps({
                    "type": "done",
                    "ok": False,
                    "stage": "timeout",
                    "stderr": "Tempo limite de execução excedido.",
                    "compileMs": compile_ms,
                    "runMs": run_ms,
                }) + "\n"
            else:
                yield json.dumps({
                    "type": "done",
                    "ok": rc == 0,
                    "stage": "run",
                    "exitCode": rc,
                    "compileMs": compile_ms,
                    "runMs": run_ms,
                }) + "\n"
        except subprocess.TimeoutExpired:
            yield json.dumps({"type": "done", "ok": False, "stage": "timeout", "stderr": "Tempo limite de execução excedido."}) + "\n"
        finally:
            if req.session_id:
                with _ACTIVE_STREAM_LOCK:
                    if _ACTIVE_STREAM_PROCS.get(req.session_id) is proc:
                        _ACTIVE_STREAM_PROCS.pop(req.session_id, None)
            if proc and proc.stdin:
                try:
                    proc.stdin.close()
                except Exception:
                    pass
            if proc and proc.poll() is None:
                try:
                    proc.kill()
                except Exception:
                    pass
            shutil.rmtree(tmpdir, ignore_errors=True)

    return StreamingResponse(event_stream(), media_type="application/x-ndjson")


@app.post("/run_stdin")
def post_run_stdin(req: StdinRequest):
    with _ACTIVE_STREAM_LOCK:
        proc = _ACTIVE_STREAM_PROCS.get(req.session_id)
    if not proc or proc.poll() is not None or not proc.stdin:
        return {"ok": False, "error": "Processo não está ativo ou stdin foi fechado."}
    try:
        if req.data:
            proc.stdin.write(req.data.encode("utf-8"))
            proc.stdin.flush()
        if req.eof:
            proc.stdin.close()
        return {"ok": True}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# -------------------- DEBUGGER INTERATIVO VIA GDB/MI --------------------

def unescape_mi_string(raw: str) -> str:
    return (
        raw.replace('\\"', '"')
        .replace("\\n", "\n")
        .replace("\\t", "\t")
        .replace("\\r", "\r")
        .replace("\\\\", "\\")
    )


def parse_variables(line: str) -> List[Dict[str, str]]:
    items: List[Dict[str, str]] = []
    for m in re.finditer(r'\{name="([^"]*)"(?:,arg="[^"]*")?(?:,type="([^"]*)")?,value="((?:[^"\\]|\\.)*)"\}', line):
        items.append({
            "name": m.group(1),
            "type": m.group(2) or "",
            "value": unescape_mi_string(m.group(3)),
        })
    return items


def parse_stack(line: str) -> List[Dict[str, object]]:
    frames: List[Dict[str, object]] = []
    for m in re.finditer(r'frame=\{([^}]*)\}', line):
        body = m.group(1)
        func = re.search(r'func="([^"]*)"', body)
        ln = re.search(r'line="(\d+)"', body)
        file_m = re.search(r'file="([^"]*)"', body)
        frames.append({
            "func": func.group(1) if func else "?",
            "line": int(ln.group(1)) if ln else None,
            "file": file_m.group(1) if file_m else "",
        })
    return frames


@app.websocket("/debug")
async def debug_ws(ws: WebSocket):
    await ws.accept()
    proc: Optional[asyncio.subprocess.Process] = None
    reader_task: Optional[asyncio.Task] = None
    tmpdir: Optional[str] = None
    breakpoints: Dict[int, str] = {}   # line -> bp_number
    pending_tokens: Dict[int, str] = {}
    token_seq = 1
    src_name = "main.cpp"

    async def send_mi(cmd: str, tag: str = "") -> int:
        nonlocal token_seq
        if not proc or not proc.stdin:
            return 0
        tok = token_seq
        token_seq += 1
        if tag:
            pending_tokens[tok] = tag
        proc.stdin.write(f"{tok}{cmd}\n".encode("utf-8"))
        await proc.stdin.drain()
        return tok

    async def cleanup():
        nonlocal proc, reader_task, tmpdir
        if reader_task:
            reader_task.cancel()
            reader_task = None
        if proc:
            try:
                if proc.returncode is None:
                    proc.terminate()
                    await asyncio.wait_for(proc.wait(), timeout=2.0)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
            proc = None
        if tmpdir:
            shutil.rmtree(tmpdir, ignore_errors=True)
            tmpdir = None
        breakpoints.clear()
        pending_tokens.clear()

    async def read_gdb_output():
        assert proc and proc.stdout
        while True:
            raw = await proc.stdout.readline()
            if not raw:
                break
            line = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            if not line or line == "(gdb)":
                continue

            # Saída de console (~"...")
            if line.startswith('~"'):
                text = unescape_mi_string(line[2:-1] if line.endswith('"') else line[2:])
                await ws.send_json({"type": "stdout", "data": text})
                continue

            # Saída de log interno do GDB (&"...")
            if line.startswith('&"'):
                continue

            # Evento assíncrono de parada (*stopped,...)
            if line.startswith("*stopped"):
                reason_m = re.search(r'reason="([^"]*)"', line)
                reason = reason_m.group(1) if reason_m else "stopped"
                if reason in ("exited-normally", "exited", "exited-signalled"):
                    await ws.send_json({"type": "exited", "reason": reason})
                else:
                    ln_m = re.search(r'\bline="(\d+)"', line)
                    paused_line = int(ln_m.group(1)) if ln_m else None
                    await ws.send_json({"type": "paused", "line": paused_line, "reason": reason})
                    await send_mi("-stack-list-variables --all-values", "vars")
                    await send_mi("-stack-list-frames", "stack")
                continue

            # Resposta de token (^done / ^error)
            tok_m = re.match(r"^(\d+)\^(done|error)(?:,(.*))?$", line)
            if tok_m:
                tok = int(tok_m.group(1))
                kind = tok_m.group(2)
                payload = tok_m.group(3) or ""
                tag = pending_tokens.pop(tok, "")

                if kind == "error":
                    msg_m = re.search(r'msg="((?:[^"\\]|\\.)*)"', payload)
                    msg = unescape_mi_string(msg_m.group(1)) if msg_m else payload
                    await ws.send_json({"type": "error", "message": msg})
                elif tag == "vars":
                    await ws.send_json({"type": "variables", "items": parse_variables(payload)})
                elif tag == "stack":
                    await ws.send_json({"type": "stack", "frames": parse_stack(payload)})
                elif tag.startswith("bp:"):
                    bp_line = int(tag.split(":")[1])
                    num_m = re.search(r'bkpt=\{number="(\d+)"', payload)
                    if num_m:
                        breakpoints[bp_line] = num_m.group(1)
                        await ws.send_json({"type": "breakpoint_set", "line": bp_line, "active": True})
                elif tag.startswith("eval:"):
                    expr = tag[5:]
                    val_m = re.search(r'value="((?:[^"\\]|\\.)*)"', payload)
                    val = unescape_mi_string(val_m.group(1)) if val_m else ""
                    await ws.send_json({"type": "eval", "expr": expr, "value": val})

    try:
        while True:
            msg = await ws.receive_json()
            action = msg.get("action")

            if action == "start":
                await cleanup()
                lang = msg.get("lang", "cpp")
                is_c = lang == "c"
                compiler = "gcc" if is_c else "g++"
                if not shutil.which(compiler) or not shutil.which("gdb"):
                    await ws.send_json({"type": "error", "message": f"{compiler} ou gdb não encontrado no PATH."})
                    continue

                tmpdir = tempfile.mkdtemp(prefix="paperdash_dbg_")
                src_name = "main.c" if is_c else "main.cpp"
                src_path = os.path.join(tmpdir, src_name)
                exe_path = os.path.join(tmpdir, f"main_dbg{EXE_EXT}")
                with open(src_path, "w", encoding="utf-8") as f:
                    f.write(msg.get("code", ""))

                comp = subprocess.run(
                    [compiler, "-g", "-O0", src_path, "-o", exe_path],
                    cwd=tmpdir,
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
                if comp.returncode != 0:
                    await ws.send_json({"type": "compile_error", "stderr": comp.stderr})
                    await cleanup()
                    continue

                proc = await asyncio.create_subprocess_exec(
                    "gdb", "--interpreter=mi2", "--quiet", exe_path,
                    cwd=tmpdir,
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.STDOUT,
                )
                reader_task = asyncio.create_task(read_gdb_output())
                await ws.send_json({"type": "started"})

                for bp_line in msg.get("breakpoints", []):
                    await send_mi(f"-break-insert {src_name}:{int(bp_line)}", f"bp:{int(bp_line)}")
                await send_mi("-exec-run")

            elif action == "continue":
                await send_mi("-exec-continue")
            elif action == "step_over":
                await send_mi("-exec-next")
            elif action == "step_into":
                await send_mi("-exec-step")
            elif action == "step_out":
                await send_mi("-exec-finish")
            elif action == "toggle_breakpoint":
                bp_line = int(msg.get("line", 0))
                if bp_line in breakpoints:
                    bp_num = breakpoints.pop(bp_line)
                    await send_mi(f"-break-delete {bp_num}")
                    await ws.send_json({"type": "breakpoint_set", "line": bp_line, "active": False})
                elif bp_line > 0:
                    await send_mi(f"-break-insert {src_name}:{bp_line}", f"bp:{bp_line}")
            elif action == "eval":
                expr = str(msg.get("expr", "")).replace('"', '\\"')
                await send_mi(f'-data-evaluate-expression "{expr}"', f"eval:{msg.get('expr', '')}")
            elif action == "stdin":
                if proc and proc.stdin:
                    proc.stdin.write((str(msg.get("data", "")) + "\n").encode("utf-8"))
                    await proc.stdin.drain()
            elif action == "stop":
                await cleanup()
                await ws.send_json({"type": "stopped"})

    except WebSocketDisconnect:
        pass
    finally:
        await cleanup()


if __name__ == "__main__":
    host = os.environ.get("CPP_BRIDGE_HOST", "127.0.0.1")
    port = int(os.environ.get("CPP_BRIDGE_PORT", "8765"))
    uvicorn.run(app, host=host, port=port)
