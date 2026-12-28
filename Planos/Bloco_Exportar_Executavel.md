# Planejamento — Bloco de Compilação e Download de Executáveis (`cpp-build`)

## 1. Visão Geral e Comportamento na Lousa

O bloco **`cpp-build`** atua como um **bloco de saída/empacotamento por seleção** (sem precisar estar conectado por setas ao fluxo):
1. O usuário coloca o bloco `cpp-build` na lousa e seleciona uma área contendo seu código (seja um fluxo de blocos `cpp-*` com `cpp-output`/`cpp-plot`/`cpp-csv`, seja um bloco livre `cpp` + eventuais `cpp-class`/`cpp-struct`/`cpp-global`) **junto com o bloco `cpp-build`**.
2. Ao clicar em **Executar** (`BoardEditor.runSelectedCppFlow()`), o PaperDash:
   - Executa o fluxo normalmente (se houver blocos de saída) **e**
   - Envia o código C/C++ limpo (`built.exportCode` ou o código do bloco `cpp` + `extra_files`) para um novo endpoint de cross-compilação no `server/cpp_bridge.py`.
3. O bloco `cpp-build` exibe o estado de compilação e disponibiliza **dois botões de download**:
   - **Baixar `.exe` (Windows x86_64)**
   - **Baixar Executável (Linux x86_64 ELF)**

```mermaid
flowchart LR
  SEL["Seleção na Lousa<br/>(Blocos C/C++ + cpp-build)"] --> RUN["BoardEditor.runSelectedCppFlow()"]
  RUN -->|"Execução normal (se houver saída)"| EXEC["POST /run_stream"]
  RUN -->|"Código limpo (exportCode + extra_files)"| BUILD["POST /build_binaries<br/>(server/cpp_bridge.py)"]
  BUILD -->|"Alvo 1 (paralelo)"| WIN["MinGW-w64 / Zig<br/>→ programa.exe (PE32+)"]
  BUILD -->|"Alvo 2 (paralelo)"| LIN["g++ / clang++ / Zig / WSL<br/>→ programa (ELF x86_64)"]
  WIN & LIN --> CACHE["Cache temporário em memória<br/>(build_id + TTL)"]
  CACHE -->|"GET /download_binary?id=...&target=..."| BTN["Botões no bloco cpp-build<br/>[Windows .exe] [Linux]"]
```

---

## 2. Estratégia de Compilação Multiplataforma (Windows + Linux)

Como o `server/cpp_bridge.py` roda na máquina local do usuário (Linux, Windows ou macOS), a compilação cruzada (*cross-compilation*) deve escolher automaticamente o melhor compilador disponível no host:

| Sistema onde o `cpp_bridge.py` roda | Alvo **Windows (`.exe`)** | Alvo **Linux (`ELF x86_64`)** |
| :--- | :--- | :--- |
| **Linux** | 1. `x86_64-w64-mingw32-g++` / `gcc` (`apt install g++-mingw-w64-x86-64`)<br>2. Fallback: `zig c++ -target x86_64-windows-gnu` | 1. `g++` / `clang++` nativo<br>2. Fallback: `zig c++ -target x86_64-linux-gnu` |
| **Windows** | 1. `g++` / `gcc` nativo (MinGW-w64 / MSYS2) | 1. `zig c++ -target x86_64-linux-musl` (ou `gnu`)<br>2. Fallback: `wsl g++ ...` (se WSL estiver disponível) |
| **macOS** | 1. `x86_64-w64-mingw32-g++` (Homebrew)<br>2. Fallback: `zig c++ -target x86_64-windows-gnu` | 1. `zig c++ -target x86_64-linux-musl` (ou `gnu`) |

### Flags de Portabilidade (Crítico para o executável rodar em outros PCs)
Diferente da execução local em `getPlatformCppFlags()` (que hoje usa `-march=native`), binários para download **não podem usar `-march=native`** (pois travariam com *Illegal Instruction* em CPUs diferentes):
- **Windows (`.exe`):** `-std=c++20 -O2 -static -static-libgcc -static-libstdc++ -pthread`
  - O link estático evita o erro clássico no Windows de DLL ausente (`libstdc++-6.dll`, `libgcc_s_seh-1.dll`, `libwinpthread-1.dll`).
- **Linux (`ELF`):** `-std=c++20 -O2 -static-libgcc -static-libstdc++ -pthread` (ou `-static` se compilado via `zig c++ -target x86_64-linux-musl`).
- **Opcional configurável no bloco:**
  - **Pausar ao finalizar no Windows** (evita que a janela do console feche instantaneamente ao dar duplo clique no `.exe`, injetando um `std::cin.get()` / aviso final apenas no build Windows).
  - **Permissão de execução no Linux (`+x`):** navegadores removem o bit executável de arquivos baixados diretamente. O botão Linux pode oferecer o binário direto (com tooltip `chmod +x ./programa && ./programa`) e, opcionalmente, um toggle **"Empacotar Linux em `.tar.gz`"** (que preserva a permissão `0755` ao extrair).

---

