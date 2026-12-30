"""Compilação para Arduino Uno, Nano e Mega, e para ESP32, no PaperDash (plugado em cpp_bridge.py). Somente stdlib.

Baixa o arduino-cli e o pacote do Uno das fontes oficiais, só depois que o usuário confirma, numa pasta própria:
~/.paperdash-arduino, ou PAPERDASH_ARDUINO_DIR. Nada vai para o PATH, e nenhum driver é instalado.
O ESP32 é um pacote à parte, da Espressif, e compila em dois estilos: "arduino" (setup e loop, pelo arduino-cli) e "idf" (app_main,
com o compilador e as bibliotecas prontas do ESP-IDF que vêm no mesmo pacote, sem o arduino-cli e sem o código do Arduino).

Rotas (todas por route()):
  GET  /arduino/status     { installed, supported, install: { state, phase, done, total, error }, download_mb, disk_mb, dir, esp32: { installed, download_mb, disk_mb } }
  POST /arduino/install    { confirm: true, pack?: "esp32" | "esp32s3" }   começa em segundo plano; acompanhar por /arduino/status
  POST /arduino/cancel     interrompe a instalação
  POST /arduino/uninstall  { confirm: true, pack?: "esp32" }   sem pack, remove tudo
  POST /arduino/compile    { files: { "nome.ino": "..." }, board?: "uno" | "nano" | "mega" | "esp32" | "esp32s3", style?: "arduino" | "idf" }  →  { ok, board, hex ou bin (base64), elf (base64), errors, usage, output }
  GET  /arduino/libraries  { libraries: [{ name, version, author, sentence, builtin }] }
  POST /arduino/lib_search { query } ou { header: "Servo.h" }, board?  →  { libraries: [{ name, version, author, sentence, depends, installed }] }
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
from concurrent.futures import ThreadPoolExecutor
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
# O pacote da Espressif. O completo passa de 2,4 GB porque traz o compilador e as bibliotecas de todos os chips; daqui só vem o que o ESP32 usa
ESP_INDEX_URL = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
ESP_VERSION = "4.0.0"
ESP_TOOLS = ("esp-x32", "esptool_py", "esp32-libs")
ESP_FQBN = {"esp32": "esp32:esp32:esp32doit-devkit-v1", "esp32s3": "esp32:esp32:esp32s3"}
ESP_DOWNLOAD_MB, ESP_DISK_MB = 585, 1700
# As outras placas da família só precisam, além do pacote, das bibliotecas do chip delas: (download, disco) em MB
ESP_EXTRA = {"esp32s3": ("esp32s3-libs", 83, 290)}
ESP_FLASH_HZ = {"esp32": "40m", "esp32s3": "80m"}
ESP_TIMEOUT_S = 900  # a primeira compilação no estilo Arduino compila também o código do pacote
ESP_FLASH, ESP_RAM = 1310720, 327680
DOWNLOAD_MB, DISK_MB = 95, 380  # medidos no Windows, sem os arquivos baixados, que são apagados no fim
MAX_CLI_BYTES = 80 * 1024 * 1024

COMPILE_TIMEOUT_S = 120
MAX_SOURCE_BYTES = 1024 * 1024
MAX_FILES = 40
FILE_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_-]{0,60}\.(ino|h|hpp|c|cpp|S)")
RESERVED_RE = re.compile(r"^(con|prn|aux|nul|com\d|lpt\d)\.", re.I)
OWNED = ("cli", "data", "download", "user", "work", "esp32", "arduino-cli.yaml")  # o que esta ponte cria na pasta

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


def _esp_tool(name: str) -> Optional[Path]:
    return next((p for p in (root() / "data/packages/esp32/tools" / name).glob("*") if not p.name.endswith(".part")), None)


def esp_installed(board: str = "esp32") -> bool:
    platform_dir = root() / "data/packages/esp32/hardware/esp32" / ESP_VERSION
    return cli_path().is_file() and (platform_dir / "platform.txt").is_file() and all(_esp_tool(t) for t in (*ESP_TOOLS, *ESP_EXTRA.get(board, ())[:1]))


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
    urls = "board_manager:\n  additional_urls:\n    - %s\n" % json.dumps(_esp_index().as_uri()) if _esp_index().is_file() else ""
    path.write_text("directories:\n" + "".join("  %s: %s\n" % kv for kv in quoted.items()) + urls + "updater:\n  enable_notification: false\n", encoding="utf-8")
    return path


def _esp_index() -> Path:
    return root() / "esp32" / "package_esp32_index.json"


def _write_esp_index(full: Dict[str, object]) -> None:
    """A lista oficial, só com esta versão e com as ferramentas do ESP32. As somas são as dela: o arduino-cli confere cada arquivo."""
    pack = next(p for p in full["packages"] if p["name"] == "esp32")
    release = next((p for p in pack["platforms"] if p["version"] == ESP_VERSION and p["architecture"] == "esp32"), None)
    if release is None:
        raise RuntimeError("A Espressif não oferece mais a versão %s do pacote." % ESP_VERSION)
    needs = [d for d in release["toolsDependencies"] if d["name"] in ESP_TOOLS]
    tools = [t for t in pack["tools"] if any(t["name"] == d["name"] and t["version"] == d["version"] for d in needs)]
    _esp_index().parent.mkdir(parents=True, exist_ok=True)
    _esp_index().write_text(json.dumps({"packages": [{**pack, "platforms": [{**release, "toolsDependencies": needs}], "tools": tools}]}), encoding="utf-8")


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _download_cli() -> Path:
    name, digest = CLI_FILES[_platform()]
    return _download(CLI_URL + name, name, digest, MAX_CLI_BYTES)


def _download(url: str, name: str, digest: str, most: int) -> Path:
    target = root() / "download" / name
    if target.is_file() and _sha256(target) == digest:
        return target
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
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
            if out.tell() > most:
                raise RuntimeError("O arquivo %s é maior do que deveria." % name)
    if _sha256(part) != digest:
        part.unlink()
        raise RuntimeError("O arquivo %s não confere com a soma oficial. Tente de novo." % name)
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


def _install_all(pack: str = "") -> None:
    try:
        (root() / "download").mkdir(parents=True, exist_ok=True)
        _config()
        if not cli_path().is_file():
            _install.update(phase="Baixando o arduino-cli")
            _extract_cli(_download_cli())
        if pack in ESP_FQBN:
            if not esp_installed():
                _install_esp()
            if pack in ESP_EXTRA:
                _install_extra(pack)
            shutil.rmtree(root() / "download", ignore_errors=True)
            _install.update(state="done", phase="")
            return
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


def _esp_list() -> Dict[str, object]:
    _install.update(phase="Baixando a lista de placas", done=0, total=0)
    with urllib.request.urlopen(urllib.request.Request(ESP_INDEX_URL, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as res:
        return json.loads(res.read(32 * 1024 * 1024))


def _extra_file(full: Dict[str, object], tool: str) -> Tuple[str, str, str, str]:
    """(endereço, nome, SHA-256, versão) das bibliotecas de um chip: as mesmas para qualquer sistema."""
    pack = next(p for p in full["packages"] if p["name"] == "esp32")
    release = next((p for p in pack["platforms"] if p["version"] == ESP_VERSION and p["architecture"] == "esp32"), {})
    version = next((d["version"] for d in release.get("toolsDependencies", []) if d["name"] == tool), None)
    found = next((t for t in pack["tools"] if t["name"] == tool and t["version"] == version), None)
    if not found:
        raise RuntimeError("A Espressif não oferece mais a versão %s do pacote." % ESP_VERSION)
    file = found["systems"][0]
    name, digest = str(file["archiveFileName"]), str(file["checksum"])
    if not str(file["url"]).startswith("https://github.com/espressif/") or not re.fullmatch(r"[\w.-]+\.zip", name) or not re.fullmatch(r"SHA-256:[0-9a-f]{64}", digest) or not re.fullmatch(r"[\w.-]+", str(version)):
        raise RuntimeError("A lista da Espressif veio com um endereço ou uma soma que não é a esperada.")
    return str(file["url"]), name, digest[8:], str(version)


def _install_extra(board: str) -> None:
    """O arduino-cli não acrescenta uma ferramenta a um pacote já instalado: as bibliotecas do chip são postas ao lado das outras."""
    tool, download, _ = ESP_EXTRA[board]
    if _esp_tool(tool):
        return
    url, name, digest, version = _extra_file(_esp_list(), tool)
    _install.update(phase="Baixando a parte do ESP32-S3", done=0, total=download * 1000 * 1000)
    archive = _download(url, name, digest, download * 2 * 1000 * 1000)
    target = root() / "data/packages/esp32/tools" / tool / version
    part = target.with_name(version + ".part")
    long = (lambda p: "\\\\?\\" + os.path.abspath(p)) if IS_WINDOWS else os.path.abspath  # há caminhos com mais de 260 letras
    shutil.rmtree(long(part), ignore_errors=True)
    with zipfile.ZipFile(archive) as z:
        files = [i for i in z.infolist() if not i.is_dir()]
        _install.update(phase="Instalando a parte do ESP32-S3", done=0, total=sum(i.file_size for i in files))
        for item in files:  # tudo está numa pasta só, que fica de fora
            if _cancel.is_set():
                shutil.rmtree(long(part), ignore_errors=True)
                raise Cancelled()
            names = item.filename.split("/")[1:]
            if not names or any(n in ("", ".", "..") or "\\" in n or ":" in n for n in names):
                raise RuntimeError("O arquivo %s tem um caminho estranho." % name)
            place = Path(long(part), *names)
            place.parent.mkdir(parents=True, exist_ok=True)
            with z.open(item) as src, open(place, "wb") as out:
                shutil.copyfileobj(src, out, 1 << 20)
            _install["done"] += item.file_size
    os.replace(long(part), long(target))


def _install_esp() -> None:
    _write_esp_index(_esp_list())
    _config()
    _run_step(["core", "update-index"])
    _install.update(phase="Baixando e instalando o compilador do ESP32", done=0, total=ESP_DOWNLOAD_MB * 1000 * 1000)
    _run_step(["core", "install", "esp32:esp32@%s" % ESP_VERSION, "--skip-post-install"])
    if not esp_installed():
        raise RuntimeError("A instalação terminou, mas o pacote do ESP32 não apareceu.")


def install(req: Dict[str, object]) -> Dict[str, object]:
    if req.get("confirm") is not True:
        return {"ok": False, "error": "A instalação precisa da confirmação do usuário."}
    if _platform() not in CLI_FILES:
        return {"ok": False, "error": "Não há instalação automática para este sistema."}
    pack = str(req.get("pack") or "")
    if pack and pack not in ESP_FQBN:
        return {"ok": False, "error": "Pacote desconhecido."}
    need, words = (700, "700 MB") if not pack else (1000, "1 GB") if esp_installed() else (5000, "5 GB")
    with _install_lock:
        if _install["state"] == "running":
            return {"ok": True}
        if esp_installed(pack) if pack else installed():
            return {"ok": True, "installed": True}
        free = shutil.disk_usage(next(p for p in (root(), *root().parents) if p.exists())).free
        if free < need * 1000 * 1000:
            return {"ok": False, "error": "Falta espaço em disco: a instalação precisa de cerca de %s livres enquanto acontece." % words}
        _cancel.clear()
        _install.update(state="running", phase="Começando", done=0, total=0, error="")
        threading.Thread(target=_install_all, args=(pack,), daemon=True).start()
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
        if req.get("pack") == "esp32":
            with _compile_lock:
                for path in (root() / "data/packages/esp32", root() / "esp32", *(root() / "work").glob(".build-esp32*")):
                    shutil.rmtree(path, ignore_errors=True)
                (root() / "data/package_esp32_index.json").unlink(missing_ok=True)
                _config()
            _install.update(state="idle", phase="", done=0, total=0, error="")
            return {"ok": True} if not (root() / "data/packages/esp32").exists() else {"ok": False, "error": "Ficaram arquivos em uso: data/packages/esp32"}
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
            "download_mb": DOWNLOAD_MB, "disk_mb": DISK_MB, "dir": str(root()),
            "esp32": {"installed": esp_installed(), "download_mb": ESP_DOWNLOAD_MB, "disk_mb": ESP_DISK_MB},
            **{board: {"installed": esp_installed(board), "download_mb": down + (0 if esp_installed() else ESP_DOWNLOAD_MB), "disk_mb": disk + (0 if esp_installed() else ESP_DISK_MB)}
               for board, (_, down, disk) in ESP_EXTRA.items()}}


# ---------------------------------------------------------------- compilação

def _check_files(files: object, main: str = ".ino") -> Dict[str, str]:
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
    if main and not any(n.endswith(main) for n in files):
        raise ValueError("Falta o arquivo %s." % main)
    if not main and not any(n.endswith((".c", ".cpp")) for n in files):
        raise ValueError("Falta um arquivo .c ou .cpp.")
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
    if not (installed() or esp_installed()):
        return {"ok": False, "missing": True, "error": "O compilador do Arduino não está instalado."}
    return {"ok": True, "libraries": _installed_libraries()}


def _fits(release: Dict[str, object], arch: str) -> bool:
    every = release.get("architectures") or ["*"]
    return "*" in every or arch in every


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
    arch = "esp32" if req.get("board") in ESP_FQBN else "avr"
    have = {x["name"]: x["version"] for x in _installed_libraries()}
    out = []
    for lib in found:
        last, name = lib.get("latest") or {}, str(lib.get("name") or "")
        if not LIB_NAME_RE.fullmatch(name) or not _fits(last, arch):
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
    board, style = req.get("board", "uno"), req.get("style", "arduino")
    esp = isinstance(board, str) and board in ESP_FQBN
    try:
        files = _check_files(req.get("files"), "" if esp and style == "idf" else ".ino")
    except ValueError as exc:
        return {"ok": False, "error": str(exc), "errors": []}
    if not isinstance(board, str) or not (esp or board in FQBN):
        return {"ok": False, "error": "Placa desconhecida.", "errors": []}
    if style not in ("arduino", "idf") or (style == "idf" and not esp):
        return {"ok": False, "error": "Estilo de programa desconhecido.", "errors": []}
    if esp:
        if not esp_installed(board):
            return {"ok": False, "error": "O compilador do %s não está instalado." % ("ESP32-S3" if board == "esp32s3" else "ESP32"), "missing": True, "errors": []}
        if style == "idf":
            with _compile_lock:
                return _compile_idf(files, board)
    elif not installed():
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
        proc = subprocess.Popen(_cli("--json", "compile", "-b", (ESP_FQBN if esp else FQBN)[board], "--warnings", "default", *(_esp_fixes(board) if esp else []), "--build-path", str(build), str(folder)),
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **NO_WINDOW)
        try:
            limit = ESP_TIMEOUT_S if esp else COMPILE_TIMEOUT_S
            raw, err = proc.communicate(timeout=limit)
        except subprocess.TimeoutExpired:
            _kill_tree(proc)
            return {"ok": False, "error": "A compilação passou de %d segundos e foi interrompida." % limit, "errors": []}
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
            if esp:
                out["style"] = style
                out["bin"] = base64.b64encode((build / (main + ".bin")).read_bytes()).decode("ascii")
            else:
                out["hex"] = (build / (main + ".hex")).read_text(encoding="ascii")
            out["elf"] = base64.b64encode((build / (main + ".elf")).read_bytes()).decode("ascii")
        except OSError:
            return {**out, "ok": False, "error": "O compilador terminou sem entregar o programa."}
        return out


def _esp_fixes(board: str) -> List[str]:
    """O Arduino-ESP32 4.0.0 pergunta por SOC_TOUCH_SENSOR_NUM e por soc/touch_sensor_periph.h, que o ESP-IDF 6 deixou de ter: sem eles,
    touchRead devolve sempre 0, também na placa. São 10 canais de toque no ESP32 e, no S3, de 1 a 14; a tabela deles está em hal/. O pacote fica como veio."""
    include = root() / "esp32" / "include"
    (include / "soc").mkdir(parents=True, exist_ok=True)
    (include / "soc" / "touch_sensor_periph.h").write_text('#pragma once\n#include "hal/touch_sensor_periph.h"\n', encoding="utf-8")
    flags = '-DSOC_TOUCH_SENSOR_NUM=%d "-I%s"' % ({"esp32": 10, "esp32s3": 15}[board], include.as_posix())
    return [arg for lang in ("c", "cpp") for arg in ("--build-property", "compiler.%s.extra_flags=%s" % (lang, flags))]


def _compile_idf(files: Dict[str, str], board: str) -> Dict[str, object]:
    """O ESP-IDF enxuto: o compilador da Espressif com as bibliotecas do ESP-IDF já compiladas. Só o código da pessoa é compilado."""
    started = time.time()
    folder, build = root() / "work" / "idf", root() / "work" / (".build-%s-idf" % board)
    for old in (root() / "work").glob("*") if (root() / "work").is_dir() else []:
        if not old.name.startswith(".build"):
            shutil.rmtree(old, ignore_errors=True) if old.is_dir() and not old.is_symlink() else old.unlink()
    folder.mkdir(parents=True, exist_ok=True)
    build.mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        (folder / name).write_text(text, encoding="utf-8", errors="replace", newline="\n")
    exe = ".exe" if IS_WINDOWS else ""
    sdk = _esp_tool(board + "-libs").as_posix()
    tools = next(p for p in (_esp_tool("esp-x32") / "bin", _esp_tool("esp-x32") / "xtensa-esp-elf" / "bin") if p.is_dir())
    gcc, gpp, size = ((tools / ("xtensa-%s-elf-%s%s" % (board, n, exe))).as_posix() for n in ("gcc", "g++", "size"))
    esptool = next(p for p in _esp_tool("esptool_py").rglob("esptool" + exe) if p.is_file()).as_posix()
    include = ["@%s/flags/defines" % sdk, "-I" + folder.as_posix(), "-iprefix", sdk + "/include/", "@%s/flags/includes" % sdk, "-I%s/dio_qspi/include" % sdk]
    headers = "".join(sorted(n + t for n, t in files.items() if n.endswith((".h", ".hpp"))))
    texts: List[str] = []

    def run(cmd: List[str]) -> bool:
        proc = subprocess.Popen(cmd, cwd=str(folder), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **NO_WINDOW)
        try:
            out, err = proc.communicate(timeout=COMPILE_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            _kill_tree(proc)
            raise RuntimeError("A compilação passou de %d segundos e foi interrompida." % COMPILE_TIMEOUT_S)
        texts.append((err or (out if proc.returncode else b"")).decode("utf-8", "replace"))
        return proc.returncode == 0

    def one(name: str) -> bool:
        key = hashlib.sha256((ESP_VERSION + name + "\0" + files[name] + "\0" + headers).encode("utf-8", "replace")).hexdigest()
        target, stamp = build / (name + ".o"), build / (name + ".key")
        if target.is_file() and stamp.is_file() and stamp.read_text(encoding="utf-8") == key:
            return True  # não mudou, e da outra vez não houve aviso nenhum
        stamp.unlink(missing_ok=True)
        lang = "S_flags" if name.endswith(".S") else "c_flags" if name.endswith(".c") else "cpp_flags"
        before = len(texts)
        done = run([gpp if lang == "cpp_flags" else gcc, "-c", *(["-x", "assembler-with-cpp"] if lang == "S_flags" else []), "@%s/flags/%s" % (sdk, lang), "-Og", *include,
                    (folder / name).as_posix(), "-o", target.as_posix()])
        if done and not any(t.strip() for t in texts[before:]):
            stamp.write_text(key, encoding="utf-8")
        return done

    units = sorted(n for n in files if n.endswith((".c", ".cpp", ".S")))
    for old in build.glob("app.*"):
        old.unlink()
    out: Dict[str, object] = {"board": board, "style": "idf", "ok": False, "usage": {}}
    try:
        with ThreadPoolExecutor(4) as pool:
            done = all(list(pool.map(one, units)))
        elf = (build / "app.elf").as_posix()
        done = done and run([gpp, *("-L%s/%s" % (sdk, d) for d in ("lib", "ld", "dio_qspi")), "@%s/flags/ld_flags" % sdk, "@%s/flags/ld_scripts" % sdk,
                             "-Wl,--start-group", *((build / (n + ".o")).as_posix() for n in units), "@%s/flags/ld_libs" % sdk, "-Wl,--end-group", "-Wl,-EL", "-o", elf])
        done = done and run([esptool, "--chip", board, "elf2image", "--flash-mode", "dio", "--flash-freq", ESP_FLASH_HZ[board], "--flash-size", "4MB", "--elf-sha256-offset", "0xb0",
                             "-o", (build / "app.bin").as_posix(), elf])
    except RuntimeError as exc:
        return {**out, "error": str(exc), "errors": []}
    text = "\n".join(t for t in texts if t.strip())
    errors = parse_errors(text, str(folder))
    for e in errors:
        if e["message"].startswith("app_main foi usado"):
            e["message"] = "Falta a função app_main: é por ela que um programa do ESP-IDF começa"
    out.update(ok=done, errors=errors, output=_clean(text, folder))
    if done:
        sizes = subprocess.run([size, "-A", elf], capture_output=True, text=True, **NO_WINDOW).stdout
        total = lambda names: sum(int(m[2]) for m in re.finditer(r"^(\.\S+)\s+(\d+)", sizes, re.M) if m[1] in names)
        out["usage"] = {"flash": {"used": total((".iram0.text", ".iram0.vectors", ".dram0.data", ".dram1.data", ".flash.text", ".flash.rodata", ".flash.appdesc", ".flash.init_array", ".eh_frame")), "max": ESP_FLASH},
                        "sram": {"used": total((".dram0.data", ".dram0.bss", ".dram1.data", ".dram1.bss", ".noinit")), "max": ESP_RAM}}
        out["bin"] = base64.b64encode((build / "app.bin").read_bytes()).decode("ascii")
        out["elf"] = base64.b64encode((build / "app.elf").read_bytes()).decode("ascii")
    else:
        first = next((e for e in errors if e["severity"] == "error"), None)
        out["error"] = first["message"] if first else _clean(text, folder)[-1500:] or "A compilação falhou."
    out["ms"] = round((time.time() - started) * 1000)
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
    if not (installed() or esp_installed()):
        return {"ok": False, "missing": True, "error": "O compilador do Arduino não está instalado."}
    try:
        return action(req)
    except (RuntimeError, OSError) as exc:
        return {"ok": False, "error": str(exc)}
