import asyncio
import base64
import codecs
import functools
import hashlib
import json
import os
import platform
import queue
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
from typing import Awaitable, Callable, Dict, Iterator, List, Optional, Tuple

try:
    import pty
    import termios
    HAS_PTY = True
except ImportError:
    HAS_PTY = False

try:
    from fastapi import FastAPI, WebSocket, WebSocketDisconnect
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import StreamingResponse
    from pydantic import BaseModel
    import uvicorn
    HAS_FASTAPI = True
except ImportError:
    HAS_FASTAPI = False


try:
    import spice_bridge
except Exception as exc:  # um erro no SPICE não pode derrubar o C/C++
    print(f"SPICE desativado na ponte: {exc}")
    spice_bridge = None

try:
    import arduino_bridge
except Exception as exc:
    print(f"Arduino desativado na ponte: {exc}")
    arduino_bridge = None

IS_WINDOWS = sys.platform.startswith("win")
IS_MACOS = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")
OS_FAMILY = "windows" if IS_WINDOWS else ("macos" if IS_MACOS else ("linux" if IS_LINUX else sys.platform))
EXE_EXT = ".exe" if IS_WINDOWS else ""

ALLOWED_FLAG_RE = re.compile(
    r"^-(std=[a-zA-Z0-9+]+|O[0-3s]|march=native|Wall|Wextra|Werror|pedantic|g|lm|pthread|ldl|fsigned-char|fno-omit-frame-pointer)$"
)

_ACTIVE_STREAM_PROCS: Dict[str, subprocess.Popen] = {}
_ACTIVE_STREAM_LOCK = threading.Lock()


def filter_flags(flags: List[str]) -> List[str]:
    if not isinstance(flags, list):
        return []
    out: List[str] = []
    seen = set()
    for f in flags:
        if isinstance(f, str):
            trimmed = f.strip()
            if ALLOWED_FLAG_RE.match(trimmed) and trimmed not in seen:
                seen.add(trimmed)
                out.append(trimmed)
    return out


def prepare_compile_flags(flags: List[str], lang: str, code: str, compiler: str) -> List[str]:
    clean = filter_flags(flags)
    if IS_LINUX or IS_MACOS:
        if lang == "c" and "-lm" not in clean:
            clean.append("-lm")
        if ("<thread>" in code or "<pthread.h>" in code) and "-pthread" not in clean:
            clean.append("-pthread")
    if IS_MACOS and "clang" in os.path.basename(compiler) and platform.machine() == "arm64":
        clean = [f for f in clean if f != "-march=native"]
    return clean


def resolve_compiler(lang: str, preferred: Optional[str] = None) -> Tuple[Optional[str], str]:
    is_c = lang == "c"
    candidates = ["gcc", "clang"] if is_c else ["g++", "clang++"]
    if isinstance(preferred, str) and preferred in candidates:
        candidates = [preferred] + [c for c in candidates if c != preferred]
    for cmd in candidates:
        if shutil.which(cmd):
            return cmd, cmd
    return None, candidates[0]


def get_tool_version(cmd: str) -> Optional[str]:
    path = shutil.which(cmd)
    if not path:
        return None
    return _version_of(path)


@functools.lru_cache(maxsize=None)
def _version_of(path: str) -> str:
    """Primeira linha do --version. Guardada: abrir os compiladores a cada /health levava quase meio segundo."""
    try:
        res = subprocess.run([path, "--version"], capture_output=True, text=True, timeout=3)
        first_line = (res.stdout or res.stderr or "").strip().splitlines()
        return first_line[0] if first_line else "disponível"
    except Exception:
        return "disponível"


def detect_linux_terminal() -> Optional[str]:
    if not IS_LINUX:
        return None
    candidates = [
        "ptyxis",
        "gnome-terminal",
        "konsole",
        "xfce4-terminal",
        "mate-terminal",
        "tilix",
        "kitty",
        "alacritty",
        "wezterm",
        "foot",
        "x-terminal-emulator",
        "xterm",
    ]
    for term in candidates:
        if shutil.which(term):
            return term
    return None


def build_recommended_config() -> Dict[str, object]:
    cpp_comp, _ = resolve_compiler("cpp")
    c_comp, _ = resolve_compiler("c")
    flags_cpp = ["-std=c++20", "-O2", "-Wall"]
    flags_c = ["-std=c11", "-O2", "-Wall"]
    if IS_LINUX or IS_MACOS:
        flags_cpp.append("-pthread")
        flags_c.extend(["-lm", "-pthread"])
    return {
        "cpp_compiler": cpp_comp or "g++",
        "c_compiler": c_comp or "gcc",
        "flags_cpp": flags_cpp,
        "flags_c": flags_c,
        "start_command": "python server/cpp_bridge.py" if IS_WINDOWS else "python3 server/cpp_bridge.py",
        "script_command": "server\\start_cpp_bridge.bat" if IS_WINDOWS else "./server/start_cpp_bridge.sh",
        "terminal": detect_linux_terminal(),
    }