## 3. Alterações no Backend (`server/cpp_bridge.py`)

O `server/cpp_bridge.py` atual já é um servidor HTTP/WebSocket assíncrono em Python puro. As adições necessárias são:

### 3.1 Detecção de Toolchains em `build_health_payload()`
Expandir `GET /health` para informar ao frontend quais alvos estão prontos na máquina:
```json
{
  "build_targets": {
    "windows": {
      "available": true,
      "compiler": "x86_64-w64-mingw32-g++",
      "hint": ""
    },
    "linux": {
      "available": true,
      "compiler": "g++",
      "hint": ""
    }
  }
}
```
Se algum compilador faltar, `hint` retorna o comando exato de instalação para o SO do usuário (ex.: `sudo apt install g++-mingw-w64-x86-64` ou `Instale Zig (ziglang.org)`).

### 3.2 Novo Endpoint `POST /build_binaries`
- **Entrada JSON:**
  ```json
  {
    "code": "#include <iostream>...",
    "lang": "cpp",
    "extra_files": { "Classe.hpp": "..." },
    "name": "meu_programa",
    "targets": ["windows", "linux"],
    "static_link": true,
    "pause_windows": false,
    "linux_archive": false
  }
  ```
- **Processamento:**
  1. Sanitiza `name` (apenas `[A-Za-z0-9_-]`, fallback `"programa"`).
  2. Cria diretório temporário isolado e grava `main.cpp` + `extra_files` via `_write_sources()`.
  3. Compila os alvos **em paralelo** (`asyncio.gather` com `asyncio.to_thread`), com timeout individual (ex.: `25s`).
  4. Armazena os binários gerados em um cache LRU em memória (`_BUILD_CACHE[build_id]`, limite ex.: 10 builds ou TTL de 15 min) — **não** envia megabytes em base64 na resposta inicial nem polui o JSON da lousa.
- **Resposta JSON:**
  ```json
  {
    "ok": true,
    "build_id": "bld_a1b2c3d4",
    "targets": {
      "windows": {
        "ok": true,
        "filename": "meu_programa.exe",
        "sizeBytes": 1248768,
        "compiler": "x86_64-w64-mingw32-g++",
        "compileMs": 842.5,
        "stderr": ""
      },
      "linux": {
        "ok": true,
        "filename": "meu_programa",
        "sizeBytes": 92416,
        "compiler": "g++",
        "compileMs": 310.2,
        "stderr": ""
      }
    }
  }
  ```
  - **Falha independente por alvo:** se o código usar `<windows.h>`, o alvo `windows` retorna `ok: true` e fica disponível para download enquanto `linux` mostra apenas seu erro específico.

### 3.3 Novo Endpoint `GET /download_binary?id=<build_id>&target=<windows|linux>`
- Busca os bytes no `_BUILD_CACHE` e responde com:
  - `Content-Type: application/octet-stream`
  - `Content-Disposition: attachment; filename="meu_programa.exe"` (ou `"meu_programa"` / `"meu_programa-linux.tar.gz"`)
  - Headers CORS consistentes com o restante do `cpp_bridge.py`.
- Se o `build_id` tiver expirado (ex.: servidor reiniciado), retorna `404` com `{ "error": "expired" }` para o frontend avisar o usuário ou recompilar automaticamente.

---

## 4. Alterações no Frontend (`js/modulos/lousa/blocos-cpp/`)

### 4.1 Definição do Bloco (`js/modulos/lousa/blocos-cpp/board-cpp-defs.js`)
- Adicionar `"cpp-build"` em `CPP_NODE_DEFS` e nas listas de tipos `cpp-*`:
  - **Dimensões iniciais:** `w: 290, h: 175` (compacto, comportando cabeçalho + 2 botões + status).
  - **Portas:** nenhuma obrigatória (funciona por inclusão na seleção).
  - **Propriedades persistidas no nó (leves, sem binários):**
    ```js
    {
      type: "cpp-build",
      buildName: "programa",
      staticLink: true,
      pauseWindows: false,
      linuxArchive: false,
      cppBuildState: null // apenas metadados: { buildId, updatedAt, codeHash, targets: { windows, linux } }
    }
    ```
  - **Importante:** jamais salvar os binários no `IndexedDB` da lousa para não inflar o backup JSON nem travar o salvamento automático.

### 4.2 Menus e Adição na Lousa (`js/modulos/lousa/blocos-cpp/board-cpp-menus.js` e `js/modulos/lousa/menu-circular/board-radial-menu.js`)
- Inserir **"Exportar Executável"** na categoria **Saída & Visualização** (ao lado de `cpp-output`, `cpp-plot`, `cpp-csv`).
- Menu de contexto (botão direito no bloco `cpp-build`) com opções rápidas:
  - Renomear executável
  - Alternar *Link estático (portável)*
  - Alternar *Pausar console no Windows*
  - Alternar *Empacotar Linux em `.tar.gz` (preserva `+x`)*
  - Ver log de compilação completo

