"""Compilação para Arduino Uno, Nano e Mega no PaperDash (plugado em cpp_bridge.py). Somente stdlib.

Baixa o arduino-cli e o pacote do Uno das fontes oficiais, só depois que o usuário confirma, numa pasta própria:
~/.paperdash-arduino, ou PAPERDASH_ARDUINO_DIR. Nada vai para o PATH, e nenhum driver é instalado.

Rotas (todas por route()):
  GET  /arduino/status     { installed, supported, install: { state, phase, done, total, error }, download_mb, disk_mb, dir }
  POST /arduino/install    { confirm: true }   começa em segundo plano; acompanhar por /arduino/status
  POST /arduino/cancel     interrompe a instalação
  POST /arduino/uninstall  { confirm: true }
  POST /arduino/compile    { files: { "nome.ino": "..." }, board?: "uno" | "nano" | "mega" }  →  { ok, board, hex, elf (base64), errors, usage, output }
  GET  /arduino/libraries  { libraries: [{ name, version, author, sentence, builtin }] }
  POST /arduino/lib_search { query } ou { header: "Servo.h" }  →  { libraries: [{ name, version, author, sentence, depends, installed }] }
  POST /arduino/lib_install { name, version, confirm: true }   baixa a biblioteca e as de que ela depende
  POST /arduino/lib_remove { name, confirm: true }
"""
import base64
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import threading
import time
import urllib.request
import zipfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from urllib.parse import urlsplit

CLI_VERSION = "1.6.1"
CLI_URL = "https://github.com/arduino/arduino-cli/releases/download/v%s/" % CLI_VERSION
CORE = "arduino:avr"
CORE_VERSION = "1.8.8"
FQBN = {"uno": "arduino:avr:uno", "nano": "arduino:avr:nano:cpu=atmega328", "mega": "arduino:avr:mega:cpu=atmega2560"}  # o Nano é o do bootloader novo; o programa é o mesmo no antigo
# (sistema, processador) → arquivo e SHA-256 de 1.6.1-checksums.txt
CLI_FILES = {
    ("windows", "x64"): ("arduino-cli_1.6.1_Windows_64bit.zip", "af2575009a30a0e7963985322857c8ec2439f8ed026c06f293219ee314f99d87"),
    ("windows", "arm64"): ("arduino-cli_1.6.1_Windows_ARM64.zip", "f2d8984f87bc29b19fd6d0db12d43ddc67babb644a2571024a8a9c8adb894034"),
    ("linux", "x64"): ("arduino-cli_1.6.1_Linux_64bit.tar.gz", "dfc19ec8da960ac5ab8b527a8964ce1ba9252b29bf025971c496efc3294f24c4"),
    ("linux", "arm64"): ("arduino-cli_1.6.1_Linux_ARM64.tar.gz", "99d1399218d0ff6979356c922a90758829537ca69835dc0cd85244cf6bb985c6"),
    ("macos", "x64"): ("arduino-cli_1.6.1_macOS_64bit.tar.gz", "b8573ef13a7bac853028d70dcb286df98ca925f5f747c03f3f3adebf012c8271"),
    ("macos", "arm64"): ("arduino-cli_1.6.1_macOS_ARM64.tar.gz", "cd697d98d9ae4453e20d3858cb10526180a6cf1d56bf410894ffaee74a8e1c72"),
}
DOWNLOAD_MB, DISK_MB = 95, 380  # medidos no Windows, sem os arquivos baixados, que são apagados no fim
MAX_CLI_BYTES = 80 * 1024 * 1024

COMPILE_TIMEOUT_S = 120
MAX_SOURCE_BYTES = 1024 * 1024
MAX_FILES = 40
FILE_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_-]{0,60}\.(ino|h|hpp|c|cpp|S)")
RESERVED_RE = re.compile(r"^(con|prn|aux|nul|com\d|lpt\d)\.", re.I)
OWNED = ("cli", "data", "download", "user", "work", "arduino-cli.yaml")  # o que esta ponte cria na pasta

