"""Backend SPICE do PaperDash (plugado em cpp_bridge.py).

Somente stdlib. Executa ngspice nativo em tmpdir isolado, faz parse do .raw,
mantém cache LRU em memória e serve janelas decimadas (Min-Max envelope).
"""
import array
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

MAX_TIMEOUT_S = 120
DEFAULT_TIMEOUT_S = 30
MAX_INPUT_BYTES = 10 * 1024 * 1024
MAX_RAW_BYTES = 500 * 1024 * 1024
RAW_CACHE_MAX_RUNS = 8
RAW_CACHE_MAX_BYTES = 256 * 1024 * 1024
RAW_CACHE_TTL_S = 900

FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_ACTIVE_SPICE_PROCS: Dict[str, subprocess.Popen] = {}
_ACTIVE_SPICE_LOCK = threading.Lock()
_CANCELLED: set = set()

# run_id -> {"plots": {plot_id: {...}}, "ts": float, "bytes": int}
_RAW_CACHE: "OrderedDict[str, dict]" = OrderedDict()
_RAW_CACHE_LOCK = threading.Lock()


# ---------------------------------------------------------------- tools

def _tool_version(cmd: str) -> Optional[str]:
    path = shutil.which(cmd)
    if not path:
        return None
    try:
        res = subprocess.run([path, "--version"], capture_output=True, text=True, timeout=3, stdin=subprocess.DEVNULL)
        lines = (res.stdout or res.stderr or "").strip().splitlines()
        return lines[0] if lines else "disponível"
    except Exception:
        return "disponível"


# Passo 5.1: caminhos de LTspice/QSPICE vêm EXCLUSIVAMENTE do ambiente do host
# (nunca de requisições HTTP). Variáveis: SPICE_LTSPICE_CMD, SPICE_QSPICE_CMD,
# SPICE_QUX_CMD, SPICE_WINE_PREFIX.
IS_WINDOWS = sys.platform.startswith("win")
_HOST_VARS = {"ltspice": "SPICE_LTSPICE_CMD", "qspice": "SPICE_QSPICE_CMD", "qux": "SPICE_QUX_CMD"}


def get_host_spice_config() -> Dict[str, object]:
    """Lê e valida a configuração do host. Retorna {paths, wine, prefix, issues}.

    paths[engine] só existe se o executável é um arquivo válido e executável no
    contexto atual (Windows: nativo; Linux/macOS: .exe exige wine no PATH).
    """
    issues: List[str] = []
    paths: Dict[str, str] = {}
    wine = None if IS_WINDOWS else shutil.which("wine")
    prefix = (os.environ.get("SPICE_WINE_PREFIX") or "").strip()
    if prefix and not IS_WINDOWS and not os.path.isdir(os.path.expanduser(prefix)):
        issues.append("SPICE_WINE_PREFIX não aponta para um diretório existente.")
        prefix = ""
    for key, var in _HOST_VARS.items():
        raw = (os.environ.get(var) or "").strip().strip('"')
        if not raw:
            continue
        exe = os.path.expanduser(raw)
        if not os.path.isabs(exe):
            issues.append(f"{var} deve ser um caminho absoluto.")
            continue
        if not os.path.isfile(exe):
            issues.append(f"{var} aponta para um arquivo inexistente.")
            continue
        if not IS_WINDOWS:
            if exe.lower().endswith(".exe"):
                if not wine:
                    issues.append(f"{var} é um .exe e o wine não está no PATH (instale: sudo apt install wine).")
                    continue
            elif not os.access(exe, os.X_OK):
                issues.append(f"{var} não é executável.")
                continue
        paths[key] = exe
    if "qux" in paths and "qspice" not in paths:
        issues.append("SPICE_QUX_CMD definido sem SPICE_QSPICE_CMD válido.")
    return {"paths": paths, "wine": wine, "prefix": prefix, "issues": issues}


def build_external_command(engine: str, args: List[str]) -> List[str]:
    """Monta argv (shell=False) para ltspice/qspice/qux; levanta ValueError se não configurado."""
    cfg = get_host_spice_config()
    exe = cfg["paths"].get(engine)
    if not exe:
        raise ValueError(f"{engine} não está configurado no host.")
    if not IS_WINDOWS and exe.lower().endswith(".exe"):
        return [str(cfg["wine"]), exe, *args]
    return [exe, *args]


