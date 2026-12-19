# Plano de Implementação: Editor C/C++ com Debugger (GDB) e Modo Notebook no PaperDash

Este documento descreve o passo a passo técnico para adicionar ao **PaperDash** um ambiente de desenvolvimento **C/C++** com **compilação nativa**, **depuração passo a passo (GDB)** e suporte a **Notebooks C/C++**, mantendo o PaperDash funcionando via navegador e comunicando-se com um micro-servidor Python local.

---

## 1. Arquitetura Geral

Como o navegador não pode executar binários locais (`gcc`, `g++`, `gdb`) diretamente por restrições de *sandbox*, a arquitetura é dividida em duas partes:

```mermaid
flowchart LR
  UI["PaperDash (Navegador)<br/>Editor + Breakpoints + Console"] -->|"HTTP (POST /run)"| PY["Servidor Python Local<br/>(127.0.0.1:8765)"]
  UI <-->|"WebSocket (/debug)"| PY
  PY -->|"Compilar / Executar"| GCC["g++ / gcc"]
  PY <-->|"GDB/MI (stdin/stdout)"| GDB["gdb --interpreter=mi2"]
```

- **Frontend (PaperDash):**
  - Novo módulo (ex.: `js/cpp-studio.js`) integrado em `index.html`, `styles.css` e `js/app.js`.
  - Editor com realce de sintaxe C/C++, margem clicável para *breakpoints*, painel de variáveis/pilha e terminal de saída/entrada (`stdin`/`stdout`/`stderr`).
- **Backend Local (`server/cpp_bridge.py`):**
  - Script Python executado pelo usuário na máquina (ou no Termux no Android).
  - Expõe HTTP para compilar/executar rápido e WebSocket para sessões interativas de debug com o `gdb`.

---

## 2. Pré-requisitos do Ambiente

1. **Compilador e Debugger instalados no sistema:**
   - **Windows:** MSYS2 / MinGW-w64 (`g++` e `gdb` no `PATH`).
   - **Linux:** `build-essential` e `gdb`.
   - **Android (opcional, para rodar offline no tablet):** **Termux** com `pkg install python clang gdb`.
2. **Python 3.10+** na máquina.
   - Sugestão de stack leve: `fastapi` + `uvicorn` (ou `aiohttp` / `websockets`), pois já oferecem HTTP + WebSocket nativos em um único script.

---

## 3. Parte 1 — Servidor Python Local (`server/cpp_bridge.py`)

### Etapa 1.1: Estrutura base e segurança
- Subir o servidor escutando apenas em `127.0.0.1:8765` (ou `0.0.0.0` opcional apenas se o usuário quiser acessar do tablet via Wi-Fi).
- Configurar **CORS** permitindo a origem do PaperDash (`Live Preview`, `localhost`, `127.0.0.1` e `null` para `file://` se necessário).
- Criar diretório temporário isolado por sessão (ex.: `tempfile.mkdtemp(prefix="paperdash_cpp_")`) para salvar `main.cpp` e o executável gerado, removendo ao encerrar.

### Etapa 1.2: Endpoint de verificação e compilação/execução (`HTTP`)
1. `GET /health`
   - Verifica se `g++`, `gcc` e `gdb` respondem (`--version`) e retorna versões e status para o indicador de conexão do PaperDash.
2. `POST /run`
   - **Entrada JSON:** `{ "code": "...", "lang": "cpp" | "c", "flags": ["-std=c++20", "-O2"], "stdin": "..." }`
   - **Passos no Python:**
     1. Escrever código em `main.cpp` (ou `main.c`).
     2. Executar `g++ main.cpp -o main.exe <flags>` com captura de `stderr` e timeout (ex.: `15s`).
     3. Se falhar, retornar `{ ok: false, stage: "compile", stderr, exitCode }`.
     4. Se compilar, executar `./main.exe` passando `stdin`, com timeout configurável (ex.: `5s` a `10s`) para evitar loops infinitos travarem o servidor.
     5. Retornar `{ ok: true, stdout, stderr, exitCode, compileMs, runMs }`.
   - **Observação para bibliotecas gráficas (ex.: Dear ImGui):** adicionar flag opcional `detached: true` (sem timeout curto e sem redirecionar janela) para permitir que a janela nativa abra normalmente no Windows.

### Etapa 1.3: Motor de Debug com GDB/MI (`WebSocket /debug`)
O `gdb` possui um modo estruturado chamado **GDB Machine Interface (`--interpreter=mi2`)**, feito exatamente para IDEs conversarem com ele via `stdin`/`stdout`.

1. **Início da sessão:**
   - Ao receber `{ action: "start", code, lang, breakpoints: [linha1, linha2, ...] }`:
     1. Compilar obrigatoriamente com símbolos de debug e sem otimização: `g++ -g -O0 main.cpp -o main_dbg.exe`.
     2. Iniciar subprocesso `gdb --interpreter=mi2 --quiet main_dbg.exe`.
     3. Inserir cada *breakpoint*: `-break-insert main.cpp:<linha>`.
     4. Iniciar execução: `-exec-run`.