IS_WINDOWS = sys.platform.startswith("win")
EXE = "arduino-cli.exe" if IS_WINDOWS else "arduino-cli"
NO_WINDOW = {"creationflags": subprocess.CREATE_NO_WINDOW} if IS_WINDOWS else {}

_compile_lock = threading.Lock()
_install_lock = threading.Lock()
_install: Dict[str, object] = {"state": "idle", "phase": "", "done": 0, "total": 0, "error": ""}
_cancel = threading.Event()
_proc: Optional[subprocess.Popen] = None


class Cancelled(Exception):
    pass


def root() -> Path:
    return Path(os.environ.get("PAPERDASH_ARDUINO_DIR") or Path.home() / ".paperdash-arduino").resolve()


def cli_path() -> Path:
    return root() / "cli" / EXE


def _platform() -> Tuple[str, str]:
    system = "windows" if IS_WINDOWS else "macos" if sys.platform == "darwin" else "linux" if sys.platform.startswith("linux") else sys.platform
    machine = platform.machine().lower()
    return system, "x64" if machine in ("amd64", "x86_64") else "arm64" if machine in ("arm64", "aarch64") else machine


def installed() -> bool:
    platform_dir = root() / "data/packages/arduino/hardware/avr"
    return cli_path().is_file() and (root() / "arduino-cli.yaml").is_file() and any(platform_dir.glob("*/platform.txt"))


# ---------------------------------------------------------------- quem pode pedir

def allowed(headers: Dict[str, str]) -> bool:
    """Só páginas deste computador, ou de PAPERDASH_ORIGINS (separadas por vírgula). O resto da ponte aceita qualquer origem;
    aqui há download, instalação e um compilador que lê arquivos. O Host barra DNS rebinding."""
    local = ("localhost", "127.0.0.1", "::1")
    extra = [o.strip().rstrip("/").lower() for o in os.environ.get("PAPERDASH_ORIGINS", "").split(",") if o.strip()]
    try:
        if urlsplit("//" + headers.get("host", "")).hostname not in local:
            return False
        origin = headers.get("origin")
        if origin is None:  # fora do navegador; um navegador sempre manda Origin ao pedir para outra porta
            return headers.get("sec-fetch-site", "none") in ("none", "same-origin")
        return origin.lower() in extra or (urlsplit(origin).scheme in ("http", "https") and urlsplit(origin).hostname in local)
    except ValueError:
        return False


# ---------------------------------------------------------------- instalação