def build_external_env(base: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """Ambiente do subprocesso: Wine silencioso, sem popups/menus e com prefixo do usuário."""
    env = dict(base if base is not None else os.environ)
    if not IS_WINDOWS:
        cfg = get_host_spice_config()
        env["WINEDLLOVERRIDES"] = "winemenubuilder.exe=d"
        env["WINEDEBUG"] = "-all"
        if cfg["prefix"]:
            env["WINEPREFIX"] = os.path.expanduser(str(cfg["prefix"]))
    return env


def detect_spice_tools() -> Dict[str, object]:
    cfg = get_host_spice_config()
    return {
        "ngspice": _tool_version("ngspice"),
        "xyce": _tool_version("xyce") or _tool_version("Xyce"),
        "wine": _tool_version("wine"),
        "ltspice": "ltspice" in cfg["paths"],
        "qspice": "qspice" in cfg["paths"],
        "qux": "qux" in cfg["paths"],
    }


def build_spice_health() -> Dict[str, object]:
    tools = detect_spice_tools()
    engines = [e for e in ("ngspice", "ltspice", "qspice") if tools[e]]
    return {
        "available": bool(engines),
        "engines": engines,
        "max_timeout_s": MAX_TIMEOUT_S,
        "raw_cache_ttl_s": RAW_CACHE_TTL_S,
        # só mensagens (sem caminhos do host) para a UI orientar o usuário
        "config_issues": get_host_spice_config()["issues"],
    }


# ---------------------------------------------------------------- sanitização (Passo 4.2)

SAFE_CONTROL_CMDS = {
    "run", "tran", "ac", "dc", "op", "alter", "alterparam", "reset", "let", "print",
    "set", "meas", "fourier", "fft", "quit", "echo", "plot", "destroy", "unset",
    "noise", "tf", "sens", "pz", "save", "stop", "step", "remcirc", "option", "options",
}
_INCLUDE_RE = re.compile(r"^\s*\.(include|inc|lib|loadsw)\s+(.*)$", re.IGNORECASE)
_WRITE_RE = re.compile(r"^\s*(write|wrdata|wrs2p|hardcopy|csvdump)\b", re.IGNORECASE)


class SpiceSecurityError(ValueError):
    pass


def _clean_path_token(tok: str) -> str:
    tok = tok.strip()
    if len(tok) >= 2 and tok[0] in "\"'" and tok[-1] == tok[0]:
        tok = tok[1:-1]
    return tok


def sanitize_spice_netlist(netlist: str, extra_files: Optional[Dict[str, str]] = None) -> Tuple[str, Dict[str, str]]:
    """Valida netlist e arquivos extras. Levanta SpiceSecurityError se inseguro."""
    extra_files = extra_files or {}
    if not isinstance(netlist, str) or not netlist.strip():
        raise SpiceSecurityError("Netlist vazia.")
    total = len(netlist.encode("utf-8", "ignore"))
    for name, content in extra_files.items():
        if not isinstance(name, str) or not FILENAME_RE.match(name) or name.startswith(".") or ".." in name:
            raise SpiceSecurityError(f"Nome de arquivo inválido: {name!r}")
        if name in ("circuit.cir", "out.raw", "out.log"):
            raise SpiceSecurityError(f"Nome de arquivo reservado: {name}")
        if not isinstance(content, str):
            raise SpiceSecurityError(f"Conteúdo inválido em {name}.")
        total += len(content.encode("utf-8", "ignore"))
    if total > MAX_INPUT_BYTES:
        raise SpiceSecurityError("Netlist + arquivos excedem o limite de 10 MB.")

    def check_text(text: str, label: str) -> str:
        out_lines: List[str] = []
        in_control = False
        for lineno, line in enumerate(text.splitlines(), 1):
            stripped = line.strip()
            low = stripped.lower()
            if low.startswith(".control"):
                in_control = True
                out_lines.append(line)
                continue
            if low.startswith(".endc"):
                in_control = False
                out_lines.append(line)
                continue
            m = _INCLUDE_RE.match(line)
            if m and not in_control:
                arg = _clean_path_token(m.group(2).split(";")[0].split()[0]) if m.group(2).split() else ""
                if not arg or arg.startswith(("/", "\\", "~")) or re.match(r"^[A-Za-z]:", arg) or ".." in arg or "/" in arg or "\\" in arg:
                    raise SpiceSecurityError(f"{label}:{lineno}: caminho em .{m.group(1)} não permitido: {arg!r}")
                if arg not in extra_files:
                    raise SpiceSecurityError(f"{label}:{lineno}: arquivo {arg!r} não enviado em extra_files.")
            if in_control:
                if not stripped or stripped.startswith("*"):
                    out_lines.append(line)
                    continue
                if stripped.startswith("!"):
                    raise SpiceSecurityError(f"{label}:{lineno}: comando de shell bloqueado.")
                cmd = low.split()[0]
                if _WRITE_RE.match(stripped):
                    parts = stripped.split()
                    target = _clean_path_token(parts[1]) if len(parts) > 1 else ""
                    if cmd != "write" or target != "out.raw":
                        # write/wrdata para outros alvos: só nomes simples dentro do tmpdir
                        if (not target or not FILENAME_RE.match(target) or target.startswith(".")
                                or target in ("circuit.cir",) or target in extra_files):
                            raise SpiceSecurityError(f"{label}:{lineno}: escrita bloqueada: {target!r}")
                    pass
                elif cmd in ("shell", "system", "cd", "oscompiled", "source", "codemodel", "load", "unlink", "rusage", "edit", "sysinfo"):
                    raise SpiceSecurityError(f"{label}:{lineno}: comando .control bloqueado: {cmd}")
                elif cmd not in SAFE_CONTROL_CMDS:
                    raise SpiceSecurityError(f"{label}:{lineno}: comando .control fora da allowlist: {cmd}")
                if ".." in stripped or (re.search(r"(^|\s)(/|~|[A-Za-z]:\\)", stripped)
                                        and cmd not in ("let", "print", "echo", "set", "meas", "plot", "alter", "alterparam")):
                    raise SpiceSecurityError(f"{label}:{lineno}: caminho não permitido.")
            out_lines.append(line)
        if in_control:
            raise SpiceSecurityError(f"{label}: bloco .control sem .endc.")
        return "\n".join(out_lines) + "\n"

    clean_main = check_text(netlist, "circuit.cir")
    clean_files = {name: check_text(content, name) if name.lower().endswith((".lib", ".sub", ".cir", ".sp", ".inc", ".mod", ".model")) else content
                   for name, content in extra_files.items()}
    return clean_main, clean_files


# ---------------------------------------------------------------- parser .raw

def _kind_from_plotname(plotname: str) -> str:
    p = (plotname or "").lower()
    if "transient" in p:
        return "tran"
    if "ac analysis" in p or p.startswith("ac"):
        return "ac"
    if "dc transfer" in p or "dc " in p:
        return "dc"
    if "operating point" in p:
        return "op"
    if "noise" in p:
        return "noise"
    return "other"


def _unit_from_type(t: str) -> str:
    return {"voltage": "V", "current": "A", "time": "s", "frequency": "Hz", "power": "W"}.get((t or "").lower(), "")


def parse_ngspice_raw(data: bytes, max_total_points: int = 50_000_000) -> List[dict]:
    """Retorna lista de plots: {plot_name, title, kind, is_complex, num_points, x_name, x_unit, vars:[{name,unit}], cols:[array('d')], imag:[array('d')|None]}"""
    plots: List[dict] = []
    pos = 0
    n = len(data)
    while pos < n:
        # localiza fim do header
        bidx = data.find(b"Binary:\n", pos)
        vidx = data.find(b"Values:\n", pos)
        cands = [(i, k) for i, k in ((bidx, "b"), (vidx, "v")) if i >= 0]
        if not cands:
            break
        hend, mode = min(cands)
        header = data[pos:hend].decode("utf-8", "replace")
        data_start = hend + len(b"Binary:\n" if mode == "b" else b"Values:\n")
        title = plotname = ""
        flags = ""
        nvars = npts = 0
        var_lines: List[str] = []
        in_vars = False
        for ln in header.splitlines():
            if in_vars:
                if ln.startswith(("\t", " ")) and ln.strip():
                    var_lines.append(ln.strip())
                    continue
                in_vars = False
            if ln.startswith("Title:"):
                title = ln[6:].strip()
            elif ln.startswith("Plotname:"):
                plotname = ln[9:].strip()
            elif ln.startswith("Flags:"):
                flags = ln[6:].strip().lower()
            elif ln.startswith("No. Variables:"):
                nvars = int(ln.split(":", 1)[1])
            elif ln.startswith("No. Points:"):
                npts = int(ln.split(":", 1)[1])
            elif ln.startswith("Variables:"):
                rest = ln.split(":", 1)[1].strip()
                if rest:
                    var_lines.append(rest)
                in_vars = True
        if nvars <= 0 or npts < 0 or len(var_lines) < nvars:
            raise ValueError("Header .raw inválido.")
        is_complex = "complex" in flags
        per_val = 16 if is_complex else 8
        if npts * nvars > max_total_points:
            raise ValueError("Arquivo .raw excede o limite de pontos.")
        vars_meta = []
        for vl in var_lines[:nvars]:
            parts = vl.split()
            name = parts[1].lower() if len(parts) > 1 else f"var{len(vars_meta)}"
            vars_meta.append({"name": name, "unit": _unit_from_type(parts[2] if len(parts) > 2 else "")})
        cols = [array.array("d") for _ in range(nvars)]
        imag = [array.array("d") if is_complex else None for _ in range(nvars)]
        if mode == "b":
            need = npts * nvars * per_val
            if data_start + need > n:
                # arquivo truncado (processo morto): usa apenas pontos completos
                npts = (n - data_start) // (nvars * per_val)
                need = npts * nvars * per_val
            block = array.array("d")
            block.frombytes(data[data_start:data_start + need])
            if sys.byteorder == "big":
                block.byteswap()
            step = nvars * (2 if is_complex else 1)
            for v in range(nvars):
                if is_complex:
                    cols[v] = block[v * 2::step]
                    imag[v] = block[v * 2 + 1::step]
                else:
                    cols[v] = block[v::step]
            pos = data_start + need
        else:
            text_end = data.find(b"\nTitle:", data_start)
            if text_end < 0:
                text_end = n
            body = data[data_start:text_end].decode("utf-8", "replace").split("\n")
            vi = 0
            pt = 0
            for ln in body:
                ln = ln.strip()
                if not ln:
                    continue
                toks = ln.split()
                if vi == 0 and len(toks) >= 2:
                    toks = toks[1:]
                    val = toks[0]
                else:
                    val = toks[0]
                if is_complex:
                    re_s, im_s = val.split(",")
                    cols[vi].append(float(re_s))
                    imag[vi].append(float(im_s))
                else:
                    cols[vi].append(float(val))
                vi += 1
                if vi == nvars:
                    vi = 0
                    pt += 1
                    if pt >= npts:
                        break
            npts = len(cols[0])
            pos = text_end + 1 if text_end < n else n
        plots.append({
            "plot_name": plotname, "title": title, "kind": _kind_from_plotname(plotname),
            "is_complex": is_complex, "num_points": len(cols[0]) if cols else 0,
            "x_name": vars_meta[0]["name"], "x_unit": vars_meta[0]["unit"],
            "vars": vars_meta, "cols": cols, "imag": imag,
        })
        # pula possíveis \n entre plots
        while pos < n and data[pos:pos + 1] == b"\n":
            pos += 1
    return plots


def _ltspice_unit(vtype: str) -> str:
    t = (vtype or "").lower()
    if "time" in t:
        return "s"
    if "freq" in t:
        return "Hz"
    if "current" in t:
        return "A"
    if "voltage" in t:
        return "V"
    return ""


def parse_ltspice_raw(data: bytes, max_total_points: int = 50_000_000) -> List[dict]:
    """Parser do .raw binário do LTspice (Passo 5.2).

    - Header em UTF-16LE (detectado por data[1] == 0) ou ASCII/UTF-8; fim do header
      localizado pela sequência "Binary:\n" na codificação certa (sem readline ingênuo).
    - real: eixo X float64, demais traços float32 (float64 se Flags contém "double");
      complex: todos os traços 2 x float64.
    - Offset é somado ao eixo X; o tempo negativo (marcador do LTspice) vira abs().
    - Flags "stepped": divide em um plot por passo quando X deixa de crescer.
    """
    if len(data) < 16:
        raise ValueError("Arquivo .raw vazio ou truncado.")
    utf16 = data[1] == 0
    enc = "utf-16-le" if utf16 else "utf-8"
    marker = "Binary:\n".encode(enc)
    hend = data.find(marker)
    if hend < 0:
        if "Values:\n".encode(enc) in data:
            raise ValueError("Formato .raw ASCII (Values:) do LTspice não suportado; use binário.")
        raise ValueError("Header .raw do LTspice inválido (sem 'Binary:').")
    header = data[:hend].decode(enc, "replace")
    data_start = hend + len(marker)
    title = plotname = flags = ""
    nvars = npts = 0
    offset = 0.0
    var_lines: List[str] = []
    in_vars = False
    for ln in header.replace("\r", "").split("\n"):
        if in_vars:
            if ln.startswith(("\t", " ")) and ln.strip():
                var_lines.append(ln.strip())
                continue
            in_vars = False
        if ln.startswith("Title:"):
            title = ln[6:].strip()
        elif ln.startswith("Plotname:"):
            plotname = ln[9:].strip()
        elif ln.startswith("Flags:"):
            flags = ln[6:].strip().lower()
        elif ln.startswith("No. Variables:"):
            nvars = int(ln.split(":", 1)[1])
        elif ln.startswith("No. Points:"):
            npts = int(ln.split(":", 1)[1])
        elif ln.startswith("Offset:"):
            try:
                offset = float(ln.split(":", 1)[1])
            except ValueError:
                offset = 0.0
        elif ln.startswith("Variables:"):
            rest = ln.split(":", 1)[1].strip()
            if rest:
                var_lines.append(rest)
            in_vars = True
    if nvars <= 0 or npts < 0 or len(var_lines) < nvars:
        raise ValueError("Header .raw do LTspice inválido.")
    if npts * nvars > max_total_points:
        raise ValueError("Arquivo .raw excede o limite de pontos.")
    is_complex = "complex" in flags
    is_double = "double" in flags
    if "fastaccess" in flags:
        raise ValueError("Flag 'fastaccess' do LTspice não suportada.")
    vars_meta = []
    for vl in var_lines[:nvars]:
        parts = vl.split()
        name = parts[1].lower() if len(parts) > 1 else f"var{len(vars_meta)}"
        vars_meta.append({"name": name, "unit": _ltspice_unit(parts[2] if len(parts) > 2 else "")})

    # tamanho do ponto e layout
    if is_complex:
        point_sz = nvars * 16
    elif is_double:
        point_sz = nvars * 8
    else:
        point_sz = 8 + (nvars - 1) * 4
    avail = (len(data) - data_start) // point_sz
    npts = min(npts, avail) if npts else avail

    cols = [array.array("d") for _ in range(nvars)]
    imag = [array.array("d") if is_complex else None for _ in range(nvars)]
    body = memoryview(data)[data_start:data_start + npts * point_sz]
    if is_complex or is_double:
        block = array.array("d")
        block.frombytes(body.tobytes())
        if sys.byteorder == "big":
            block.byteswap()
        step = nvars * (2 if is_complex else 1)
        for v in range(nvars):
            if is_complex:
                cols[v] = block[v * 2::step]
                imag[v] = block[v * 2 + 1::step]
            else:
                cols[v] = block[v::step]
    else:
        fmt = "<d" + "f" * (nvars - 1)
        for rec in struct.iter_unpack(fmt, body.tobytes()):
            for v in range(nvars):
                cols[v].append(rec[v])
    if not is_complex and offset:
        cols[0] = array.array("d", (x + offset for x in cols[0]))
    if not is_complex:
        cols[0] = array.array("d", (abs(x) for x in cols[0]))

    kind = _kind_from_plotname(plotname)
    if kind == "other" and "transient" not in plotname.lower():
        low = plotname.lower()
        if "operating" in low or "op" == low.strip():
            kind = "op"
    def make(c, im, label=""):
        d = {
            "plot_name": plotname, "title": title, "kind": kind, "is_complex": is_complex,
            "num_points": len(c[0]) if c else 0,
            "x_name": vars_meta[0]["name"], "x_unit": vars_meta[0]["unit"],
            "vars": vars_meta, "cols": c, "imag": im,
        }
        if label:
            d["step_label"] = label
        return d

    # separa passos (.step): X volta a ser <= ao anterior
    if "stepped" in flags and len(cols[0]):
        xs = cols[0] if not is_complex else array.array("d", (abs(complex(a, b)) for a, b in zip(cols[0], imag[0])))
        bounds = [0]
        for i in range(1, len(xs)):
            if xs[i] <= xs[i - 1]:
                bounds.append(i)
        bounds.append(len(xs))
        plots = []
        for k in range(len(bounds) - 1):
            a, b = bounds[k], bounds[k + 1]
            plots.append(make([c[a:b] for c in cols], [(im[a:b] if im is not None else None) for im in imag], f"step={k + 1}"))
        return plots
    return [make(cols, imag)]


# ---------------------------------------------------------------- cache LRU

def _plots_bytes(plots: Dict[str, dict]) -> int:
    total = 0
    for p in plots.values():
        for c in p["cols"]:
            total += len(c) * 8
        for c in p["imag"]:
            if c is not None:
                total += len(c) * 8
    return total


def _cache_evict_locked() -> None:
    now = time.time()
    for rid in [r for r, e in _RAW_CACHE.items() if now - e["ts"] > RAW_CACHE_TTL_S]:
        _RAW_CACHE.pop(rid, None)
    while _RAW_CACHE and (len(_RAW_CACHE) > RAW_CACHE_MAX_RUNS
                          or sum(e["bytes"] for e in _RAW_CACHE.values()) > RAW_CACHE_MAX_BYTES):
        _RAW_CACHE.popitem(last=False)


def cache_put(run_id: str, plots: Dict[str, dict]) -> None:
    with _RAW_CACHE_LOCK:
        _RAW_CACHE[run_id] = {"plots": plots, "ts": time.time(), "bytes": _plots_bytes(plots)}
        _RAW_CACHE.move_to_end(run_id)
        _cache_evict_locked()


def cache_get(run_id: str) -> Optional[dict]:
    with _RAW_CACHE_LOCK:
        _cache_evict_locked()
        e = _RAW_CACHE.get(run_id)
        if e:
            e["ts"] = time.time()
            _RAW_CACHE.move_to_end(run_id)
        return e


# ---------------------------------------------------------------- execução

def _clean_tmpdir(path: str) -> None:
    shutil.rmtree(path, ignore_errors=True)


# ---------------------------------------------------------------- QSPICE (Passo 5.3)
QSPICE_EXPR_RE = re.compile(r"^[A-Za-z0-9_().,:+\-*/# ]{1,500}$")
QSPICE_DEFAULT_POINTS = 20000


def _unit_from_name(name: str) -> str:
    n = name.lower()
    if n in ("time", "t"):
        return "s"
    if n.startswith("freq"):
        return "Hz"
    if n.startswith(("v(", "vd(", "vdc")):
        return "V"
    if n.startswith(("i(", "ix(", "id(")):
        return "A"
    return ""


# Só tensões e correntes do circuito: as de dentro dos subcircuitos têm um caractere especial no nome (V(o1•x2))
_QRAW_VAR_RE = re.compile(r"^(V|I[A-Z]?)\([A-Za-z0-9_.+\-#]+\)$", re.IGNORECASE)
_MAX_QUX_EXPR_CHARS = 20000  # a linha de comando do Windows aceita 32 mil


def read_qraw_header(path: str) -> Dict[str, object]:
    """Cabeçalho (texto) do .qraw: {plot, vars}. Vazio se o QSPICE não chegou a gravar os dados."""
    head = b""
    with open(path, "rb") as f:
        while b"Binary:" not in head and len(head) < 4 * 1024 * 1024:
            block = f.read(65536)
            if not block:
                break
            head += block
    end = head.find(b"Binary:")
    if end < 0:
        return {"plot": "", "vars": []}
    lines = head[:end].decode("cp1252", "replace").splitlines()
    plot = next((ln.split(":", 1)[1].strip() for ln in lines if ln.startswith("Plotname:")), "")
    start = next((i for i, ln in enumerate(lines) if ln.strip() == "Variables:"), len(lines))
    names = [ln.split("\t")[2] for ln in lines[start + 1:] if ln.count("\t") >= 3]
    return {"plot": plot, "vars": names}


def qux_expressions(names: List[str]) -> Tuple[str, int]:
    """O QUX não tem um "todas as curvas": lista as do circuito pelo nome. Devolve (lista, quantas ficaram de fora)."""
    wanted = [n for n in names if _QRAW_VAR_RE.match(n)]
    out: List[str] = []
    size = 0
    for n in wanted:
        if size + len(n) + 1 > _MAX_QUX_EXPR_CHARS:
            break
        out.append(n)
        size += len(n) + 1
    return ",".join(out), len(wanted) - len(out)


def parse_qux_csv(text: str, plot_name: str = "") -> List[dict]:
    """CSV exportado pelo QUX (1ª coluna = eixo X) → um plot no formato do _RAW_CACHE.
    Na análise AC as colunas vêm separadas por tabulação, e cada curva traz "real,imaginária" sob um nome só."""
    import csv
    import io
    rows = [r for r in csv.reader(io.StringIO(text.lstrip("\ufeff").replace("\t", ","))) if r and any(c.strip() for c in r)]
    if len(rows) < 2:
        raise ValueError("CSV do QUX vazio.")
    names = [c.strip().strip('"').lower() for c in rows[0]]
    if len(names) < 2:
        raise ValueError("CSV do QUX com menos de 2 colunas.")
    is_complex = len(rows[1]) == 2 * len(names) - 1
    is_op = plot_name.lower().startswith("operating")
    width = 2 * len(names) - 1 if is_complex else len(names)
    cols = [array.array("d") for _ in names]
    imag = [array.array("d") if is_complex else None for _ in names]
    for r in rows[1:]:
        if len(r) < width:
            continue
        try:
            vals = [float(x) for x in r[:width]]
        except ValueError:
            continue
        if is_complex:
            cols[0].append(vals[0])
            imag[0].append(0.0)
            for i in range(1, len(names)):
                cols[i].append(vals[2 * i - 1])
                imag[i].append(vals[2 * i])
        else:
            for c, v in zip(cols, vals):
                c.append(v)
        if is_op:
            break  # o ponto de operação é um só; o QUX repete a linha
    if is_op and names[0] in names[1:]:
        names, cols, imag = names[1:], cols[1:], imag[1:]  # sem eixo X, ele repete a primeira curva
    if not len(cols[0]):
        raise ValueError("CSV do QUX sem linhas numéricas.")
    x = names[0]
    kind = "op" if is_op else "tran" if x in ("time", "t") else "ac" if x.startswith("freq") else "dc"
    vars_meta = [{"name": n, "unit": _unit_from_name(n)} for n in names]
    return [{
        "plot_name": {"tran": "Transient Analysis", "ac": "AC Analysis", "op": "Operating Point"}.get(kind, "DC transfer characteristic"),
        "title": "", "kind": kind, "is_complex": is_complex, "num_points": len(cols[0]),
        "x_name": names[0], "x_unit": vars_meta[0]["unit"], "vars": vars_meta,
        "cols": cols, "imag": imag,
    }]


def _run_qspice_job(req: Dict[str, object]) -> Dict[str, object]:
    """QSPICE64 gera circuit.qraw; o QUX -Export converte as curvas pedidas em CSV (sem parser .qraw próprio)."""
    t0 = time.time()
    session_id = str(req.get("session_id") or uuid.uuid4().hex)
    options = req.get("options") if isinstance(req.get("options"), dict) else {}

    def fail(code: str, message: str, hint: str = "", log: str = "") -> Dict[str, object]:
        return {"ok": False, "run_id": None, "engine_used": "qspice", "elapsed_ms": round((time.time() - t0) * 1000, 1),
                "log": log, "warnings": [], "plots": [],
                "errors": [{"code": code, "message": message, "hint": hint, "raw": log[-2000:] if log else ""}]}

    cfg = get_host_spice_config()
    if "qspice" not in cfg["paths"]:
        return fail("qspice_missing", "QSPICE não está configurado no host.",
                    "Defina SPICE_QSPICE_CMD (e wine no Linux) antes de iniciar o bridge, ou use ngspice.")
    if "qux" not in cfg["paths"]:
        return fail("qux_missing", "QUX.exe não está configurado/compatível; necessário para ler os resultados do QSPICE.",
                    "Defina SPICE_QUX_CMD, ou use ngspice ou LTspice.")
    try:
        netlist, files = sanitize_spice_netlist(str(req.get("netlist") or ""), req.get("extra_files") or {})
    except SpiceSecurityError as exc:
        return fail("security", str(exc), "Remova comandos/caminhos não permitidos.")

    exprs = options.get("qspice_exprs", "all")
    if isinstance(exprs, (list, tuple)):
        exprs = ",".join(str(e) for e in exprs)
    exprs = str(exprs or "all").strip()
    if exprs.lower() != "all" and not QSPICE_EXPR_RE.match(exprs):
        return fail("security", "Expressões de exportação inválidas.", "Use nomes como V(out),I(R1).")
    try:
        npts = int(options.get("max_points") or QSPICE_DEFAULT_POINTS)
    except (TypeError, ValueError):
        npts = QSPICE_DEFAULT_POINTS
    npts = max(16, min(npts, 1_000_000))
    try:
        timeout_s = float(options.get("timeout_s") or DEFAULT_TIMEOUT_S)
    except (TypeError, ValueError):
        timeout_s = DEFAULT_TIMEOUT_S
    timeout_s = max(1.0, min(timeout_s, MAX_TIMEOUT_S))
    deadline = t0 + timeout_s

    tmpdir = tempfile.mkdtemp(prefix="paperdash_spice_")
    log_text = ""

    def run_step(cmd: List[str], stdout_path: Optional[str] = None, merge_err: bool = False) -> str:
        """Executa com timeout/cancelamento. Retorna '' ou motivo da interrupção."""
        out = open(stdout_path, "wb") if stdout_path else subprocess.DEVNULL
        try:
            proc = subprocess.Popen(
                cmd, cwd=tmpdir, env=build_external_env(), shell=False,
                stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT if merge_err else subprocess.DEVNULL,
                start_new_session=not IS_WINDOWS,
            )
        finally:
            if stdout_path:
                out.close()
        with _ACTIVE_SPICE_LOCK:
            _ACTIVE_SPICE_PROCS[session_id] = proc
        reason = ""
        while True:
            try:
                proc.wait(timeout=0.1)
                return reason
            except subprocess.TimeoutExpired:
                pass
            if time.time() > deadline:
                reason = "timeout"
            else:
                with _ACTIVE_SPICE_LOCK:
                    if session_id in _CANCELLED:
                        reason = "cancelled"
            if reason:
                _kill_proc(proc)
                return reason

    try:
        with open(os.path.join(tmpdir, "circuit.cir"), "w", encoding="utf-8") as f:
            f.write(netlist)
        for name, content in files.items():
            with open(os.path.join(tmpdir, name), "w", encoding="utf-8") as f:
                f.write(content)
        with _ACTIVE_SPICE_LOCK:
            _CANCELLED.discard(session_id)

        def read_log() -> str:
            try:
                with open(os.path.join(tmpdir, "circuit.log"), "r", encoding="utf-8", errors="replace") as f:
                    return f.read()
            except OSError:
                return ""

        def interrupted(reason: str) -> Dict[str, object]:
            if reason == "timeout":
                return fail("timeout", f"Simulação excedeu {timeout_s:.0f}s.", "Aumente o timeout (máx. 120s) ou simplifique.", read_log())
            return fail("cancelled", "Simulação cancelada.", "", read_log())

        # O QSPICE conta os erros na saída do programa, não num .log
        console = os.path.join(tmpdir, "qspice.out")
        reason = run_step(build_external_command("qspice", ["circuit.cir"]), console, merge_err=True)
        with open(console, "r", encoding="cp1252", errors="replace") as f:
            log_text = "\n".join(x for x in (f.read().replace(tmpdir + os.sep, "").strip(), read_log()) if x)
        if reason:
            return interrupted(reason)
        qraw = os.path.join(tmpdir, "circuit.qraw")
        header = read_qraw_header(qraw) if os.path.exists(qraw) else {"plot": "", "vars": []}
        if not header["vars"]:
            cause = next((ln.strip() for ln in log_text.splitlines() if "error" in ln.lower()), "")
            return fail("qspice_error", f"QSPICE: {cause}" if cause else "O QSPICE não gerou resultados.", "Veja o log do circuito.", log_text)
        left_out = 0
        if exprs.lower() == "all":
            exprs, left_out = qux_expressions(header["vars"])
            if not exprs:
                return fail("qspice_error", "O QSPICE não devolveu nenhuma tensão ou corrente do circuito.", "Veja o log do circuito.", log_text)
        if os.path.getsize(qraw) > MAX_RAW_BYTES:
            return fail("raw_too_big", "Arquivo .qraw excedeu 500 MB.", "Reduza o tempo/pontos da análise.", log_text)

        stdout_path = os.path.join(tmpdir, "qux.out")
        reason = run_step(build_external_command("qux", ["-Export", "circuit.qraw", exprs, str(npts), "CSV"]), stdout_path)
        if reason:
            return interrupted(reason)
        # o QUX grava o CSV no cwd (nome varia por versão); fallback: stdout
        csvs = sorted(n for n in os.listdir(tmpdir) if n.lower().endswith(".csv"))
        text = ""
        if csvs:
            with open(os.path.join(tmpdir, csvs[0]), "r", encoding="utf-8", errors="replace") as f:
                text = f.read()
        else:
            with open(stdout_path, "r", encoding="utf-8", errors="replace") as f:
                text = f.read()
        try:
            plots = parse_qux_csv(text, str(header["plot"]))
        except ValueError as exc:
            return fail("qux_export_failed", f"Falha ao exportar com o QUX: {exc}",
                        "Esta versão do QUX/Wine pode não ser compatível; use ngspice ou LTspice.", log_text)

        run_id = "sp_" + uuid.uuid4().hex[:8]
        cache = {f"plot_{i}": p for i, p in enumerate(plots)}
        cache_put(run_id, cache)
        meta = [{
            "id": pid, "plot_name": p["plot_name"], "kind": p["kind"], "is_complex": p["is_complex"],
            "num_points": p["num_points"], "x_name": p["x_name"], "x_unit": p["x_unit"], "variables": p["vars"],
        } for pid, p in cache.items()]
        return {
            "ok": True, "run_id": run_id, "engine_used": "qspice",
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
            "log": log_text, "warnings": [f"{left_out} curva(s) ficaram de fora: circuito grande demais para exportar tudo."] if left_out else [], "errors": [], "plots": meta,
        }
    except Exception as exc:  # noqa: BLE001
        return fail("internal", f"Erro interno: {exc}", "", log_text)
    finally:
        with _ACTIVE_SPICE_LOCK:
            _ACTIVE_SPICE_PROCS.pop(session_id, None)
            _CANCELLED.discard(session_id)
        _clean_tmpdir(tmpdir)


def _run_spice_single(req: Dict[str, object]) -> Dict[str, object]:
    t0 = time.time()
    session_id = str(req.get("session_id") or uuid.uuid4().hex)
    engine = str(req.get("engine") or "ngspice").lower()
    options = req.get("options") or {}
    if not isinstance(options, dict):
        options = {}

    def fail(code: str, message: str, hint: str = "", log: str = "") -> Dict[str, object]:
        return {"ok": False, "run_id": None, "engine_used": engine, "elapsed_ms": round((time.time() - t0) * 1000, 1),
                "log": log, "warnings": [], "plots": [],
                "errors": [{"code": code, "message": message, "hint": hint, "raw": log[-2000:] if log else ""}]}

    if engine == "qspice":
        return _run_qspice_job(req)
    if engine not in ("ngspice", "ltspice"):
        return fail("engine_unsupported", f"Engine '{engine}' ainda não suportada neste bridge.", "Use engine=ngspice, ltspice ou qspice.")
    exe = None
    cmd: List[str] = []
    if engine == "ngspice":
        exe = shutil.which("ngspice")
        if not exe:
            return fail("ngspice_missing", "ngspice não encontrado no PATH.", "Instale: sudo apt install ngspice")
        cmd = [exe, "-b", "-r", "out.raw", "-o", "out.log", "circuit.cir"]
        raw_name, log_name = "out.raw", "out.log"
    else:
        try:
            cmd = build_external_command("ltspice", ["-Run", "-b", "circuit.cir"])
        except ValueError:
            return fail("ltspice_missing", "LTspice não está configurado no host.",
                        "Defina SPICE_LTSPICE_CMD (e wine no Linux) antes de iniciar o bridge.")
        raw_name, log_name = "circuit.raw", "circuit.log"

    try:
        netlist, files = sanitize_spice_netlist(str(req.get("netlist") or ""), req.get("extra_files") or {})
    except SpiceSecurityError as exc:
        return fail("security", str(exc), "Remova comandos/caminhos não permitidos.")
    if engine == "ltspice":
        # sem compressão com perdas das formas de onda (alta precisão)
        head, sep, tail = netlist.partition("\n")
        netlist = head + "\n.options plotwinsize=0" + (sep + tail if sep else "")

    try:
        timeout_s = float(options.get("timeout_s") or DEFAULT_TIMEOUT_S)
    except (TypeError, ValueError):
        timeout_s = DEFAULT_TIMEOUT_S
    timeout_s = max(1.0, min(timeout_s, MAX_TIMEOUT_S))

    env = os.environ.copy()
    ngb = str(options.get("ngbehavior") or "")
    if ngb in ("all", "ltpsa", "ps", "hs", "spice3"):
        env["NGBEHAVIOR"] = ngb  # ignorado por versões antigas; também injetado abaixo via .spiceinit
    tmpdir = tempfile.mkdtemp(prefix="paperdash_spice_")
    log_text = ""
    try:
        with open(os.path.join(tmpdir, "circuit.cir"), "w", encoding="utf-8") as f:
            f.write(netlist)
        for name, content in files.items():
            with open(os.path.join(tmpdir, name), "w", encoding="utf-8") as f:
                f.write(content)
        if engine == "ngspice":
            if ngb in ("all", "ltpsa", "ps", "hs", "spice3"):
                with open(os.path.join(tmpdir, ".spiceinit"), "w", encoding="utf-8") as f:
                    f.write(f"set ngbehavior={ngb}\n")
            env["HOME"] = tmpdir  # isola ~/.spiceinit do usuário
            env["SPICE_NO_DATASEG_CHECK"] = "1"
        else:
            env = build_external_env(env)  # Wine silencioso; HOME real preservado (prefixo do wine)

        with _ACTIVE_SPICE_LOCK:
            _CANCELLED.discard(session_id)
        proc = subprocess.Popen(
            cmd,
            cwd=tmpdir, env=env, shell=False,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            start_new_session=not sys.platform.startswith("win"),
        )
        with _ACTIVE_SPICE_LOCK:
            _ACTIVE_SPICE_PROCS[session_id] = proc

        raw_path = os.path.join(tmpdir, raw_name)
        killed_reason = ""
        deadline = t0 + timeout_s
        while True:
            try:
                proc.wait(timeout=0.1)
                break
            except subprocess.TimeoutExpired:
                pass
            if time.time() > deadline:
                killed_reason = "timeout"
            elif os.path.exists(raw_path) and os.path.getsize(raw_path) > MAX_RAW_BYTES:
                killed_reason = "raw_too_big"
            else:
                with _ACTIVE_SPICE_LOCK:
                    if session_id in _CANCELLED:
                        killed_reason = "cancelled"
            if killed_reason:
                _kill_proc(proc)
                break

        try:
            with open(os.path.join(tmpdir, log_name), "r", encoding="utf-8", errors="replace") as f:
                log_text = f.read()
        except OSError:
            log_text = ""

        if killed_reason == "timeout":
            return fail("timeout", f"Simulação excedeu {timeout_s:.0f}s.", "Aumente o timeout (máx. 120s) ou simplifique.", log_text)
        if killed_reason == "cancelled":
            return fail("cancelled", "Simulação cancelada.", "", log_text)
        if killed_reason == "raw_too_big":
            return fail("raw_too_big", "Arquivo .raw excedeu 500 MB.", "Reduza o tempo/pontos da análise.", log_text)

        plots: List[dict] = []
        if engine == "ltspice" and not os.path.exists(raw_path):
            alts = sorted(n for n in os.listdir(tmpdir) if n.lower().endswith(".raw"))  # ex.: circuit.op.raw
            if alts:
                raw_path = os.path.join(tmpdir, alts[0])
        if os.path.exists(raw_path) and os.path.getsize(raw_path) > 0:
            try:
                with open(raw_path, "rb") as f:
                    plots = (parse_ltspice_raw if engine == "ltspice" else parse_ngspice_raw)(f.read())
            except Exception as exc:
                return fail("raw_parse", f"Falha ao ler .raw: {exc}", "", log_text)

        if proc.returncode not in (0, None) and not plots:
            return fail(f"{engine}_error", f"{engine} terminou com código {proc.returncode}.", "Veja o log.", log_text)
        if not plots:
            return fail("no_output", "Simulação não gerou dados.", "Inclua uma análise (.tran/.ac/.dc/.op).", log_text)

        run_id = "sp_" + uuid.uuid4().hex[:8]
        cache: Dict[str, dict] = {}
        meta = []
        for i, p in enumerate(plots):
            pid = f"plot_{i}"
            cache[pid] = p
            entry_meta = {
                "id": pid, "plot_name": p["plot_name"], "kind": p["kind"], "is_complex": p["is_complex"],
                "num_points": p["num_points"], "x_name": p["x_name"], "x_unit": p["x_unit"],
                "variables": p["vars"],
            }
            if p.get("step_label"):
                entry_meta["step_label"] = p["step_label"]
            meta.append(entry_meta)
        cache_put(run_id, cache)
        warnings = [ln.strip() for ln in log_text.splitlines() if ln.strip().lower().startswith("warning")][:50]
        return {
            "ok": True, "run_id": run_id, "engine_used": engine,
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
            "log": log_text, "warnings": warnings, "errors": [], "plots": meta,
        }
    except Exception as exc:  # noqa: BLE001
        return fail("internal", f"Erro interno: {exc}", "", log_text)
    finally:
        with _ACTIVE_SPICE_LOCK:
            _ACTIVE_SPICE_PROCS.pop(session_id, None)
            _CANCELLED.discard(session_id)
        _clean_tmpdir(tmpdir)


# ---------------------------------------------------------------- .step / varredura paramétrica
MAX_STEP_VALUES = 200
_PARAM_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_PARAM_VALUE_RE = re.compile(r"^[^\s;\r\n]+$")


def apply_param_value(netlist: str, param: str, value: str) -> str:
    """Troca (ou insere) `.param <param>=<value>` — equivalente a applyParamValue do adapter JS."""
    pat = re.compile(r"(^\s*\.param\b[^\n]*?\b" + re.escape(param) + r"\s*=\s*)([^\s;]+)", re.IGNORECASE | re.MULTILINE)
    if pat.search(netlist):
        return pat.sub(lambda m: m.group(1) + value, netlist, count=1)
    head, sep, tail = netlist.partition("\n")
    return f"{head}\n.param {param}={value}{sep}{tail}" if sep else f"{head}\n.param {param}={value}"


def run_spice_job(req: Dict[str, object]) -> Dict[str, object]:
    """Executa uma simulação; com options.step_sweep={param, values} roda um ngspice por valor
    e devolve todos os plots num único run_id, cada um com step_label (ex.: 'R=2.2k')."""
    options = req.get("options") if isinstance(req.get("options"), dict) else {}
    sweep = options.get("step_sweep")
    if not sweep:
        return _run_spice_single(req)

    t0 = time.time()
    engine = str(req.get("engine") or "ngspice").lower()

    def fail(code: str, message: str, hint: str = "", log: str = "") -> Dict[str, object]:
        return {"ok": False, "run_id": None, "engine_used": engine, "elapsed_ms": round((time.time() - t0) * 1000, 1),
                "log": log, "warnings": [], "plots": [],
                "errors": [{"code": code, "message": message, "hint": hint, "raw": log[-2000:] if log else ""}]}

    param = str(sweep.get("param", "")) if isinstance(sweep, dict) else ""
    values = sweep.get("values") if isinstance(sweep, dict) else None
    if not _PARAM_NAME_RE.match(param):
        return fail("security", f"Nome de parâmetro inválido: {param!r}.")
    if not isinstance(values, list) or not values:
        return fail("bad_step", "step_sweep.values deve ser uma lista não vazia.")
    if len(values) > MAX_STEP_VALUES:
        return fail("bad_step", f"Máximo de {MAX_STEP_VALUES} passos por varredura.")
    vals = [str(v) for v in values]
    for v in vals:
        if not _PARAM_VALUE_RE.match(v):
            return fail("security", f"Valor de passo inválido: {v!r}.")

    try:
        total_s = float(options.get("timeout_s") or DEFAULT_TIMEOUT_S)
    except (TypeError, ValueError):
        total_s = DEFAULT_TIMEOUT_S
    total_s = max(1.0, min(total_s, MAX_TIMEOUT_S))
    deadline = t0 + total_s
    base_netlist = str(req.get("netlist") or "")

    merged: Dict[str, dict] = {}
    meta: List[dict] = []
    logs: List[str] = []
    warnings: List[str] = []
    for i, v in enumerate(vals):
        remaining = deadline - time.time()
        if remaining <= 0.5:
            return fail("timeout", f"Varredura excedeu {total_s:.0f}s no passo {i + 1}/{len(vals)}.",
                        "Reduza o número de passos ou aumente o timeout (máx. 120s).", "\n".join(logs))
        sub_opts = dict(options)
        sub_opts.pop("step_sweep", None)
        sub_opts["timeout_s"] = remaining
        sub = dict(req)
        sub["options"] = sub_opts
        sub["netlist"] = apply_param_value(base_netlist, param, v)
        res = _run_spice_single(sub)
        label = f"{param}={v}"
        logs.append(f"* ---- passo {i + 1}/{len(vals)}: {label} ----\n{res.get('log', '')}")
        if not res.get("ok"):
            for e in res.get("errors", []):
                e["message"] = f"[{label}] {e.get('message', '')}"
            if merged and not any(e.get("code") in ("cancelled", "security", "timeout") for e in res.get("errors", [])):
                warnings.append(f"Varredura interrompida no passo {i + 1} ({label}); mantidos os passos já concluídos.")
                warnings.extend(e["message"] for e in res["errors"])
                break
            res["log"] = "\n".join(logs)
            res["elapsed_ms"] = round((time.time() - t0) * 1000, 1)
            return res
        warnings.extend(f"[{label}] {w}" for w in res.get("warnings", []))
        entry = cache_get(res["run_id"])
        if entry is None:
            return fail("internal", "Cache do passo expirou durante a varredura.")
        for pm in res.get("plots", []):
            new_id = f"plot_{len(merged)}"
            merged[new_id] = entry["plots"][pm["id"]]
            meta.append(dict(pm, id=new_id, step_label=label))
        with _RAW_CACHE_LOCK:
            _RAW_CACHE.pop(res["run_id"], None)

    run_id = "sp_" + uuid.uuid4().hex[:8]
    cache_put(run_id, merged)
    return {
        "ok": True, "run_id": run_id, "engine_used": engine,
        "elapsed_ms": round((time.time() - t0) * 1000, 1),
        "log": "\n".join(logs), "warnings": warnings[:50], "errors": [], "plots": meta,
    }


def _kill_proc(proc: subprocess.Popen) -> None:
    try:
        if not sys.platform.startswith("win"):
            import signal
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        else:
            proc.kill()
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
    try:
        proc.wait(timeout=2)
    except Exception:
        pass


def cancel_spice_job(session_id: str) -> Dict[str, object]:
    with _ACTIVE_SPICE_LOCK:
        proc = _ACTIVE_SPICE_PROCS.get(session_id)
        if proc is None:
            return {"ok": True, "cancelled": False}
        _CANCELLED.add(session_id)
    _kill_proc(proc)
    return {"ok": True, "cancelled": True}


# ---------------------------------------------------------------- /spice/raw (decimação Min-Max)

def get_spice_raw(run_id: str, plot_id: str, vars_csv: str, max_points: int = 4000,
                  x_min: Optional[float] = None, x_max: Optional[float] = None) -> bytes:
    """Resposta binária: uint32 LE (tamanho do header) + header JSON + Float64 LE contíguos."""
    entry = cache_get(run_id)
    if entry is None:
        raise KeyError("run_id expirado ou inexistente.")
    plot = entry["plots"].get(plot_id)
    if plot is None:
        raise KeyError("plot inexistente.")
    names = [v["name"] for v in plot["vars"]]
    wanted = [w.strip().lower() for w in (vars_csv or "").split(",") if w.strip()]
    if not wanted:
        wanted = names
    if names and names[0] not in wanted:
        wanted.insert(0, names[0])  # eixo X sempre primeiro
    x_arr = plot["cols"][0]
    n = len(x_arr)
    max_points = max(16, min(int(max_points or 4000), 200000))

    import bisect
    lo, hi = 0, n
    if x_min is not None or x_max is not None:
        # eixo X monotônico (tran/ac/dc crescente); fallback linear se não for
        try:
            if x_min is not None:
                lo = max(0, bisect.bisect_left(x_arr, x_min) - 1)
            if x_max is not None:
                hi = min(n, bisect.bisect_right(x_arr, x_max) + 1)
        except Exception:
            pass
    if hi < lo:
        hi = lo

    count = hi - lo
    if count <= max_points:
        idx = None  # tudo
    else:
        # decimação envelope: usa a primeira variável pedida (não-X) como guia por bucket,
        # e aplica os MESMOS índices a todas as variáveis, preservando alinhamento.
        guide_name = next((w for w in wanted if w in names and names.index(w) != 0), wanted[0])
        guide = plot["cols"][names.index(guide_name)] if guide_name in names else x_arr
        buckets = max(1, max_points // 4)
        sel = []
        for b in range(buckets):
            s = lo + (count * b) // buckets
            e = lo + (count * (b + 1)) // buckets
            if e <= s:
                continue
            seg = guide[s:e]
            mn_i = s + min(range(len(seg)), key=seg.__getitem__)
            mx_i = s + max(range(len(seg)), key=seg.__getitem__)
            sel.extend(sorted({s, mn_i, mx_i, e - 1}))
        idx = sorted(set(sel))

    out_vars = []
    blobs: List[bytes] = []
    for w in wanted:
        if w not in names:
            continue
        vi = names.index(w)
        for part, arrs in (("re", plot["cols"]), ("im", plot["imag"])):
            col = arrs[vi]
            if col is None:
                continue
            if idx is None:
                sub = col[lo:hi]
            else:
                sub = array.array("d", (col[i] for i in idx))
            if sys.byteorder == "big":
                sub = array.array("d", sub)
                sub.byteswap()
            blobs.append(sub.tobytes())
            out_vars.append({"name": w, "part": part})
    num = (len(idx) if idx is not None else (hi - lo))
    header = json.dumps({
        "run_id": run_id, "plot_id": plot_id, "num_points": num, "total_points": n,
        "decimated": idx is not None, "is_complex": plot["is_complex"], "arrays": out_vars,
    }).encode("utf-8")
    # padding de zeros: início dos Float64 alinhado a múltiplo de 8 (Float64Array no JS)
    pad = (-(4 + len(header))) % 8
    return struct.pack("<I", len(header)) + header + (b"\x00" * pad) + b"".join(blobs)


# =========================================================================
# Passo 6.5 — C-Block Co-Simulação em Passo Fixo (estilo QSPICE)
# =========================================================================
_CBLOCK_HARNESS_TMPL = r"""
#include <stdio.h>
#include <stdlib.h>
#include <math.h>

extern "C" {
{user_code}
}

int main() {
    const double dt = {dt:.12e};
    const int steps = {steps:d};
    const double in_init[4] = { {in0:.12e}, {in1:.12e}, {in2:.12e}, {in3:.12e} };
    double in_buf[4] = { in_init[0], in_init[1], in_init[2], in_init[3] };
    double out_buf[4] = { 0.0, 0.0, 0.0, 0.0 };
    printf("[\n");
    for (int k = 0; k < steps; k++) {
        double t = k * dt;
        step(t, dt, in_buf, out_buf);
        if (k > 0) printf(",\n");
        printf("{\"t\":%.12e,\"out\":[%.12e,%.12e,%.12e,%.12e]}",
               t, out_buf[0], out_buf[1], out_buf[2], out_buf[3]);
    }
    printf("\n]\n");
    return 0;
}
"""


def run_cblock_cosim(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Compila um controlador C/C++ com assinatura:
       void step(double t, double dt, const double* in, double* out)
       e executa co-simulação em passo fixo Ts em tmpdir isolado.
    """
    code = str(payload.get("code") or "").strip()
    if not code:
        return {"ok": False, "error": "Código C/C++ vazio."}
    if len(code) > 200_000:
        return {"ok": False, "error": "Código C/C++ excede o limite de 200 KB."}

    compiler = shutil.which("g++") or shutil.which("gcc")
    if not compiler:
        return {"ok": False, "error": "Compilador g++/gcc não encontrado no host."}

    try:
        dt = float(payload.get("dt", 1e-4))
        tstop = float(payload.get("tstop", 1e-2))
    except (TypeError, ValueError):
        return {"ok": False, "error": "Parâmetros dt/tstop inválidos."}

    dt = max(1e-9, min(dt, 1.0))
    tstop = max(dt, min(tstop, 10.0))
    steps = max(1, min(int(tstop / dt) + 1, 20000))
    timeout_s = max(1.0, min(float(payload.get("timeout_s", 10.0)), 30.0))

    raw_in = payload.get("inputs") or []
    ins = [0.0, 0.0, 0.0, 0.0]
    if isinstance(raw_in, list):
        for i in range(min(4, len(raw_in))):
            try:
                ins[i] = float(raw_in[i])
            except (TypeError, ValueError):
                ins[i] = 0.0

    src_text = _CBLOCK_HARNESS_TMPL.format(
        user_code=code, dt=dt, steps=steps,
        in0=ins[0], in1=ins[1], in2=ins[2], in3=ins[3],
    )

    t0 = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="pd_cblock_") as tmpdir:
        src_path = os.path.join(tmpdir, "cblock.cpp")
        bin_path = os.path.join(tmpdir, "cblock_bin")
        with open(src_path, "w", encoding="utf-8") as f:
            f.write(src_text)

        try:
            comp = subprocess.run(
                [compiler, "-O2", "-std=c++17", src_path, "-lm", "-o", bin_path],
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=timeout_s,
                shell=False,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Tempo limite excedido ao compilar C-Block."}

        if comp.returncode != 0:
            return {
                "ok": False,
                "error": "Erro de compilação do C-Block.",
                "stderr": (comp.stderr or "")[-4000:],
            }

        try:
            run = subprocess.run(
                [bin_path],
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=timeout_s,
                shell=False,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Tempo limite excedido ao executar C-Block."}

        if run.returncode != 0:
            return {
                "ok": False,
                "error": "Erro de execução do C-Block.",
                "stderr": (run.stderr or "")[-4000:],
            }

        try:
            samples = json.loads(run.stdout)
        except json.JSONDecodeError as exc:
            return {"ok": False, "error": f"Saída inválida do C-Block: {exc}"}

    return {
        "ok": True,
        "compiler": os.path.basename(compiler),
        "dt": dt,
        "steps": steps,
        "elapsed_ms": round((time.monotonic() - t0) * 1000.0, 2),
        "samples": samples,
    }