2. **Loop assíncrono de leitura do GDB:**
   - Ler linhas de saída do `stdout` do GDB em thread/task assíncrona.
   - Interpretar eventos principais do protocolo MI:
     - `*stopped,reason="breakpoint-hit",frame={line="..."}` → enviar ao frontend `{ type: "paused", line, reason }` e disparar automaticamente:
       - `-stack-list-variables --all-values` (variáveis locais e argumentos)
       - `-stack-list-frames` (pilha de chamadas / *call stack*)
     - `*stopped,reason="exited-normally"` → enviar `{ type: "exited", code: 0 }`.
     - `~"..."` (saída de console do programa) → enviar `{ type: "stdout", data }`.
3. **Comandos recebidos do PaperDash via WebSocket:**
   - `continue` → `-exec-continue`
   - `step_over` → `-exec-next`
   - `step_into` → `-exec-step`
   - `step_out` → `-exec-finish`
   - `toggle_breakpoint` → `-break-insert` ou `-break-delete <num>`
   - `eval` → `-data-evaluate-expression "<expr>"` (para Watch / inspeção rápida)
   - `stdin` → encaminhar entrada para o processo em execução
   - `stop` → encerrar o `gdb` (`-gdb-exit`) e matar o processo filho com segurança.

---

## 4. Parte 2 — Editor e Debugger no PaperDash (Frontend)

### Etapa 2.1: Novo Menu na Barra Lateral Esquerda + Carregamento Sob Demanda (*Lazy Loading*)
- **Novo item na barra lateral esquerda:** adicionar uma nova aba em `MODULES` (`js/app.js`), por exemplo `{ id: "cpp", label: "C/C++ Studio", short: "C/C++" }`, para que o editor apareça como um menu dedicado na barra lateral esquerda (e na barra inferior mobile), **acessível mesmo sem nenhum documento/JSON carregado** (assim como Lousa, Quadro e Leitor de PDF).
- **Carregamento sob demanda (*Lazy Loading*):** **não** incluir `<script defer src="./js/cpp-studio.js">` nem o bundle do editor no carregamento inicial de `index.html`.
- Ao clicar na aba `cpp` pela primeira vez (`switchTab("cpp")` / `renderActiveModule()`):
  - Exibir um estado rápido de carregamento enquanto injeta dinamicamente `./js/cpp-studio.js` e a biblioteca do editor (CodeMirror 6 / Monaco) via `<script>` sob demanda.
  - Guardar uma *Promise* em cache (`APP._cppStudioLoadPromise`) para que aberturas seguintes sejam instantâneas e quem não usar o módulo no tablet/PC não pague custo algum de download, parse ou RAM.
- Adicionar um indicador discreto no cabeçalho do módulo mostrando **Servidor Local: Conectado / Desconectado** (consultando `GET http://127.0.0.1:8765/health`).

### Etapa 2.2: Componente do Editor de Código
- Usar **CodeMirror 6** (ou **Monaco Editor**) via CDN para obter:
  - Realce de sintaxe C/C++, autocompletar básico e numeração de linhas.
  - **Gutter de Breakpoints:** clique no número da linha marca/desmarca um ponto vermelho e atualiza a lista `breakpoints`.
  - **Highlight de Execução:** destacar a linha onde o `gdb` está pausado no momento (ex.: fundo amarelo/âmbar suave + seta na margem).
  - **Sublinhado de Erros de Compilação:** parsear linhas `main.cpp:<linha>:<col>: error: ...` do `stderr` para destacar a linha com erro diretamente no editor.

### Etapa 2.3: Painel de Controle e Inspeção
Layout dividido em duas ou três áreas:
1. **Barra superior:**
   - Seletor `C` / `C++`, flags (`-std=c++20`, `-O2`, `-Wall`), botões **Executar**, **Debugar**, **Continuar (F5)**, **Próxima Linha (F10)**, **Entrar (F11)**, **Sair (Shift+F11)** e **Parar**.
2. **Área principal:** Editor ocupando a maior parte da largura.
3. **Painel lateral / inferior (abas ou colunas):**
   - **Variáveis Locais:** tabela `Nome | Tipo | Valor` atualizada a cada pausa do GDB.
   - **Call Stack:** lista de funções ativas com linha correspondente.
   - **Watch:** campo para digitar expressões (ex.: `ptr[0]`, `vec.size()`) avaliadas via `-data-evaluate-expression`.
   - **Terminal (Entrada / Saída):** área de `stdin` + `stdout`/`stderr` com botão de limpar.

---

## 5. Parte 3 — Como Implementar a Ideia do Notebook em C/C++

A ideia do **Notebook em C/C++** combina células de texto explicativo (**Markdown + LaTeX**) com células de código **C/C++** executáveis, funcionando de forma parecida com o Jupyter Notebook dentro da interface do PaperDash.