def _config() -> Path:
    path, base = root() / "arduino-cli.yaml", root().as_posix()
    quoted = {k: json.dumps("%s/%s" % (base, v), ensure_ascii=False) for k, v in (("data", "data"), ("downloads", "download/staging"), ("user", "user"))}
    path.write_text("directories:\n" + "".join("  %s: %s\n" % kv for kv in quoted.items()) + "updater:\n  enable_notification: false\n", encoding="utf-8")
    return path


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _download_cli() -> Path:
    name, digest = CLI_FILES[_platform()]
    target = root() / "download" / name
    if target.is_file() and _sha256(target) == digest:
        return target
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(CLI_URL + name, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as res, open(part, "wb") as out:
        _install.update(total=int(res.headers.get("Content-Length") or 0), done=0)
        while True:
            block = res.read(1 << 16)
            if not block:
                break
            if _cancel.is_set():
                raise Cancelled()
            out.write(block)
            _install["done"] = out.tell()
            if out.tell() > MAX_CLI_BYTES:
                raise RuntimeError("O arquivo do arduino-cli é maior do que deveria.")
    if _sha256(part) != digest:
        part.unlink()
        raise RuntimeError("O arduino-cli baixado não confere com a soma oficial. Tente de novo.")
    part.replace(target)
    return target


def _extract_cli(archive: Path) -> None:
    """Só o programa, pelo nome, sem confiar nos caminhos de dentro do arquivo."""
    cli_path().parent.mkdir(parents=True, exist_ok=True)
    temp = cli_path().with_suffix(".new")
    if archive.suffix == ".zip":
        with zipfile.ZipFile(archive) as z, z.open(EXE) as src, open(temp, "wb") as out:
            shutil.copyfileobj(src, out)
    else:
        with tarfile.open(archive) as t:
            src = t.extractfile(EXE)
            if src is None:
                raise RuntimeError("O arquivo do arduino-cli veio sem o programa.")
            with src, open(temp, "wb") as out:
                shutil.copyfileobj(src, out)
    temp.chmod(0o755)
    temp.replace(cli_path())


def _cli(*args: str) -> List[str]:
    return [str(cli_path()), "--config-file", str(root() / "arduino-cli.yaml"), *args]


def _run_step(args: List[str]) -> None:
    """Um passo do arduino-cli, que pode ser cancelado; o que já baixou aparece em _install."""
    global _proc
    staging = root() / "download" / "staging" / "packages"
    log = root() / "download" / "install.log"
    with open(log, "wb") as out:
        _proc = subprocess.Popen(_cli(*args), stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, **NO_WINDOW)
        try:
            while _proc.poll() is None:
                if _cancel.wait(0.4):
                    raise Cancelled()
                _install["done"] = sum(f.stat().st_size for f in staging.glob("*") if f.is_file()) if staging.is_dir() else 0
        finally:
            if _proc.poll() is None:
                _proc.kill()
                _proc.wait()
            code, _proc = _proc.returncode, None
    if code:
        lines = [ln for ln in log.read_text(encoding="utf-8", errors="replace").replace("\r", "\n").splitlines() if ln.strip()]
        raise RuntimeError("O arduino-cli falhou: " + " ".join(lines[-3:])[-500:])


def _install_all() -> None:
    try:
        (root() / "download").mkdir(parents=True, exist_ok=True)
        _config()
        _install.update(phase="Baixando o arduino-cli")
        _extract_cli(_download_cli())
        _install.update(phase="Baixando a lista de placas", done=0, total=0)
        _run_step(["core", "update-index"])
        _install.update(phase="Baixando e instalando o compilador do Uno", done=0, total=(DOWNLOAD_MB - 21) * 1000 * 1000)
        # Sem os passos de pós-instalação: são os drivers USB, que só servem para a placa de verdade
        _run_step(["core", "install", "%s@%s" % (CORE, CORE_VERSION), "--skip-post-install"])
        if not installed():
            raise RuntimeError("A instalação terminou, mas o pacote do Uno não apareceu.")
        shutil.rmtree(root() / "download", ignore_errors=True)
        _install.update(state="done", phase="")
    except Cancelled:
        _install.update(state="idle", phase="", done=0, total=0)
    except Exception as exc:
        _install.update(state="error", error=str(exc) or type(exc).__name__)


def install(req: Dict[str, object]) -> Dict[str, object]:
    if req.get("confirm") is not True:
        return {"ok": False, "error": "A instalação precisa da confirmação do usuário."}
    if _platform() not in CLI_FILES:
        return {"ok": False, "error": "Não há instalação automática para este sistema."}
    with _install_lock:
        if _install["state"] == "running":
            return {"ok": True}
        if installed():
            return {"ok": True, "installed": True}
        free = shutil.disk_usage(next(p for p in (root(), *root().parents) if p.exists())).free
        if free < 700 * 1000 * 1000:
            return {"ok": False, "error": "Falta espaço em disco: a instalação precisa de cerca de 700 MB livres enquanto acontece."}
        _cancel.clear()
        _install.update(state="running", phase="Começando", done=0, total=0, error="")
        threading.Thread(target=_install_all, daemon=True).start()
    return {"ok": True}


def cancel() -> Dict[str, object]:
    _cancel.set()
    return {"ok": True}


def uninstall(req: Dict[str, object]) -> Dict[str, object]:
    if req.get("confirm") is not True:
        return {"ok": False, "error": "A remoção precisa da confirmação do usuário."}
    with _install_lock:
        if _install["state"] == "running":
            return {"ok": False, "error": "Cancele a instalação antes de remover."}
        if not (root() / "arduino-cli.yaml").is_file():
            return {"ok": False, "error": "Nada para remover."}
        with _compile_lock:
            for name in OWNED:  # só o que é daqui: a pasta pode ter sido escolhida pelo usuário
                path = root() / name
                if path.is_symlink() or path.is_file():
                    path.unlink()
                elif path.is_dir():
                    shutil.rmtree(path, ignore_errors=True)
            if root().is_dir() and not any(root().iterdir()):
                root().rmdir()
        _install.update(state="idle", phase="", done=0, total=0, error="")
    left = [n for n in OWNED if (root() / n).exists()]
    return {"ok": not left, **({"error": "Ficaram arquivos em uso: " + ", ".join(left)} if left else {})}


def status() -> Dict[str, object]:
    return {"ok": True, "installed": installed(), "supported": _platform() in CLI_FILES, "install": dict(_install),
            "download_mb": DOWNLOAD_MB, "disk_mb": DISK_MB, "dir": str(root())}


# ---------------------------------------------------------------- compilação

def _check_files(files: object) -> Dict[str, str]:
    if not isinstance(files, dict) or not files:
        raise ValueError("Nenhum arquivo para compilar.")
    if len(files) > MAX_FILES:
        raise ValueError("Arquivos demais.")
    seen, size = set(), 0
    for name, text in files.items():
        if not isinstance(name, str) or not FILE_RE.fullmatch(name) or RESERVED_RE.match(name):
            raise ValueError("Nome de arquivo inválido: %r. Use letras, números, _ e -, com .ino, .h, .hpp, .c, .cpp ou .S." % (name,))
        if not isinstance(text, str):
            raise ValueError("Conteúdo inválido em %s." % name)
        if name.lower() in seen:
            raise ValueError("Dois arquivos com o mesmo nome: %s." % name)
        seen.add(name.lower())
        size += len(text.encode("utf-8", "replace"))
    if size > MAX_SOURCE_BYTES:
        raise ValueError("O código passa de 1 MB.")
    if not any(n.endswith(".ino") for n in files):
        raise ValueError("Falta o arquivo .ino.")
    return files  # type: ignore[return-value]


# ---------------------------------------------------------------- bibliotecas

LIB_TIMEOUT_S = 120
LIB_NAME_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_ .+'()&!,-]{0,99}")
LIB_VERSION_RE = re.compile(r"[0-9][0-9A-Za-z.+-]{0,40}")
HEADER_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_./+-]{0,99}\.h(pp)?")
MAX_RESULTS = 30