def build_health_payload() -> Dict[str, object]:
    payload = _build_base_health_payload()
    if spice_bridge is not None:
        try:
            tools = spice_bridge.detect_spice_tools()
            payload["tools"].update({k: tools[k] for k in ("ngspice", "xyce", "wine", "ltspice", "qspice", "qux")})
            payload["spice"] = spice_bridge.build_spice_health()
        except Exception:
            pass
    return payload


def _build_base_health_payload() -> Dict[str, object]:
    return {
        "ok": True,
        "interactive_stdin": True,
        "platform": sys.platform,
        "os_family": OS_FAMILY,
        "arch": platform.machine(),
        "exe_ext": EXE_EXT,
        "backend": "fastapi" if HAS_FASTAPI else "stdlib",
        "python": platform.python_version(),
        "tools": {
            "g++": get_tool_version("g++"),
            "gcc": get_tool_version("gcc"),
            "clang++": get_tool_version("clang++"),
            "clang": get_tool_version("clang"),
            "gdb": get_tool_version("gdb"),
        },
        "recommended": build_recommended_config(),
    }


def _write_sources(tmpdir: str, src_path: str, code: str, extra_files: Optional[Dict[str, str]]) -> None:
    with open(src_path, "w", encoding="utf-8") as f:
        f.write(code)
    if isinstance(extra_files, dict):
        for fname, fcontent in extra_files.items():
            if (
                isinstance(fname, str)
                and isinstance(fcontent, str)
                and re.match(r"^[A-Za-z_][A-Za-z0-9_]*\.(h|hpp)$", fname)
            ):
                with open(os.path.join(tmpdir, fname), "w", encoding="utf-8") as ef:
                    ef.write(fcontent)


def _launch_detached(exe_path: str, tmpdir: str) -> Tuple[subprocess.Popen, Optional[str]]:
    if IS_WINDOWS:
        creation_flags = getattr(subprocess, "CREATE_NEW_CONSOLE", 0)
        proc = subprocess.Popen([exe_path], cwd=tmpdir, creationflags=creation_flags)
        return proc, None

    if IS_LINUX:
        term = detect_linux_terminal()
        if term:
            shell_cmd = (
                'printf "\\033[1;36m=== PaperDash C/C++ ===\\033[0m\\n"; '
                '"$1"; status=$?; '
                'printf "\\n\\033[1;33m[Finalizado com código %s]\\033[0m\\nPressione Enter para fechar..." "$status"; '
                'read -r _; '
                'rm -rf "$2"'
            )
            if term == "ptyxis":
                cmd = [term, "--new-window", "--", "sh", "-c", shell_cmd, "_", exe_path, tmpdir]
            elif term in ("gnome-terminal", "tilix"):
                cmd = [term, "--", "sh", "-c", shell_cmd, "_", exe_path, tmpdir]
            elif term in ("kitty", "alacritty", "foot"):
                cmd = [term, "sh", "-c", shell_cmd, "_", exe_path, tmpdir]
            elif term == "wezterm":
                cmd = [term, "start", "--", "sh", "-c", shell_cmd, "_", exe_path, tmpdir]
            else:
                # konsole, xfce4-terminal, mate-terminal, xterm, x-terminal-emulator
                cmd = [term, "-e", "sh", "-c", shell_cmd, "_", exe_path, tmpdir]
            try:
                proc = subprocess.Popen(cmd, cwd=tmpdir, start_new_session=True)
                return proc, term
            except Exception:
                pass

    proc = subprocess.Popen([exe_path], cwd=tmpdir, start_new_session=(not IS_WINDOWS))
    return proc, None