### 4.3 Renderização Visual do Bloco (`js/modulos/lousa/blocos-cpp/board-cpp-render.js`)
- **Cabeçalho:** ícone de compilação + campo editável do nome do binário (ex.: `programa`) + badge de status (`Aguardando execução` / `Compilando...` / `Pronto` / `Parcial` / `Erro`).
- **Corpo com 2 botões principais:**
  1. **Botão Windows (`.exe`)**
     - Habilitado quando `targets.windows.ok === true`.
     - Mostra nome e tamanho formatado (ex.: `programa.exe • 1.2 MB`).
     - Se desabilitado por falta de cross-compilador, exibe ícone informativo com tooltip contendo o comando de instalação (`hint`).
  2. **Botão Linux (`ELF`)**
     - Habilitado quando `targets.linux.ok === true`.
     - Mostra nome e tamanho formatado (ex.: `programa • 90 KB` ou `programa.tar.gz`).
     - Tooltip com dica `chmod +x ./programa && ./programa` quando baixado sem `.tar.gz`.
- **Rodapé / Erro compacto:** se algum alvo falhar, mostra resumo clicável do `stderr` daquele alvo.
- Usar `onpointerdown="event.stopPropagation()"` nos botões e no input de nome para não disparar arraste do nó ao clicar.

### 4.4 Execução por Seleção (`js/modulos/lousa/blocos-cpp/board-cpp-runner.js` e `js/modulos/lousa/board-editor.js`)
1. **Habilitar o botão "Executar" na barra de contexto (`js/modulos/lousa/board-editor.js`):**
   - Atualizar `canRunCppFlow` para ficar ativo também quando houver `cpp-build` selecionado junto a qualquer bloco de código (`cpp`, `cpp-func`, etc.), mesmo sem um `cpp-output` na seleção.
2. **Coleta de código em `runSelectedCppFlow()` (`board-cpp-runner.js`):**
   - Detectar `const buildNodes = selectedNodes.filter(n => n.type === "cpp-build");`.
   - **Caso A (há `outputNodes` na seleção):** executa o fluxo normalmente e usa `built.exportCode` (que já é o código C++ limpo gerado por `buildCppFlowProgram`) + `classFiles.files`.
   - **Caso B (não há `outputNodes`, mas há bloco(s) livre(s) `cpp` + `cpp-build`):** monta o código diretamente a partir do(s) bloco(s) `cpp` (e eventuais `cpp-global` / `cpp-class` / `cpp-struct` selecionados), sem precisar de `cpp-output`.
   - **Caso C (só `cpp-build` selecionado, sem nenhum código):** exibe aviso claro no bloco (`Selecione o bloco junto com um código C/C++`).
3. **Disparo da compilação e download:**
   - Para cada `buildNode`, marca `building: true`, re-renderiza e chama `POST ${url}/build_binaries`.
   - Ao receber resposta, atualiza `node.cppBuildState` e re-renderiza os dois botões.
   - `downloadCppBuildArtifact(nodeId, target)`: faz `fetch` em `${url}/download_binary?id=${buildId}&target=${target}`, cria `Blob` + URL temporária (`URL.createObjectURL`) e dispara o download nativo. Se receber `404` (cache expirado), avisa para executar novamente (ou dispara rebuild automático usando o último código armazenado em memória).

### 4.5 Ajuste no Gerador de Fluxo (`js/modulos/lousa/blocos-cpp/board-cpp-eval.js`)
- Garantir que `cpp-build` seja ignorado na validação de conexões do grafo de fluxo e confirmar que `built.exportCode` inclui os `std::cout` equivalentes aos blocos `cpp-output` selecionados para que o executável baixado realmente imprima os resultados no terminal ao ser rodado fora do PaperDash.

---

## 5. Etapas de Implementação Recomendadas

1. **Fase 1 — Backend (`server/cpp_bridge.py`):** implementar detecção de cross-compilers em `/health`, cache `_BUILD_CACHE`, `POST /build_binaries` (compilação paralela Windows + Linux) e `GET /download_binary`.
2. **Fase 2 — Definição e Visual (`board-cpp-defs.js`, `board-cpp-menus.js`, `board-cpp-render.js`):** registrar `cpp-build`, adicionar aos menus e renderizar o card com os dois botões de download e estados visuais.
3. **Fase 3 — Integração na Execução por Seleção (`board-cpp-runner.js`, `board-editor.js`, `board-cpp-eval.js`):** detectar `cpp-build` dentro da área selecionada, suportar tanto fluxo visual quanto bloco `cpp` livre, acionar `/build_binaries` e implementar o download.
4. **Fase 4 — Validação:**
   - Testar no Linux gerando executável Linux nativo (rodar no terminal após `chmod +x`) e `.exe` via MinGW-w64/Zig (verificar header PE com comando `file programa.exe`).
   - Testar cenário com erro em apenas um alvo (ex.: `#include <unistd.h>` compilando no Linux e exibindo erro limpo no botão Windows).
   - Testar recarregamento da página após compilação (verificar tratamento de `build_id` expirado e ausência de binários pesados no `IndexedDB`).