def _cli_json(*args: str) -> Dict[str, object]:
    proc = subprocess.Popen(_cli("--json", *args), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **NO_WINDOW)
    try:
        raw, err = proc.communicate(timeout=LIB_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        _kill_tree(proc)
        raise RuntimeError("O arduino-cli demorou demais para responder.")
    try:
        data = json.loads(raw.decode("utf-8", "replace") or "{}")
    except ValueError:
        data = {}
    if proc.returncode or not isinstance(data, dict):
        text = err.decode("utf-8", "replace").strip()
        try:  # com --json, o erro vem assim pela saída de erros
            text = str(json.loads(text).get("error") or "")
        except (ValueError, AttributeError):
            pass
        text = str(data.get("error") or "") if isinstance(data, dict) and data.get("error") else text
        raise RuntimeError(text[-500:] or "O arduino-cli falhou.")
    return data


def _installed_libraries() -> List[Dict[str, object]]:
    out = []
    for item in _cli_json("lib", "list", "--all").get("installed_libraries") or []:
        lib = item.get("library") or {}
        out.append({"name": lib.get("name", ""), "version": lib.get("version", ""), "author": lib.get("author", ""), "sentence": lib.get("sentence", ""),
                    "builtin": lib.get("location") != "user"})
    return sorted(out, key=lambda x: (x["builtin"], str(x["name"]).lower()))


def libraries() -> Dict[str, object]:
    if not installed():
        return {"ok": False, "missing": True, "error": "O compilador do Arduino não está instalado."}
    return {"ok": True, "libraries": _installed_libraries()}


def _fits_uno(release: Dict[str, object]) -> bool:
    arch = release.get("architectures") or ["*"]
    return "*" in arch or "avr" in arch


def lib_search(req: Dict[str, object]) -> Dict[str, object]:
    header, query = str(req.get("header") or "").strip(), str(req.get("query") or "").strip()
    if header and not HEADER_RE.fullmatch(header):
        return {"ok": False, "error": "Nome de arquivo inválido."}
    # Só palavras: a busca do arduino-cli tem uma sintaxe própria, com aspas, ":" e "="
    words = [header] if header else re.findall(r"[\w.+-]+", query)[:6]
    if not words or any(len(w) > 100 for w in words):
        return {"ok": False, "error": "Escreva o que procurar."}
    index = root() / "data" / "library_index.json"
    if not index.is_file() or time.time() - index.stat().st_mtime > 7 * 86400:
        try:
            _cli_json("lib", "update-index")
        except RuntimeError:
            if not index.is_file():
                raise RuntimeError("Não deu para baixar a lista de bibliotecas. Confira a internet.")
    # Metade das bibliotecas não diz que cabeçalhos traz (nem a Servo): vale também o nome
    terms = [["provides:" + header], ["name:" + _stem(header)]] if header else [words]
    found = list({str(x.get("name")): x for t in terms for x in _cli_json("lib", "search", "--", *t).get("libraries") or []}.values())
    have = {x["name"]: x["version"] for x in _installed_libraries()}
    out = []
    for lib in found:
        last, name = lib.get("latest") or {}, str(lib.get("name") or "")
        if not LIB_NAME_RE.fullmatch(name) or not _fits_uno(last):
            continue
        gives = [str(h).lower() for h in last.get("provides_includes") or []]
        out.append({"name": name, "version": last.get("version", ""), "author": last.get("author", ""), "sentence": last.get("sentence", ""),
                    "depends": [d.get("name") for d in last.get("dependencies") or [] if d.get("name")], "installed": have.get(name),
                    "_rank": _rank(name, header, words, gives, last)})
    out.sort(key=lambda x: (x["_rank"], x["name"].lower()))
    for x in out:
        del x["_rank"]
    return {"ok": True, "libraries": out[:MAX_RESULTS], "total": len(out)}


def _stem(header: str) -> str:
    return re.sub(r"\.h(pp)?$", "", header.rsplit("/", 1)[-1])


def _rank(name: str, header: str, words: List[str], gives: List[str], last: Dict[str, object]) -> Tuple[int, int, int, int]:
    """Na frente, a do mesmo nome, com ou sem espaços; depois as que dizem trazer o cabeçalho, e entre iguais as do Arduino."""
    plain = lambda t: re.sub(r"[ _-]", "", t.lower())
    wanted, low = plain(_stem(header) if header else "".join(words)), plain(name)
    place = 0 if low == wanted else 1 if low.startswith(wanted) else 2 if wanted in low else 3
    return (0 if place == 0 else 1, 0 if not header or header.lower() in gives else 1, place, 0 if "Arduino" in (last.get("types") or []) else 1)


def _lib_name(req: Dict[str, object]) -> str:
    name = req.get("name")
    if not isinstance(name, str) or not LIB_NAME_RE.fullmatch(name):
        raise ValueError("Nome de biblioteca inválido.")
    if req.get("confirm") is not True:
        raise ValueError("Falta a confirmação do usuário.")
    return name


def lib_install(req: Dict[str, object]) -> Dict[str, object]:
    try:
        name, version = _lib_name(req), req.get("version")
        if not isinstance(version, str) or not LIB_VERSION_RE.fullmatch(version):
            raise ValueError("Versão inválida.")
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    with _compile_lock:
        _cli_json("lib", "install", "--", "%s@%s" % (name, version))  # nome e versão: nunca um endereço nem um .zip
        return {"ok": True, "libraries": _installed_libraries()}


def lib_remove(req: Dict[str, object]) -> Dict[str, object]:
    try:
        name = _lib_name(req)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    with _compile_lock:
        if not any(x["name"] == name and not x["builtin"] for x in _installed_libraries()):
            return {"ok": False, "error": "Esta biblioteca não foi instalada por aqui."}
        _cli_json("lib", "uninstall", "--", name)
        return {"ok": True, "libraries": _installed_libraries()}


# ---------------------------------------------------------------- erros da compilação

_ERROR_RE = re.compile(r"^(?P<file>.*?):(?P<line>\d+):(?:(?P<col>\d+):)?\s*(?P<kind>fatal error|error|warning):\s*(?P<msg>.*)$")


def parse_errors(text: str, folder: str) -> List[Dict[str, object]]:
    """Erros e avisos do gcc nos arquivos do usuário e, sem arquivo, os do ligador."""
    out: List[Dict[str, object]] = []
    base = folder.replace("\\", "/").rstrip("/") + "/"
    fold = str.lower if IS_WINDOWS else str
    for line in text.replace("\r", "").split("\n"):
        m = _ERROR_RE.match(line)
        if m:
            path = m["file"].replace("\\", "/")
            mine = fold(path).startswith(fold(base))
            if m["kind"] == "warning" and not mine:
                continue
            item = {"file": path[len(base):] if mine else path.rsplit("/", 1)[-1], "line": int(m["line"]), "column": int(m["col"] or 0),
                    "severity": "warning" if m["kind"] == "warning" else "error", "message": m["msg"].strip()}
        else:
            link = re.search(r"undefined reference to [`'](.+?)'", line)
            if not link:
                continue
            item = {"file": "", "line": 0, "column": 0, "severity": "error", "message": "%s foi usado, mas não existe no programa" % link[1]}
        if item not in out:
            out.append(item)
    return out


def _clean(text: str, folder: Path) -> str:
    for path in (str(folder), folder.as_posix()):
        text = text.replace(path + os.sep, "").replace(path + "/", "")
    return text.replace("\r", "").strip()[-20000:]


def compile_sketch(req: Dict[str, object]) -> Dict[str, object]:
    try:
        files = _check_files(req.get("files"))
    except ValueError as exc:
        return {"ok": False, "error": str(exc), "errors": []}
    board = req.get("board", "uno")
    if not isinstance(board, str) or board not in FQBN:
        return {"ok": False, "error": "Placa desconhecida.", "errors": []}
    if not installed():
        return {"ok": False, "error": "O compilador do Arduino não está instalado.", "missing": True, "errors": []}
    # O arduino-cli exige que o .ino principal tenha o nome da pasta. Com vários, é o primeiro
    main = next(n for n in files if n.endswith(".ino"))
    work = root() / "work"
    # A pasta de compilação fica de uma vez para a outra: o que não mudou não é compilado de novo
    folder, build = work / main[:-4], work / (".build" if board == "uno" else ".build-" + board)
    with _compile_lock:
        started = time.time()
        for old in work.glob("*") if work.is_dir() else []:
            if not old.name.startswith(".build"):
                shutil.rmtree(old, ignore_errors=True) if old.is_dir() and not old.is_symlink() else old.unlink()
        folder.mkdir(parents=True, exist_ok=True)
        for name, text in files.items():
            (folder / name).write_text(text, encoding="utf-8", errors="replace", newline="\n")
        for old in build.glob("*.ino.*") if build.is_dir() else []:
            old.unlink()
        proc = subprocess.Popen(_cli("--json", "compile", "-b", FQBN[board], "--warnings", "default", "--build-path", str(build), str(folder)),
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **NO_WINDOW)
        try:
            raw, err = proc.communicate(timeout=COMPILE_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            _kill_tree(proc)
            return {"ok": False, "error": "A compilação passou de %d segundos e foi interrompida." % COMPILE_TIMEOUT_S, "errors": []}
        try:
            result = json.loads(raw.decode("utf-8", "replace"))
        except ValueError:
            return {"ok": False, "error": _clean((err or raw).decode("utf-8", "replace"), folder)[-1500:] or "O arduino-cli não respondeu.", "errors": []}
        text = str(result.get("compiler_err") or "")
        errors = parse_errors(text, str(folder))
        usage = {}
        for part in (result.get("builder_result") or {}).get("executable_sections_size") or []:
            key = {"text": "flash", "data": "sram"}.get(part.get("name"))
            if key:
                usage[key] = {"used": part.get("size", 0), "max": part.get("max_size", 0)}
        out = {"board": board, "ok": bool(result.get("success")) and proc.returncode == 0, "errors": errors, "usage": usage,
               "output": _clean(text, folder), "ms": round((time.time() - started) * 1000)}
        if not out["ok"]:
            first = next((e for e in errors if e["severity"] == "error"), None)
            out["error"] = first["message"] if first else _clean(str(result.get("error") or "") or text, folder)[-1500:] or "A compilação falhou."
            return out
        try:
            out["hex"] = (build / (main + ".hex")).read_text(encoding="ascii")
            out["elf"] = base64.b64encode((build / (main + ".elf")).read_bytes()).decode("ascii")
        except OSError:
            return {**out, "ok": False, "error": "O compilador terminou sem entregar o programa."}
        return out


def _kill_tree(proc: subprocess.Popen) -> None:
    if IS_WINDOWS:  # o arduino-cli abre o avr-gcc, que seguiria sozinho
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True, **NO_WINDOW)
    proc.kill()
    proc.communicate()


# ---------------------------------------------------------------- rotas

def route(method: str, path: str, headers: Dict[str, str], body: bytes) -> Tuple[int, Dict[str, object]]:
    """headers com os nomes em minúsculas. Devolve (código HTTP, resposta)."""
    if not allowed(headers):
        return 403, {"ok": False, "error": "Esta página não pode usar o compilador do Arduino."}
    if method == "GET" and path == "/arduino/status":
        return 200, status()
    if method == "GET" and path == "/arduino/libraries":
        return 200, _guarded(lambda req: libraries(), {})
    action = {"/arduino/install": install, "/arduino/uninstall": uninstall, "/arduino/compile": compile_sketch,
              "/arduino/lib_search": lib_search, "/arduino/lib_install": lib_install, "/arduino/lib_remove": lib_remove,
              "/arduino/cancel": lambda req: cancel()}.get(path) if method == "POST" else None
    if not action:
        return 404, {"ok": False, "error": "Endpoint não encontrado."}
    if len(body) > 8 * MAX_SOURCE_BYTES:
        return 413, {"ok": False, "error": "Pedido grande demais."}
    try:
        req = json.loads(body.decode("utf-8")) if body else {}
        if not isinstance(req, dict):
            raise ValueError
    except ValueError:
        return 400, {"ok": False, "error": "JSON inválido."}
    if path.startswith("/arduino/lib_"):
        return 200, _guarded(action, req)
    return 200, action(req)


def _guarded(action, req: Dict[str, object]) -> Dict[str, object]:
    """Para as bibliotecas: sem o compilador, ou com uma falha dele, a resposta diz o que houve."""
    if not installed():
        return {"ok": False, "missing": True, "error": "O compilador do Arduino não está instalado."}
    try:
        return action(req)
    except (RuntimeError, OSError) as exc:
        return {"ok": False, "error": str(exc)}