def execute_run(req: Dict[str, object]) -> Dict[str, object]:
    lang = "c" if req.get("lang") == "c" else "cpp"
    preferred_compiler = req.get("compiler") if isinstance(req.get("compiler"), str) else None
    compiler, missing_name = resolve_compiler(lang, preferred_compiler)
    if not compiler:
        hint = "sudo apt install g++ gcc gdb" if IS_LINUX else "Instale MinGW-w64/GCC e adicione ao PATH"
        return {
            "ok": False,
            "stage": "setup",
            "stderr": f"Compilador '{missing_name}' não encontrado no PATH. ({hint})",
        }

    code = str(req.get("code") or "")
    raw_flags = req.get("flags")
    if not isinstance(raw_flags, list):
        raw_flags = ["-std=c11", "-O2"] if lang == "c" else ["-std=c++20", "-O2"]
    stdin_data = str(req.get("stdin") or "")
    try:
        timeout = float(req.get("timeout") or 8.0)
    except Exception:
        timeout = 8.0
    detached = bool(req.get("detached"))
    extra_files = req.get("extra_files") if isinstance(req.get("extra_files"), dict) else None

    tmpdir = tempfile.mkdtemp(prefix="paperdash_cpp_")
    src_name = "main.c" if lang == "c" else "main.cpp"
    src_path = os.path.join(tmpdir, src_name)
    exe_path = os.path.join(tmpdir, f"main{EXE_EXT}")

    try:
        _write_sources(tmpdir, src_path, code, extra_files)
        flags = prepare_compile_flags(raw_flags, lang, code, compiler)

        t0 = time.perf_counter()
        comp = subprocess.run(
            [compiler, src_path, "-o", exe_path, *flags],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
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

        if detached:
            proc, term_used = _launch_detached(exe_path, tmpdir)
            term_info = f" via {term_used}" if term_used else ""
            return {
                "ok": True,
                "detached": True,
                "pid": proc.pid,
                "compileMs": compile_ms,
                "stdout": f"Processo iniciado em janela separada{term_info} (PID {proc.pid}).",
                "stderr": "",
            }

        t1 = time.perf_counter()
        run_res = subprocess.run(
            [exe_path],
            cwd=tmpdir,
            input=stdin_data,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=max(0.5, min(timeout, 30.0)),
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
        if not detached:
            shutil.rmtree(tmpdir, ignore_errors=True)


def iter_run_stream(req: Dict[str, object]) -> Iterator[bytes]:
    lang = "c" if req.get("lang") == "c" else "cpp"
    preferred_compiler = req.get("compiler") if isinstance(req.get("compiler"), str) else None
    compiler, missing_name = resolve_compiler(lang, preferred_compiler)
    if not compiler:
        hint = "sudo apt install g++ gcc gdb" if IS_LINUX else "Instale MinGW-w64/GCC e adicione ao PATH"
        yield (json.dumps({
            "type": "done",
            "ok": False,
            "stage": "setup",
            "stderr": f"Compilador '{missing_name}' não encontrado no PATH. ({hint})",
        }) + "\n").encode("utf-8")
        return

    code = str(req.get("code") or "")
    raw_flags = req.get("flags")
    if not isinstance(raw_flags, list):
        raw_flags = ["-std=c11", "-O2"] if lang == "c" else ["-std=c++20", "-O2"]
    stdin_data = str(req.get("stdin") or "")
    try:
        req_timeout = float(req.get("timeout") or 8.0)
    except Exception:
        req_timeout = 8.0
    extra_files = req.get("extra_files") if isinstance(req.get("extra_files"), dict) else None
    interactive_stdin = bool(req.get("interactive_stdin"))
    session_id = req.get("session_id") if isinstance(req.get("session_id"), str) else None

    tmpdir = tempfile.mkdtemp(prefix="paperdash_cpp_")
    src_name = "main.c" if lang == "c" else "main.cpp"
    src_path = os.path.join(tmpdir, src_name)
    exe_path = os.path.join(tmpdir, f"main{EXE_EXT}")

    proc: Optional[subprocess.Popen] = None
    try:
        _write_sources(tmpdir, src_path, code, extra_files)
        flags = prepare_compile_flags(raw_flags, lang, code, compiler)

        t0 = time.perf_counter()
        comp = subprocess.run(
            [compiler, src_path, "-o", exe_path, *flags],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
        compile_ms = round((time.perf_counter() - t0) * 1000, 1)

        if comp.returncode != 0:
            yield (json.dumps({
                "type": "done",
                "ok": False,
                "stage": "compile",
                "stderr": comp.stderr,
                "exitCode": comp.returncode,
                "compileMs": compile_ms,
            }) + "\n").encode("utf-8")
            return

        yield (json.dumps({"type": "compiled", "compileMs": compile_ms}) + "\n").encode("utf-8")

        t1 = time.perf_counter()
        is_interactive = bool(interactive_stdin and session_id)
        timeout_cap = 3600.0 if (is_interactive or req_timeout > 60.0) else 60.0
        max_timeout = max(0.5, min(req_timeout, timeout_cap))

        proc = subprocess.Popen(
            [exe_path],
            cwd=tmpdir,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            bufsize=0,
        )
        if is_interactive and session_id:
            with _ACTIVE_STREAM_LOCK:
                _ACTIVE_STREAM_PROCS[session_id] = proc

        if stdin_data and proc.stdin:
            try:
                proc.stdin.write(stdin_data.encode("utf-8"))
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
                    yield (json.dumps({"type": kind, "chunk": payload}) + "\n").encode("utf-8")
            except queue.Empty:
                if proc.poll() is not None and eof_count >= 2:
                    break

        rc = proc.wait(timeout=2) if not timed_out else -1
        run_ms = round((time.perf_counter() - t1) * 1000, 1)
        if timed_out:
            yield (json.dumps({
                "type": "done",
                "ok": False,
                "stage": "timeout",
                "stderr": "Tempo limite de execução excedido.",
                "compileMs": compile_ms,
                "runMs": run_ms,
            }) + "\n").encode("utf-8")
        else:
            yield (json.dumps({
                "type": "done",
                "ok": rc == 0,
                "stage": "run",
                "exitCode": rc,
                "compileMs": compile_ms,
                "runMs": run_ms,
            }) + "\n").encode("utf-8")
    except subprocess.TimeoutExpired:
        yield (json.dumps({
            "type": "done",
            "ok": False,
            "stage": "timeout",
            "stderr": "Tempo limite de execução excedido.",
        }) + "\n").encode("utf-8")
    finally:
        if session_id:
            with _ACTIVE_STREAM_LOCK:
                if _ACTIVE_STREAM_PROCS.get(session_id) is proc:
                    _ACTIVE_STREAM_PROCS.pop(session_id, None)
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


def execute_run_stdin(req: Dict[str, object]) -> Dict[str, object]:
    session_id = str(req.get("session_id") or "")
    data = str(req.get("data") or "")
    eof = bool(req.get("eof"))
    with _ACTIVE_STREAM_LOCK:
        proc = _ACTIVE_STREAM_PROCS.get(session_id)
    if not proc or proc.poll() is not None or not proc.stdin:
        return {"ok": False, "error": "Processo não está ativo ou stdin foi fechado."}
    try:
        if data:
            proc.stdin.write(data.encode("utf-8"))
            proc.stdin.flush()
        if eof:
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


_GDB_MI_LINE_RE = re.compile(r"^(?:\(gdb\)|[~@&^*+=]|\d+[\^*+=])")
_GDB_NOISE_PREFIXES = (
    "Reading symbols from ",
    "This GDB supports ",
    "<https://",
    "Enable debuginfod",
    "Debuginfod has been disabled",
    "To make this setting permanent",
    "[Thread debugging ",
    "Using host libthread_db",
    "[Inferior ",
    "[New Thread ",
    "[Thread ",
    "Breakpoint ",
)


async def handle_debug_session(
    send_json: Callable[[Dict[str, object]], Awaitable[None]],
    recv_json: Callable[[], Awaitable[Optional[Dict[str, object]]]],
) -> None:
    proc: Optional[asyncio.subprocess.Process] = None
    reader_task: Optional[asyncio.Task] = None
    pty_reader_task: Optional[asyncio.Task] = None
    tmpdir: Optional[str] = None
    pty_master: Optional[int] = None
    pty_slave: Optional[int] = None
    breakpoints: Dict[int, str] = {}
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
        nonlocal proc, reader_task, pty_reader_task, tmpdir, pty_master, pty_slave
        if pty_reader_task:
            pty_reader_task.cancel()
            pty_reader_task = None
        if reader_task:
            reader_task.cancel()
            reader_task = None
        if pty_slave is not None:
            try:
                os.close(pty_slave)
            except OSError:
                pass
            pty_slave = None
        if pty_master is not None:
            try:
                os.close(pty_master)
            except OSError:
                pass
            pty_master = None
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

    async def read_pty_output(fd: int):
        dec = codecs.getincrementaldecoder("utf-8")(errors="replace")
        while True:
            try:
                data = await asyncio.to_thread(os.read, fd, 2048)
                if not data:
                    break
                text = dec.decode(data, final=False).replace("\r\n", "\n")
                if text:
                    await send_json({"type": "stdout", "data": text})
            except OSError:
                break
            except asyncio.CancelledError:
                break
            except Exception:
                break

    async def read_gdb_output():
        assert proc and proc.stdout
        while True:
            raw = await proc.stdout.readline()
            if not raw:
                break
            line = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            if not line or line == "(gdb)":
                continue

            # Saída alvo (@"...")
            if line.startswith('@"'):
                text = unescape_mi_string(line[2:-1] if line.endswith('"') else line[2:])
                if text:
                    await send_json({"type": "stdout", "data": text})
                continue

            # Saída de console GDB (~"...")
            if line.startswith('~"'):
                if pty_master is not None:
                    # Quando há PTY dedicado, a saída do programa já vem pelo PTY;
                    # ignoramos mensagens internas do GDB para não poluir o console.
                    continue
                text = unescape_mi_string(line[2:-1] if line.endswith('"') else line[2:])
                stripped = text.lstrip("\n")
                if any(stripped.startswith(p) for p in _GDB_NOISE_PREFIXES) or re.match(r"^\d+\t", stripped):
                    continue
                if text:
                    await send_json({"type": "stdout", "data": text})
                continue

            # Saída de log interno do GDB (&"...")
            if line.startswith('&"'):
                continue

            # Evento assíncrono de parada (*stopped,...)
            if line.startswith("*stopped"):
                reason_m = re.search(r'reason="([^"]*)"', line)
                reason = reason_m.group(1) if reason_m else "stopped"
                if reason in ("exited-normally", "exited", "exited-signalled"):
                    await send_json({"type": "exited", "reason": reason})
                else:
                    ln_m = re.search(r'\bline="(\d+)"', line)
                    paused_line = int(ln_m.group(1)) if ln_m else None
                    await send_json({"type": "paused", "line": paused_line, "reason": reason})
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
                    await send_json({"type": "error", "message": msg})
                elif tag == "vars":
                    await send_json({"type": "variables", "items": parse_variables(payload)})
                elif tag == "stack":
                    await send_json({"type": "stack", "frames": parse_stack(payload)})
                elif tag.startswith("bp:"):
                    bp_line = int(tag.split(":")[1])
                    num_m = re.search(r'bkpt=\{number="(\d+)"', payload)
                    if num_m:
                        breakpoints[bp_line] = num_m.group(1)
                        await send_json({"type": "breakpoint_set", "line": bp_line, "active": True})
                elif tag.startswith("eval:"):
                    expr = tag[5:]
                    val_m = re.search(r'value="((?:[^"\\]|\\.)*)"', payload)
                    val = unescape_mi_string(val_m.group(1)) if val_m else ""
                    await send_json({"type": "eval", "expr": expr, "value": val})
                continue

            # Fallback no Linux caso não haja PTY: linhas que não são registros MI são stdout do programa
            if not _GDB_MI_LINE_RE.match(line):
                await send_json({"type": "stdout", "data": line + "\n"})

    try:
        while True:
            msg = await recv_json()
            if msg is None:
                break
            action = msg.get("action")

            if action == "start":
                await cleanup()
                lang = "c" if msg.get("lang") == "c" else "cpp"
                compiler, missing_name = resolve_compiler(lang)
                if not compiler or not shutil.which("gdb"):
                    hint = "sudo apt install g++ gcc gdb" if IS_LINUX else "Instale gcc/g++ e gdb no PATH"
                    await send_json({
                        "type": "error",
                        "message": f"{missing_name} ou gdb não encontrado no PATH. ({hint})",
                    })
                    continue

                tmpdir = tempfile.mkdtemp(prefix="paperdash_dbg_")
                src_name = "main.c" if lang == "c" else "main.cpp"
                src_path = os.path.join(tmpdir, src_name)
                exe_path = os.path.join(tmpdir, f"main_dbg{EXE_EXT}")
                code = str(msg.get("code", ""))
                with open(src_path, "w", encoding="utf-8") as f:
                    f.write(code)

                dbg_flags = ["-g", "-O0"]
                if IS_LINUX or IS_MACOS:
                    if lang == "c":
                        dbg_flags.append("-lm")
                    if "<thread>" in code or "<pthread.h>" in code:
                        dbg_flags.append("-pthread")

                comp = subprocess.run(
                    [compiler, *dbg_flags, src_path, "-o", exe_path],
                    cwd=tmpdir,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=15,
                )
                if comp.returncode != 0:
                    await send_json({"type": "compile_error", "stderr": comp.stderr})
                    await cleanup()
                    continue

                tty_name = None
                if not IS_WINDOWS and HAS_PTY:
                    try:
                        pty_master, pty_slave = pty.openpty()
                        attrs = termios.tcgetattr(pty_slave)
                        attrs[3] &= ~termios.ECHO
                        termios.tcsetattr(pty_slave, termios.TCSANOW, attrs)
                        tty_name = os.ttyname(pty_slave)
                    except Exception:
                        if pty_slave is not None:
                            try:
                                os.close(pty_slave)
                            except OSError:
                                pass
                            pty_slave = None
                        if pty_master is not None:
                            try:
                                os.close(pty_master)
                            except OSError:
                                pass
                            pty_master = None
                        tty_name = None

                gdb_args = ["gdb"]
                if IS_LINUX:
                    gdb_args.extend(["-iex", "set debuginfod enabled off"])
                gdb_args.extend(["--interpreter=mi2", "--quiet", exe_path])

                proc = await asyncio.create_subprocess_exec(
                    *gdb_args,
                    cwd=tmpdir,
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.STDOUT,
                )
                reader_task = asyncio.create_task(read_gdb_output())
                if pty_master is not None and tty_name:
                    pty_reader_task = asyncio.create_task(read_pty_output(pty_master))
                    await send_mi(f"-inferior-tty-set {tty_name}")

                await send_json({"type": "started"})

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
                    await send_json({"type": "breakpoint_set", "line": bp_line, "active": False})
                elif bp_line > 0:
                    await send_mi(f"-break-insert {src_name}:{bp_line}", f"bp:{bp_line}")
            elif action == "eval":
                expr = str(msg.get("expr", "")).replace('"', '\\"')
                await send_mi(f'-data-evaluate-expression "{expr}"', f"eval:{msg.get('expr', '')}")
            elif action == "stdin":
                payload_bytes = (str(msg.get("data", "")) + "\n").encode("utf-8")
                if pty_master is not None:
                    try:
                        await asyncio.to_thread(os.write, pty_master, payload_bytes)
                    except OSError:
                        pass
                elif proc and proc.stdin:
                    proc.stdin.write(payload_bytes)
                    await proc.stdin.drain()
            elif action == "stop":
                await cleanup()
                await send_json({"type": "stopped"})
    finally:
        await cleanup()


# -------------------- FASTAPI BACKEND (OPCIONAL) --------------------

if HAS_FASTAPI:
    app = FastAPI(title="PaperDash C/C++ Bridge")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    class RunRequest(BaseModel):
        code: str
        lang: str = "cpp"
        compiler: Optional[str] = None
        flags: List[str] = ["-std=c++20", "-O2"]
        stdin: str = ""
        timeout: float = 8.0
        detached: bool = False
        extra_files: Optional[Dict[str, str]] = None
        interactive_stdin: bool = False
        session_id: Optional[str] = None

    class StdinRequest(BaseModel):
        session_id: str
        data: str = ""
        eof: bool = False

    @app.get("/health")
    def health():
        return build_health_payload()

    @app.post("/run")
    def compile_and_run(req: RunRequest):
        return execute_run(req.model_dump() if hasattr(req, "model_dump") else req.dict())

    @app.post("/run_stream")
    def compile_and_run_stream(req: RunRequest):
        req_dict = req.model_dump() if hasattr(req, "model_dump") else req.dict()
        return StreamingResponse(iter_run_stream(req_dict), media_type="application/x-ndjson")

    @app.post("/run_stdin")
    def post_run_stdin(req: StdinRequest):
        return execute_run_stdin(req.model_dump() if hasattr(req, "model_dump") else req.dict())

    if spice_bridge is not None:
        from fastapi import Query
        from fastapi.responses import Response

        class SpiceRunRequest(BaseModel):
            session_id: Optional[str] = None
            engine: str = "ngspice"
            netlist: str
            extra_files: Optional[Dict[str, str]] = None
            options: Optional[Dict[str, object]] = None

        class SpiceCancelRequest(BaseModel):
            session_id: str

        @app.post("/spice/run")
        def spice_run(req: SpiceRunRequest):
            return spice_bridge.run_spice_job(req.model_dump() if hasattr(req, "model_dump") else req.dict())

        @app.get("/spice/raw")
        def spice_raw(run_id: str, plot: str = "plot_0", vars: str = "", max_points: int = 4000,
                      x_min: Optional[str] = Query(None), x_max: Optional[str] = Query(None)):
            def _f(v):
                try:
                    return float(v) if v not in (None, "") else None
                except ValueError:
                    return None
            try:
                body = spice_bridge.get_spice_raw(run_id, plot, vars, max_points, _f(x_min), _f(x_max))
            except KeyError as exc:
                return Response(content=json.dumps({"ok": False, "error": str(exc)}), status_code=404, media_type="application/json")
            return Response(content=body, media_type="application/octet-stream")

        @app.post("/spice/cancel")
        def spice_cancel(req: SpiceCancelRequest):
            return spice_bridge.cancel_spice_job(req.session_id)

        @app.post("/spice/cblock")
        def spice_cblock(req: Dict[str, object]):
            return spice_bridge.run_cblock_cosim(req)

    if arduino_bridge is not None:
        from fastapi import Request
        from fastapi.responses import JSONResponse

        async def arduino(request: Request):
            headers = {k.lower(): v for k, v in request.headers.items()}
            code, res = await asyncio.to_thread(arduino_bridge.route, request.method, request.url.path, headers, await request.body())
            return JSONResponse(res, status_code=code)

        app.add_api_route("/arduino/{action}", arduino, methods=["GET", "POST"])

    @app.websocket("/debug")
    async def debug_ws(ws: WebSocket):
        await ws.accept()
        send_lock = asyncio.Lock()

        async def send_json(obj: Dict[str, object]) -> None:
            async with send_lock:
                await ws.send_json(obj)

        async def recv_json() -> Optional[Dict[str, object]]:
            try:
                return await ws.receive_json()
            except WebSocketDisconnect:
                return None

        await handle_debug_session(send_json, recv_json)


# -------------------- STDLIB HTTP + WEBSOCKET FALLBACK --------------------

_WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
_CORS_HEADERS = (
    "Access-Control-Allow-Origin: *\r\n"
    "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
    "Access-Control-Allow-Headers: *\r\n"
)


def _ws_encode_frame(opcode: int, payload: bytes) -> bytes:
    header = bytearray([0x80 | (opcode & 0x0F)])
    n = len(payload)
    if n < 126:
        header.append(n)
    elif n < 65536:
        header.append(126)
        header.extend(struct.pack("!H", n))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", n))
    return bytes(header) + payload


async def _ws_read_frame(reader: asyncio.StreamReader) -> Optional[Tuple[int, bytes, bool]]:
    try:
        hdr = await reader.readexactly(2)
    except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
        return None
    b1, b2 = hdr[0], hdr[1]
    fin = bool(b1 & 0x80)
    opcode = b1 & 0x0F
    masked = bool(b2 & 0x80)
    length = b2 & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    mask_key = await reader.readexactly(4) if masked else b""
    payload = bytearray(await reader.readexactly(length)) if length else bytearray()
    if masked and length:
        for i in range(length):
            payload[i] ^= mask_key[i % 4]
    return opcode, bytes(payload), fin


async def _send_http_json(writer: asyncio.StreamWriter, status: int, reason: str, obj: object) -> None:
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    head = (
        f"HTTP/1.1 {status} {reason}\r\n"
        f"{_CORS_HEADERS}"
        "Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(body)}\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii")
    writer.write(head + body)
    await writer.drain()


async def _handle_stdlib_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        raw_head = await reader.readuntil(b"\r\n\r\n")
    except Exception:
        writer.close()
        return

    try:
        lines = raw_head.decode("iso-8859-1").split("\r\n")
        req_parts = lines[0].split(" ")
        if len(req_parts) < 2:
            writer.close()
            return
        method = req_parts[0].upper()
        path = req_parts[1].split("?", 1)[0]
        query_string = req_parts[1].split("?", 1)[1] if "?" in req_parts[1] else ""

        headers: Dict[str, str] = {}
        for ln in lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if method == "OPTIONS":
            writer.write(
                (
                    "HTTP/1.1 204 No Content\r\n"
                    f"{_CORS_HEADERS}"
                    "Content-Length: 0\r\n"
                    "Connection: close\r\n\r\n"
                ).encode("ascii")
            )
            await writer.drain()
            return

        if path == "/debug" and headers.get("upgrade", "").lower() == "websocket":
            ws_key = headers.get("sec-websocket-key", "")
            accept = base64.b64encode(hashlib.sha1((ws_key + _WS_GUID).encode("ascii")).digest()).decode("ascii")
            writer.write(
                (
                    "HTTP/1.1 101 Switching Protocols\r\n"
                    "Upgrade: websocket\r\n"
                    "Connection: Upgrade\r\n"
                    f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
                ).encode("ascii")
            )
            await writer.drain()

            ws_lock = asyncio.Lock()

            async def send_json(obj: Dict[str, object]) -> None:
                payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
                async with ws_lock:
                    writer.write(_ws_encode_frame(0x1, payload))
                    await writer.drain()

            async def recv_json() -> Optional[Dict[str, object]]:
                buf = bytearray()
                while True:
                    frame = await _ws_read_frame(reader)
                    if frame is None:
                        return None
                    opcode, payload, fin = frame
                    if opcode == 0x8:  # Close
                        async with ws_lock:
                            try:
                                writer.write(_ws_encode_frame(0x8, b""))
                                await writer.drain()
                            except Exception:
                                pass
                        return None
                    if opcode == 0x9:  # Ping
                        async with ws_lock:
                            writer.write(_ws_encode_frame(0xA, payload))
                            await writer.drain()
                        continue
                    if opcode == 0xA:  # Pong
                        continue
                    if opcode in (0x1, 0x0):
                        buf.extend(payload)
                        if fin:
                            try:
                                return json.loads(buf.decode("utf-8"))
                            except Exception:
                                buf.clear()

            await handle_debug_session(send_json, recv_json)
            return

        content_len = int(headers.get("content-length") or "0")
        body_bytes = await reader.readexactly(content_len) if content_len > 0 else b""

        if method == "GET" and path == "/health":
            await _send_http_json(writer, 200, "OK", build_health_payload())
            return

        if path.startswith("/arduino/") and arduino_bridge is not None:
            code, res = await asyncio.to_thread(arduino_bridge.route, method, path, headers, body_bytes)
            await _send_http_json(writer, code, "OK" if code == 200 else "Error", res)
            return

        if method == "GET" and path == "/spice/raw" and spice_bridge is not None:
            from urllib.parse import parse_qs
            q = {k: v[0] for k, v in parse_qs(query_string, keep_blank_values=True).items()}

            def _f(v):
                try:
                    return float(v) if v not in (None, "") else None
                except ValueError:
                    return None
            try:
                blob = await asyncio.to_thread(
                    spice_bridge.get_spice_raw, q.get("run_id", ""), q.get("plot", "plot_0"), q.get("vars", ""),
                    int(q.get("max_points") or 4000), _f(q.get("x_min")), _f(q.get("x_max")))
            except KeyError as exc:
                await _send_http_json(writer, 404, "Not Found", {"ok": False, "error": str(exc)})
                return
            except ValueError:
                await _send_http_json(writer, 400, "Bad Request", {"ok": False, "error": "Parâmetros inválidos."})
                return
            writer.write((
                "HTTP/1.1 200 OK\r\n"
                f"{_CORS_HEADERS}"
                "Content-Type: application/octet-stream\r\n"
                f"Content-Length: {len(blob)}\r\n"
                "Connection: close\r\n\r\n"
            ).encode("ascii") + blob)
            await writer.drain()
            return

        try:
            body_json = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
        except Exception:
            await _send_http_json(writer, 400, "Bad Request", {"ok": False, "error": "JSON inválido."})
            return

        if method == "POST" and path == "/spice/run" and spice_bridge is not None:
            res = await asyncio.to_thread(spice_bridge.run_spice_job, body_json)
            await _send_http_json(writer, 200, "OK", res)
            return

        if method == "POST" and path == "/spice/cancel" and spice_bridge is not None:
            res = await asyncio.to_thread(spice_bridge.cancel_spice_job, str(body_json.get("session_id") or ""))
            await _send_http_json(writer, 200, "OK", res)
            return

        if method == "POST" and path == "/spice/cblock" and spice_bridge is not None:
            res = await asyncio.to_thread(spice_bridge.run_cblock_cosim, body_json)
            await _send_http_json(writer, 200, "OK", res)
            return

        if method == "POST" and path == "/run":
            res = await asyncio.to_thread(execute_run, body_json)
            await _send_http_json(writer, 200, "OK", res)
            return

        if method == "POST" and path == "/run_stdin":
            res = execute_run_stdin(body_json)
            await _send_http_json(writer, 200, "OK", res)
            return

        if method == "POST" and path == "/run_stream":
            writer.write(
                (
                    "HTTP/1.1 200 OK\r\n"
                    f"{_CORS_HEADERS}"
                    "Content-Type: application/x-ndjson\r\n"
                    "Transfer-Encoding: chunked\r\n"
                    "Cache-Control: no-cache\r\n"
                    "Connection: close\r\n\r\n"
                ).encode("ascii")
            )
            await writer.drain()

            loop = asyncio.get_running_loop()
            async_q: "asyncio.Queue[Optional[bytes]]" = asyncio.Queue()

            def produce():
                try:
                    for chunk in iter_run_stream(body_json):
                        loop.call_soon_threadsafe(async_q.put_nowait, chunk)
                finally:
                    loop.call_soon_threadsafe(async_q.put_nowait, None)

            threading.Thread(target=produce, daemon=True).start()

            while True:
                chunk = await async_q.get()
                if chunk is None:
                    break
                writer.write(f"{len(chunk):x}\r\n".encode("ascii") + chunk + b"\r\n")
                await writer.drain()

            writer.write(b"0\r\n\r\n")
            await writer.drain()
            return

        await _send_http_json(writer, 404, "Not Found", {"ok": False, "error": "Endpoint não encontrado."})
    except (ConnectionResetError, BrokenPipeError, asyncio.IncompleteReadError):
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def _serve_stdlib(host: str, port: int) -> None:
    server = await asyncio.start_server(_handle_stdlib_client, host, port)
    addrs = ", ".join(str(s.getsockname()) for s in server.sockets)
    print(f"PaperDash C/C++ Bridge (modo stdlib Python {platform.python_version()}) em http://{host}:{port} [{addrs}]")
    print(f"Sistema detectado: {OS_FAMILY} ({sys.platform}) | g++={'ok' if shutil.which('g++') else 'ausente'} | gcc={'ok' if shutil.which('gcc') else 'ausente'} | gdb={'ok' if shutil.which('gdb') else 'ausente'}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    host = os.environ.get("CPP_BRIDGE_HOST", "127.0.0.1")
    port = int(os.environ.get("CPP_BRIDGE_PORT", "8765"))
    if HAS_FASTAPI:
        uvicorn.run(app, host=host, port=port)
    else:
        try:
            asyncio.run(_serve_stdlib(host, port))
        except KeyboardInterrupt:
            pass