### Etapa 5.1: Modelo de Dados das Células
Cada documento (ou aba de Notebook) guarda um array ordenado `cpp_notebook_cells`:
```json
[
  {
    "id": "cell_1",
    "type": "markdown",
    "content": "## Busca Binária\nComplexidade $O(\\log n)$."
  },
  {
    "id": "cell_2",
    "type": "code",
    "content": "#include <iostream>\nint main() { std::cout << 42 << \"\\n\"; }",
    "lastOutput": { "stdout": "42\n", "stderr": "", "ok": true }
  }
]
```
- Essas células podem ser salvas junto ao `paper_data` / `user_state` no **IndexedDB** e exportadas normalmente no **Backup JSON** do PaperDash.

### Etapa 5.2: Estratégias de Execução das Células C/C++
Como C/C++ é uma linguagem compilada (diferente do Python), existem dois níveis de implementação para escolher:

#### Opção A — Células Independentes + Preâmbulo Compartilhado (Recomendada para começar)
- **Como funciona:**
  - Existe uma célula opcional de **"Configuração / Cabeçalhos"** no topo (com `#include`s, `using namespace std;`, structs e funções auxiliares).
  - Cada célula de código pode ser:
    - Um programa completo com `int main()`; **ou**
    - Apenas um bloco de instruções que o servidor envolve automaticamente dentro de:
      ```cpp
      // preâmbulo compartilhado
      int main() {
        // código da célula
        return 0;
      }
      ```
- **Vantagens:** implementação rápida no `cpp_bridge.py` usando o mesmo `g++`, sem risco de uma célula quebrar o estado de memória da outra, e permite **debugar qualquer célula individualmente com o GDB**.

#### Opção B — Estado Compartilhado entre Células (Jupyter verdadeiro)
- **Como funciona:** variáveis e funções declaradas na célula 1 permanecem vivas para a célula 2.
- **Formas de implementar no servidor Python:**
  1. **Kernel Cling / `xeus-cling`:** o servidor Python conversa com o interpretador JIT C++ **Cling** (via `jupyter_client` / ZMQ), executando trechos incrementalmente sem precisar recompilar tudo do zero.
  2. **Recompilação incremental com snapshot de saída (sem Cling):** o servidor concatena declarações globais das células anteriores antes da célula atual — funciona para funções e constantes, mas não preserva valores mutados em tempo de execução sem serialização.

### Etapa 5.3: Interface do Notebook no PaperDash
- Reaproveitar `renderDeepDiveContent()` (que já renderiza Markdown + KaTeX + imagens + links de glossário) para células `type: "markdown"`.
- Para células `type: "code"`:
  - Mini-editor com botões **Executar célula**, **Debugar célula**, **Mover ↑/↓**, **Duplicar** e **Excluir**.
  - Área retrátil logo abaixo da célula exibindo `stdout`, erros de compilação em vermelho e tempo de execução (`compileMs` / `runMs`).
  - Botão global **Executar Tudo** no topo do Notebook para rodar as células em sequência.

---

## 6. Ordem Sugerida de Implementação (Milestones)

1. **M1 — Bridge Python mínimo (`GET /health` + `POST /run`):** compilar e rodar um `main.cpp` simples com `g++` e retornar `stdout`/`stderr`.
2. **M2 — Editor C/C++ no PaperDash:** nova aba com editor de código, seletor de flags, botão Executar e console de saída.
3. **M3 — Debugger GDB/MI (`WS /debug`):** breakpoints na margem, `Run`, `Step Over`, `Step Into`, `Continue`, destaque da linha atual e painel de Variáveis/Call Stack.
4. **M4 — Modo Notebook C/C++ (Opção A):** células Markdown + Código com preâmbulo compartilhado, salvamento no IndexedDB e Backup JSON.
5. **M5 — Extras:** suporte a execução destacada para janelas nativas (ImGui/SDL2), Watch de expressões e integração opcional com Termux no Android.


---

## 7. Código Completo do Servidor Python (`server/cpp_bridge.py`)

### Instalação e execução

```bash
pip install fastapi uvicorn
python server/cpp_bridge.py
```

No **Android (Termux)**:
```bash
pkg install python clang gdb
pip install fastapi uvicorn
python server/cpp_bridge.py
```

### `server/cpp_bridge.py`

```python
import asyncio
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Dict, List, Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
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
ALLOWED_FLAG_RE = re.compile(r"^-(std=[a-zA-Z0-9+]+|O[0-3s]|Wall|Wextra|Werror|pedantic|g|lm|pthread)$")


class RunRequest(BaseModel):
    code: str
    lang: str = "cpp"          # "cpp" | "c"
    flags: List[str] = ["-std=c++20", "-O2"]
    stdin: str = ""
    timeout: float = 8.0
    detached: bool = False     # True para abrir janelas nativas (ex.: Dear ImGui)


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


def parse_stack(line: str) -> List[Dict[str, str]]:
    frames: List[Dict[str, str]] = []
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
                    ln_m = re.search(r'frame=\{[^}]*line="(\d+)"', line)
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
    uvicorn.run(app, host="127.0.0.1", port=8765)
```
