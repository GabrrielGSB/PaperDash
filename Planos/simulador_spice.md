# Plano de Implementação Detalhado — `SPICE Studio` (Caminho 5: Arquitetura Híbrida)

> **Baseado em:** [análise.md](file:///home/gabriel/Desktop/PaperDash/an%C3%A1lise.md) — **Caminho 5 (Arquitetura Híbrida: UI/Esquemático Unificados + Backends Plugáveis)**  
> **Data:** 18/12/2026  
> **Objetivo:** Adicionar ao **PaperDash** um ambiente completo de simulação de circuitos (`SPICE Studio`) — offline-first, multiplataforma (PC, tablet e celular), compatível com GitHub Pages e extensível para execução nativa (`ngspice` e, opcionalmente, `LTspice`/`QSPICE`) — **sem** inflar o carregamento inicial do app (`vendor/` continua em ~5,8 MB) e **sem** desestabilizar o `BoardEditor`.

---

## 1. Visão Geral da Arquitetura e Decisões Fechadas

### 1.1 Princípios do Caminho 5
1. **Interface unificada, motores plugáveis (`SpiceEngineAdapter`):** o editor de netlist, o esquemático e o visualizador de formas de onda nunca chamam `ngspice` ou `fetch()` diretamente — tudo passa por uma interface única que normaliza resultados em `Float64Array` (reais ou complexos).
2. **Offline por padrão (`ngspice` WASM single-thread em Web Worker):** carregado **sob demanda** (*lazy loading*), fora de `PRECACHE_ASSETS` em [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js), funcionando no GitHub Pages **sem `SharedArrayBuffer` / COOP / COEP** e sem `coi-serviceworker`.
3. **Aceleração local opcional (Bridge Python existente):** detecta automaticamente `http://127.0.0.1:8765/health` (mesmo padrão de `PaperDashPlatform` / `CppStudio`). Se `ngspice` nativo estiver disponível, oferece modo nativo rápido com decimação server-side; se `LTspice`/`QSPICE` estiverem configurados localmente (Windows ou Wine no Linux), libera adapters opcionais.
4. **Isolamento total do `BoardEditor`:** o simulador vive em um módulo próprio (`js/spice-studio.js` + pasta `js/spice/`). A Lousa ganha apenas, na fase final, um card leve de referência (`spice-circuit`) com miniatura SVG e link para abrir o `SPICE Studio`.
5. **Persistência limpa:** circuitos e bibliotecas `.lib`/`.sub`/`.model` vão para o **`IndexedDB` (`PaperDashDB` v8)** — nunca para `localStorage` e nunca salvando waveforms `.raw` pesados no backup `.json`.
6. **Zero bundler permanente:** PaperDash é HTML/CSS/Vanilla JS puro ([index.html](file:///home/gabriel/Desktop/PaperDash/index.html)) com `vendor/tailwind.min.css` pré-compilado. Todas as classes novas ficam em [styles.css](file:///home/gabriel/Desktop/PaperDash/styles.css) e todo carregamento dinâmico reutiliza `loadScriptOnce()` ([js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L3826-L3834)) ou Worker nativo.

### 1.2 Não-Objetivos (fora de escopo)
- Paridade total com simuladores comerciais proprietários (modelos criptografados de fabricantes sem o simulador original, *Modified Trap* proprietário do LTspice, geração automática de código embarcado do PSIM).
- Automação nativa headless do **Altair PSIM** (licença comercial / FlexNet / acoplamento GUI Windows).
- Executar binários nativos dentro do navegador mobile (Android/iOS usam apenas o motor WASM offline ou um bridge remoto opcional na rede local).
- Substituir o `BoardEditor` ou misturar blocos elétricos dentro de `board-cpp-eval.js`.

### 1.3 Diagrama Completo da Arquitetura

```mermaid
flowchart TB
  subgraph PD["PaperDash Core (sempre carregado - ~5.8 MB)"]
    NAV["MODULES id='spice'<br/>(js/app.js + #mobile-nav)"]
    IDB[("IndexedDB PaperDashDB v8<br/>circuits | spice_models")]
    SW["sw.js (Cache API)<br/>NÃO inclui vendor/ngspice-wasm/"]
  end

  subgraph STUDIO["SPICE Studio (lazy-loaded: js/spice-studio.js)"]
    BAR["Toolbar: Motor | Análises | Run/Stop | Exemplos | Offline"]
    NETED["Editor Netlist .cir/.sp<br/>(spice-netlist-editor.js)"]
    SCH["Esquemático 2D + Probes<br/>(spice-schematic.js + spice-symbols.js)"]
    GEN["Extrator Netlist + ERC<br/>(spice-netlist-gen.js)"]
    WAV["Waveform Viewer Canvas 2D<br/>(spice-waveforms.js)"]
    MOD["Gerenciador .lib/.sub/.model<br/>(spice-models.js)"]
    ADP["SpiceEngineAdapter<br/>(spice-engine-adapter.js)"]
  end

  subgraph E1["Engine 1: WASM Offline (padrão)"]
    WAD["spice-engine-wasm.js"]
    WW["Web Worker (spice-worker.js)<br/>cancelamento via terminate()"]
    WASM["vendor/ngspice-wasm/<br/>(single-thread, cache opt-in)"]
    WAD <--> WW <--> WASM
  end

  subgraph E2["Engine 2: Bridge Local (127.0.0.1:8765)"]
    BAD["spice-engine-bridge.js"]
    PY["server/spice_bridge.py<br/>(plugado em cpp_bridge.py)"]
    NG["ngspice nativo (-b -r out.raw)<br/>+ decimação server-side"]
    EXT["LTspice / QSPICE CLI<br/>(opcional, env config, incl. Wine)"]
    BAD <--> PY
    PY --> NG
    PY -.-> EXT
  end

  NAV --> STUDIO
  SCH --> GEN --> ADP
  NETED --> ADP
  MOD --> ADP
  ADP --> WAV
  ADP -->|"Padrão offline / Mobile"| WAD
  ADP -.->|"Se /health online"| BAD
  STUDIO <--> IDB
  WAD -.->|"Cache opt-in"| SW
```

---

## 2. Mapa Exato de Arquivos (Novos e Modificados)

### 2.1 Arquivos novos a criar
```text
js/
  spice-studio.js                  # Controlador principal (window.SpiceStudio), layout, abas e persistência
  spice/
    spice-utils.js                 # Parser de sufixos SPICE (1M vs 1MEG), formatador SI, avaliador matemático seguro
    spice-raw-parser.js            # Parser .raw (ngspice binário/ASCII, multi-plot e suporte futuro LTspice)
    spice-templates.js             # Circuitos didáticos prontos (RC, RLC, retificador, amp-op, Buck) + modelos livres
    spice-engine-adapter.js        # Interface única, seleção Auto/WASM/Bridge, cancelamento e normalização
    spice-engine-wasm.js           # Wrapper do Web Worker, fila, timeout, download/cache opt-in do WASM
    spice-worker.js                # Web Worker carregando ngspice WASM single-thread + MEMFS
    spice-engine-bridge.js         # Cliente HTTP/binário para /spice/run, /spice/raw e /spice/cancel
    spice-netlist-editor.js        # Editor de netlist .cir/.sp, presets de análise/convergência e tradutor de erros
    spice-waveforms.js             # Waveform Viewer em Canvas 2D (Min-Max, Bode, cursores, FFT/THD, CSV/PNG)
    spice-symbols.js               # Catálogo paramétrico de símbolos, geometria de pinos e transformação afim
    spice-schematic.js             # Editor de esquemático 2D (grade, fios Manhattan, junção T, probes, undo/redo)
    spice-netlist-gen.js           # Union-Find (DSU), ERC, gerador de netlist, probeMap e correntes @r1[i]
    spice-models.js                # Gerenciador IndexedDB de .lib/.sub/.model, detecção de cifrado e compatibilidade
vendor/
  ngspice-wasm/                    # Artefatos estáticos WASM + loader ESM/classic (FORA do PRECACHE_ASSETS!)
server/
  spice_bridge.py                  # Módulo backend SPICE (sanitização, ngspice nativo, cache LRU, LTspice/QSPICE)
tests/
  spice/
    utils.test.mjs                 # Testes de unidades SPICE e avaliador de expressões
    raw-parser.test.mjs            # Testes de .raw binário real/complexo/ASCII/multi-plot
    netlist-gen.test.mjs           # Testes de Union-Find, rotação/flip, junção T, ERC e probeMap
```

### 2.2 Arquivos existentes a modificar (e onde exatamente)

| Arquivo | Mudança exata | Fase |
| :--- | :--- | :---: |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L10-L85) | `indexedDB.open("PaperDashDB", 8)` criando stores `"circuits"` e `"spice_models"` + métodos CRUD em `DB`. | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L254-L328) | Adicionar em `APP`: `spiceCircuitMemory: {}`, `spiceModelMemory: {}`, `_spiceStudioLoadPromise: null`. | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L93-L252) | Estender `PaperDashPlatform.setServerHealth()` / `getConfig()` para expor `tools.ngspice`, `tools.xyce`, `tools.ltspice`, `tools.qspice`, `tools.wine`. | F4 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L330-L397) | Adicionar entrada `{ id: "spice", label: "SPICE Studio", short: "SPICE", icon: "..." }` em `MODULES`. | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1896-L1930) | Em `renderNavigation()`, incluir `|| m.id === "spice"` na regra `enabled` (funciona sem paper aberto) e melhorar `#mobile-nav` para 12 abas (overflow / menu "Mais"). | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L2671-L2788) | Adicionar `loadSpiceStudioModule()` (reusando `loadScriptOnce`) e branch `if (APP.activeTab === "spice")` em `renderActiveModule()`. | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L3934-L3975) | Em `syncPdfLayout()`, adicionar `isSpiceTab`, classe `spice-studio-lock` e layout de altura cheia com suporte a Split View PDF. | F1 |
| [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1260-L1290), [L1410-L1445](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1410-L1445), [L1570-L1615](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1570-L1615), [L1759-L1785](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1759-L1785) | Migrar/exportar/importar/excluir circuitos vinculados a `paper:<paper_id>` (sem `.raw` pesados nem bibliotecas enormes por padrão). | F1 |
| [index.html](file:///home/gabriel/Desktop/PaperDash/index.html#L321-L324) | Nenhum `<script>` do SPICE no `<head>` nem no rodapé (lazy!). Ajustar apenas container/drawer mobile se usar menu "Mais". | F1 |
| [styles.css](file:///home/gabriel/Desktop/PaperDash/styles.css) | Adicionar `body.spice-studio-lock` (espelhando `body.md-studio-lock` nas linhas [3527-3545](file:///home/gabriel/Desktop/PaperDash/styles.css#L3527-L3545)) e estilos `.spice-*` compatíveis com modo claro/escuro e `vendor/tailwind.min.css` estático. | F1–F3 |
| [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js#L1-L137) | Incrementar `CACHE_NAME` (ex.: `"paperdash-pwa-v92"`). Adicionar apenas `js/spice-studio.js` (opcional) ou deixar cachear sob demanda. **Ignorar** `/vendor/ngspice-wasm/` no cache automático de boot; criar cache dedicado `"paperdash-spice-wasm-v1"` gerenciado pelo botão opt-in de download offline. | F1 |
| [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) | Importar `spice_bridge` (opcional via `try/except`), estender `build_health_payload()` e registrar rotas `/spice/*` tanto no branch `HAS_FASTAPI` quanto no fallback stdlib ([L983-L1130](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L983-L1130)). | F4 |
| [server/start_cpp_bridge.sh](file:///home/gabriel/Desktop/PaperDash/server/start_cpp_bridge.sh) / [start_cpp_bridge.bat](file:///home/gabriel/Desktop/PaperDash/server/start_cpp_bridge.bat) | Apenas checar/informar presença opcional de `ngspice` (sem impedir o servidor de subir se ausente). | F4 |
| [js/board-editor.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor.js) *(opcional)* | Suportar nó leve de referência `spice-circuit` (miniatura SVG + duplo clique abre o `SPICE Studio`). | F6 |

---

## 3. Contratos Centrais (Definir Antes de Escrever a Lógica)

### 3.1 Migração `IndexedDB`: `PaperDashDB` v7 → v8
Em [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L10-L37):
- Mudar `indexedDB.open("PaperDashDB", 8)`.
- Adicionar no `onupgradeneeded`:
  ```js
  if (!db.objectStoreNames.contains("circuits")) {
    const cs = db.createObjectStore("circuits", { keyPath: "circuit_id" });
    cs.createIndex("by_paper", "paper_ref", { unique: false });
    cs.createIndex("by_updated", "updated_at", { unique: false });
  }
  if (!db.objectStoreNames.contains("spice_models")) {
    const ms = db.createObjectStore("spice_models", { keyPath: "model_id" });
    ms.createIndex("by_name", "name", { unique: true });
  }
  ```
- Adicionar em `DB`:
  - `getAllCircuits()`, `getCircuit(id)`, `saveCircuit(rec)`, `deleteCircuit(id)`
  - `getAllSpiceModels()`, `getSpiceModel(id)`, `saveSpiceModel(rec)`, `deleteSpiceModel(id)`
- Preferências leves em `localStorage` (chave única `paperdash_spice_prefs_v1`):
  ```json
  {
    "engineMode": "auto",
    "bridgeUrl": "http://127.0.0.1:8765",
    "defaultGrid": 20,
    "showNetLabels": true,
    "showOpAnnotations": true,
    "wasmOfflineCached": false,
    "lastCircuitId": null
  }
  ```

### 3.2 Schema JSON do Circuito (`circuits` store)
```json
{
  "schema_version": "1.0",
  "circuit_id": "circ_rc_step",
  "title": "Filtro RC — Resposta ao Degrau",
  "paper_ref": "global",
  "updated_at": "2026-12-18T23:50:00.000Z",
  "mode": "netlist",
  "grid_size": 20,
  "components": [
    {
      "id": "V1",
      "kind": "vsource",
      "x": 120,
      "y": 200,
      "rot": 0,
      "flipX": false,
      "flipY": false,
      "value": "PULSE(0 5 0 1n 1n 5m 10m)",
      "model": "",
      "params": { "acMag": "", "acPhase": "", "rser": "" },
      "hidden": false
    }
  ],
  "wires": [
    { "id": "w_1", "points": [[120, 160], [120, 120], [220, 120]] }
  ],
  "labels": [
    { "id": "lbl_0", "kind": "ground", "name": "0", "x": 120, "y": 260, "rot": 0 },
    { "id": "lbl_out", "kind": "net", "name": "VOUT", "x": 340, "y": 120, "rot": 0 }
  ],
  "netlist": "* Filtro RC\nV1 in 0 PULSE(0 5 0 1n 1n 5m 10m)\nR1 in out 1k\nC1 out 0 1u\n.tran 10u 5m\n.end\n",
  "analyses": [
    { "id": "an_tran", "type": "tran", "enabled": true, "tstep": "10u", "tstop": "5m", "tstart": "0", "tmax": "", "uic": false },
    { "id": "an_ac", "type": "ac", "enabled": false, "sweep": "dec", "points": 100, "fstart": "1", "fstop": "1Meg" },
    { "id": "an_dc", "type": "dc", "enabled": false, "source": "V1", "start": "0", "stop": "5", "step": "0.1" },
    { "id": "an_op", "type": "op", "enabled": false }
  ],
  "step": { "enabled": false, "param": "R1", "mode": "list", "values": ["1k", "2.2k", "4.7k"] },
  "solverPreset": "analog_default",
  "directives": "",
  "modelIds": [],
  "probes": [
    { "id": "p_1", "expr": "V(out)", "pane": 0, "axis": "left", "color": "#4f46e5" }
  ],
  "thumbnailSvg": "",
  "savedSnapshot": null
}
```
> **Regra de ouro:** `savedSnapshot` (opcional, só criado se o usuário clicar em "Congelar resultado") é **decimado para no máximo 400 pontos por curva**. Resultados brutos de simulação (`.raw`) ficam apenas em RAM (ou no cache LRU temporário do bridge Python).

### 3.3 Schema JSON de Biblioteca de Modelos (`spice_models` store)
```json
{
  "model_id": "mdl_user_diode",
  "name": "diodos_basicos.lib",
  "format": "lib",
  "content": ".model D1N4148 D(Is=2.52n Rs=0.568 N=1.752 Cjo=4p M=0.4 tt=20n)\n",
  "dialect": "generic",
  "encrypted": false,
  "symbols": ["D1N4148"],
  "updated_at": "2026-12-18T23:50:00.000Z"
}
```

### 3.4 Interface Única `SpiceEngineAdapter` e Resultado Normalizado
```ts
// Contrato conceitual (implementado em JS puro em js/spice/spice-engine-adapter.js)
interface SpiceSimRequest {
  sessionId: string;
  engine: "auto" | "wasm" | "bridge-ngspice" | "bridge-ltspice" | "bridge-qspice";
  netlist: string;
  extraFiles?: Record<string, string>; // ex.: { "diodos.lib": "..." }
  options?: {
    timeoutMs?: number;          // padrão: 20000 (WASM), 60000 (Bridge)
    maxPoints?: number;          // padrão: 200000 (WASM), 2000000 (Bridge)
    ngbehavior?: "all" | "ltpsa" | "ps" | "none";
    saveCurrents?: boolean;
    stepSweep?: { param: string; values: string[] } | null;
  };
  onLog?: (line: string) => void;
  onProgress?: (info: { phase: string; pct?: number; detail?: string }) => void;
  signal?: AbortSignal;
}

interface SpicePlot {
  id: string;                    // ex.: "plot_0" (múltiplos plots para .step)
  title: string;
  plotName: string;              // ex.: "Transient Analysis", "AC Analysis"
  kind: "tran" | "ac" | "dc" | "op" | "noise" | "other";
  isComplex: boolean;
  stepLabel?: string;            // ex.: "R1=2.2k"
  xName: string;                 // ex.: "time", "frequency", "v-sweep"
  xUnit: string;                 // ex.: "s", "Hz", "V"
  xData: Float64Array;           // sempre real
  traces: Record<string, {
    name: string;                // normalizado em minúsculas p/ lookup, ex.: "v(out)"
    displayName: string;         // ex.: "V(out)"
    unit: string;                // "V" | "A" | "W" | "Hz" | ""
    data: Float64Array;          // se isComplex=false: len=N
    imag?: Float64Array;         // se isComplex=true: len=N (separado facilita FFT/dB/fase!)
  }>;
  opValues?: Record<string, number>; // usado quando kind === "op"
}

interface SpiceSimResult {
  ok: boolean;
  engineUsed: string;
  plots: SpicePlot[];
  log: string;
  warnings: string[];
  errors: Array<{ code: string; message: string; hint: string; raw: string }>;
  stats: { elapsedMs: number; totalPoints: number; truncated: boolean };
}
```
> Por que separar `data` (real) e `imag` (imaginário) em dois `Float64Array`? Facilita transferência zero-copy via `postMessage(..., transferList)` do Worker, evita stride complexo em todo loop do `<canvas>` e simplifica `db()` / `ph()` / *phase unwrap*.

### 3.5 Protocolo do Web Worker (`js/spice/spice-worker.js`)
- **UI → Worker:**
  - `{ type: "init", wasmBaseUrl: "./vendor/ngspice-wasm/" }`
  - `{ type: "run", sessionId, netlist, extraFiles, options }`
  - `{ type: "cancel", sessionId }` *(fallback imediato no main thread: `worker.terminate()` e recria)*
- **Worker → UI:**
  - `{ type: "ready", engineVersion, memoryMB }`
  - `{ type: "log", sessionId, stream: "stdout" | "stderr", text }`
  - `{ type: "progress", sessionId, phase, pct }`
  - `{ type: "result", sessionId, result }` *(com `ArrayBuffer`s dos `Float64Array` na `transferList`!)*
  - `{ type: "error", sessionId, error }`

### 3.6 Contrato HTTP do Bridge Local (`server/spice_bridge.py`)
1. `GET /health` (estende o payload atual em [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L142-L160)):
   ```json
   {
     "ok": true,
     "tools": {
       "g++": "...",
       "ngspice": "ngspice-43",
       "xyce": null,
       "wine": "wine-9.0",
       "ltspice": false,
       "qspice": false
     },
     "spice": {
       "available": true,
       "engines": ["ngspice"],
       "max_timeout_s": 120,
       "raw_cache_ttl_s": 900
     }
   }
   ```
2. `POST /spice/run`:
   - Entrada: `{ session_id, engine: "ngspice" | "ltspice" | "qspice", netlist, extra_files: {}, options: { timeout_s, ngbehavior, max_points_preview } }`
   - Saída (metadados leves + `run_id`, **nunca** um JSON gigante de 50 MB!):
     ```json
     {
       "ok": true,
       "run_id": "sp_9f2a1c",
       "engine_used": "ngspice",
       "elapsed_ms": 184.2,
       "log": "...",
       "warnings": [],
       "errors": [],
       "plots": [
         {
           "id": "plot_0",
           "plot_name": "Transient Analysis",
           "kind": "tran",
           "is_complex": false,
           "num_points": 482150,
           "x_name": "time",
           "x_unit": "s",
           "variables": [
             { "name": "v(out)", "unit": "V" },
             { "name": "i(v1)", "unit": "A" }
           ]
         }
       ]
     }
     ```
3. `GET /spice/raw?run_id=sp_9f2a1c&plot=plot_0&vars=time,v(out)&max_points=4000&x_min=&x_max=`:
   - Lê os arrays em cache LRU em memória, aplica **decimação Envelope Min–Max** no intervalo `[x_min, x_max]` solicitado (ou envia tudo se `num_points <= max_points`) e responde em **binário `application/octet-stream`** com um pequeno header JSON prefixado por `uint32` (tamanho do header) + `Float64Array`s contíguos.
   - Assim, dar zoom num transiente de **2 milhões de pontos** baixa apenas **~64 KB** por pan/zoom!
4. `POST /spice/cancel`: `{ session_id }` → encerra imediatamente o processo `ngspice`/Wine daquela sessão.

### 3.7 Regra de Backup, Importação e Exclusão por Paper
Em [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js):
- `buildPaperBackupPayload()` ([L1570-L1606](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1570-L1606)): incluir `payload.circuits` (array de circuitos onde `paper_ref === "paper:" + paperId`), **removendo** qualquer dado transitório e mantendo apenas `savedSnapshot` leve se existir. Adicionar `"circuitos SPICE"` em `extras`.
- Importação de backup ([L1410-L1435](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1410-L1435)): restaurar `parsed.circuits` reatribuindo `paper_ref = "paper:" + parsed.paper_id`.
- Migração de projeto em branco ([L1260-L1285](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1260-L1285)): atualizar `paper_ref` dos circuitos de `paper:${blankId}` para `paper:${parsed.paper_id}`.
- `confirmDeletePaper()` ([L1759-L1785](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1759-L1785)): excluir circuitos com `paper_ref === "paper:" + paperId` (ou oferecer opção de manter como `"global"` — padrão seguro: excluir apenas os vinculados ao paper, avisando no texto do modal se houver circuitos).

---

## 4. Fase 0 — Prova de Conceito e Empacotamento do `ngspice` WASM

> **Objetivo:** Antes de escrever UI, provar que `ngspice` WASM roda offline no PaperDash (PC + celular), **sem bundler** e **sem COOP/COEP**, medindo tamanho real, velocidade e RAM.  
> **Esforço:** 1–2 dias.

### Passo a passo
1. **Escolher e extrair os binários em `vendor/ngspice-wasm/` (build único fora do repo):**
   - **Opção A (mais rápida):** em uma pasta temporária *fora* do PaperDash, instalar `eecircuit-engine` (`npm init -y && npm install eecircuit-engine`), inspecionar `dist/` e verificar:
     - licença (`MIT` + copyright `ngspice` BSD — copiar `LICENSE` e `NOTICE` para `vendor/ngspice-wasm/`);
     - se exige `SharedArrayBuffer` (testar com `crossOriginIsolated === false`!);
     - se expõe arquivos `.js` + `.wasm` separáveis ou embutidos em base64 (preferir `.wasm` separado para streaming compilation `WebAssembly.instantiateStreaming()` e melhor compressão Brotli/gzip no GitHub Pages!).
   - **Opção B (mais limpa para Vanilla JS / menor tamanho):** compilar `ngspice` com Emscripten (`emcc`) com flags single-thread:
     - `-sUSE_PTHREADS=0` (elimina `SharedArrayBuffer` / COOP / COEP!)
     - `-sMODULARIZE=1 -sEXPORT_NAME=createNgspiceModule`
     - `-sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=268435456` (32 MB inicial, teto seguro de 256 MB para iOS Safari!)
     - `-sFORCE_FILESYSTEM=1` (habilita `MEMFS` para gravar `circuit.cir`, `.lib` e ler `out.raw` binário)
     - `-sINVOKE_RUN=0` + `callMain(["-b", "-r", "out.raw", "circuit.cir"])`
     - Opcionalmente desabilitar módulos não usados no mobile (ex.: CIDER/ADMS/X11/GUI) para derrubar bastante o tamanho do `.wasm`!
   - Caso use `eecircuit-engine` (ESM), se ele tiver imports de pacote bare, rodar **uma única vez** um `esbuild --bundle --format=esm --target=es2020` na pasta temporária e copiar **apenas os artefatos finais** para `vendor/ngspice-wasm/`. O PaperDash continua sem `node_modules/` nem build step!
2. **Testar com Worker nativo no navegador (página descartável `scratch/spice-poc.html`):**
   - Subir servidor HTTP estático simples (`python3 -m http.server 8080`, **sem** headers COOP/COEP — idêntico ao GitHub Pages!).
   - Rodar um netlist RC:
     ```spice
     RC PoC
     V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
     R1 in out 1k
     C1 out 0 1u
     .tran 10u 5m
     .end
     ```
   - Conferir `V(out)` em `t = 1ms` (`τ = R·C = 1ms` → deve ser ≈ `5 × (1 - e⁻¹) = 3.1606 V`!).
   - Testar `worker.terminate()` no meio de um transiente longo (ex.: `100s` com passo `10u`) e recriar o Worker para confirmar recuperação limpa.
   - Testar também no **navegador do celular/tablet** (via IP da LAN ou deploy de teste).
3. **Registrar métricas de Go/No-Go:**
   - Tamanho em disco (`.wasm` raw e gzipped).
   - Tempo de cold start (download + compilação WASM + primeiro `run`).
   - Consumo de RAM no DevTools / Safari.
   - Confirmar `window.crossOriginIsolated === false` funcionando 100%.

> **Critério de saída da Fase 0:** `ngspice` WASM executa `.tran`, `.ac`, `.dc` e `.op` no Worker sem COOP/COEP, retorna `3.1606 V` no RC e suporta cancelamento via `terminate()`.  
> **Plano B se `eecircuit-engine` falhar sem `SharedArrayBuffer` ou ficar grande demais no iOS:** ir direto para a Opção B (build `emcc` single-thread enxuto) ou inverter a ordem e entregar a **Fase 4 (`ngspice` nativo no bridge)** logo após o Waveform Viewer!

---

## 5. Fase 1 — Infraestrutura no PaperDash + Shell do `SPICE Studio`

> **Objetivo:** Integrar o módulo ao PaperDash seguindo 100% os padrões existentes, ainda sem engine completa.  
> **Esforço:** 1–2 dias.

### Passo 1.1 — Banco `PaperDashDB` v8 ([js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L10-L85))
1. Atualizar `indexedDB.open("PaperDashDB", 8)`.
2. Criar stores `"circuits"` e `"spice_models"` conforme seção 3.1.
3. Implementar métodos CRUD em `DB` (usando `this._tx(...)`) e fallbacks em memória `APP.spiceCircuitMemory = {}` e `APP.spiceModelMemory = {}`.

### Passo 1.2 — Aba `SPICE Studio` em `MODULES` e Lazy Loading ([js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js))
1. Adicionar em `MODULES` (logo após `"cpp"` ou `"markdown"` nas linhas [L385-L396](file:///home/gabriel/Desktop/PaperDash/js/app.js#L385-L396)):
   - `id: "spice"`, `label: "SPICE Studio"`, `short: "SPICE"`, ícone SVG vetorial consistente com o estilo `nav-icon-3d` (ex.: forma de onda / resistor estilizado).
2. Atualizar os **dois** loops de `renderNavigation()` ([L1903](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1903) e [L1920](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1920)):
   - Incluir `|| m.id === "spice"` na variável `enabled` (permite abrir o simulador mesmo sem nenhum PDF/JSON carregado!).
3. Criar `loadSpiceStudioModule()` seguindo o padrão de `loadPdfViewerModule()` ([L3836-L3859](file:///home/gabriel/Desktop/PaperDash/js/app.js#L3836-L3859)):
   - Carregar em paralelo/ordem segura via `loadScriptOnce()`:
     1. `spice-utils.js`, `spice-raw-parser.js`, `spice-templates.js`
     2. `spice-engine-wasm.js`, `spice-engine-bridge.js`, `spice-engine-adapter.js`
     3. `spice-netlist-editor.js`, `spice-waveforms.js`, `spice-models.js`
     4. `spice-symbols.js`, `spice-netlist-gen.js`, `spice-schematic.js` *(pode ser carregado num segundo nível lazy, apenas quando o usuário clicar na aba "Esquemático", acelerando ainda mais a Fase 2!)*
     5. `js/spice-studio.js`
   - Cachear a promise em `APP._spiceStudioLoadPromise` e zerar em caso de `.catch()` para permitir retry.
4. Em `renderActiveModule()` ([L2723-L2788](file:///home/gabriel/Desktop/PaperDash/js/app.js#L2723-L2788)), adicionar o bloco `if (APP.activeTab === "spice")` exibindo spinner enquanto `loadSpiceStudioModule()` resolve, depois chamando `window.SpiceStudio.renderWorkspace()`.

### Passo 1.3 — `syncPdfLayout()` e Lock de Viewport ([js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L3934-L3975) + [styles.css](file:///home/gabriel/Desktop/PaperDash/styles.css#L3527-L3545))
1. Em `syncPdfLayout()`:
   - `const isSpiceTab = APP.activeTab === "spice";`
   - `document.body.classList.toggle("spice-studio-lock", isSpiceTab);`
   - Quando `!showPdf && isSpiceTab`: dar `main.className = "flex-1 p-0 pb-16 md:pb-0 min-w-0 min-h-0 flex flex-col overflow-hidden"` (igual à Lousa/Markdown, ocupando 100% da altura útil).
   - Quando `showSplit && isSpiceTab`: chamar `window.SpiceStudio?.onLayoutResize?.()` para o `<canvas>` do esquemático e dos waveforms recalcularem `width/height * devicePixelRatio`!
2. Em `styles.css`: adicionar `body.spice-studio-lock`, `.spice-studio-shell`, painéis, resizers internos, scrollbar discreta e variantes `html.dark .spice-*`. Lembrar que classes Tailwind não usadas antes podem não existir em `vendor/tailwind.min.css`!

### Passo 1.4 — Ajuste da Navegação Mobile (`#mobile-nav`)
Em `renderNavigation()` ([js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L1914-L1930)), já existe `mobile.style.gridTemplateColumns = repeat(${visibleModules.length}, minmax(0, 1fr))`. Com 12 abas em 360 px, cada botão fica com ~29 px!
- **Solução recomendada (pequena e limpa):** no mobile (`< 768px`), se `visibleModules.length > 6`, renderizar os primeiros 5 módulos + botão `"Mais"` que abre um *bottom sheet* com os demais (mantendo a ordem do usuário e destaque se a aba ativa estiver no overflow!).
- Alternativa mais simples para não atrasar a Fase 1: tornar `#mobile-nav` `overflow-x-auto` com `min-w-[54px]` por botão e snap horizontal.

### Passo 1.5 — Service Worker e Cache Opt-in do WASM ([sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js))
1. Incrementar `CACHE_NAME` (ex.: `"paperdash-pwa-v92"`).
2. Adicionar constante separada `const SPICE_WASM_CACHE = "paperdash-spice-wasm-v1";`.
3. **Na ativação (`activate`):** preservar caches que comecem com `"paperdash-spice-wasm-"` para que uma atualização normal do PaperDash não obrigue o usuário a baixar novamente o WASM!
4. **No `fetch`:** se `url.pathname.includes("/vendor/ngspice-wasm/")`:
   - usar estratégia **Cache-First** olhando `SPICE_WASM_CACHE` (sem colocar no `PRECACHE_ASSETS`!);
   - somente gravar automaticamente se o usuário já tiver habilitado o cache offline (ou quando o helper `downloadWasmForOffline()` gravar explicitamente via `cache.put()`).
5. **No `SPICE Studio`:** criar botão discreto **"Motor Offline"** mostrando status: `Não baixado (~XX MB)` / `Baixando 45%` / `Pronto offline` + opção `Limpar cache WASM`.

### Passo 1.6 — Hooks de Backup, Migração e Exclusão
Aplicar as regras da seção 3.7 em `buildPaperBackupPayload()`, importação de backup, migração de `blankId` e `confirmDeletePaper()` em [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js).

> **Critério de saída da Fase 1:** Abrir o PaperDash no browser não baixa 1 byte de `vendor/ngspice-wasm/`. Ao clicar em `SPICE Studio`, o shell carrega sob demanda, funciona sem documento aberto, alterna tema claro/escuro, persiste circuitos vazios no `IndexedDB` e funciona em Split View com o PDF.

---

## 6. Fase 2 — MVP Funcional: Netlist + Engine WASM + Waveform Viewer Canvas

> **Objetivo:** Primeiro marco **100% útil no dia a dia** — escrever/colar netlists SPICE, simular offline no browser e explorar formas de onda com qualidade próxima à de ferramentas desktop.  
> **Esforço:** 5–8 dias.

### Passo 2.1 — `js/spice/spice-utils.js` (Fundação sem DOM)
Implementar funções puras e testáveis:
1. **`parseSpiceNumber(str)`** — suporta todos os sufixos SPICE (case-insensitive):
   - `T` (`1e12`), `G` (`1e9`), `MEG` (`1e6`), `K` (`1e3`), `MIL` (`25.4e-6`), `M` (`1e-3`!), `U` (`1e-6`), `N` (`1e-9`), `P` (`1e-12`), `F` (`1e-15`).
   - Ignorar sufixos de unidade após o multiplicador (`10uF` → `1e-5`, `4.7kOhm` → `4700`, `1MegHz` → `1e6`).
   - Helper `detectAmbiguousUnit(valueStr, kind)` — detecta armadilha clássica (ex.: resistor com `"1M"` ou `"10m"` em pull-up/carga → gerar aviso ERC `"1M em SPICE = 1 miliohm (0.001 Ω). Para megaohm use 1MEG."`).
2. **`formatSI(value, unit = "", digits = 3)`** — ex.: `0.00316` + `"V"` → `"3.16 mV"`, `15915` + `"Hz"` → `"15.9 kHz"`.
3. **`unwrapPhaseDeg(phasesDeg)`** — remove saltos de `±360°` para diagramas de Bode contínuos.
4. **Avaliador seguro de expressões de onda (`compileTraceExpr` / `evalTraceExpr`)**:
   - Tokenizador + **Shunting-Yard (RPN)** — **proibido usar `eval()` ou `new Function()`!**
   - Operadores: `+ - * / ^` e parênteses.
   - Funções: `abs`, `sqrt`, `sin`, `cos`, `log10`, `ln`, `db` (`20*log10(hypot(re,im))`), `mag`, `ph` (`atan2(im,re)*180/PI`), `re`, `im`.
   - Referências: `v(out)`, `v(a,b)` (atalho para `v(a) - v(b)`), `i(v1)`, `@r1[i]`, `p(r1)`.
   - Constantes: `pi`, `e`.
5. **`computeSignalStats(x, y, xMin, xMax)`** — integra numericamente por trapézio (essencial porque SPICE tem **passo de tempo variável**!):
   - Média real: `∫ y(t) dt / (xMax - xMin)` (não usar média aritmética simples!).
   - RMS real: `sqrt(∫ y(t)² dt / (xMax - xMin))`.
   - `min`, `max`, `pkPk`, `crossingFreq` (estimativa por cruzamento de nível médio).
6. **`computeFFT(x, y, xMin, xMax, nSamples = 4096)`**:
   - Reamostra `y(t)` (interpolação linear) em grade **uniforme** de `N` potência de 2 (256 a 16384).
   - Aplica janela **Hann** (com fator de correção de amplitude `2.0`).
   - Executa FFT radix-2 Cooley-Tukey iterativa em JS puro (~2 ms para 4096 pontos).
   - Calcula espectro unilateral (magnitude em dB e Vrms) e **THD** a partir da fundamental detectada (ou especificada pelo usuário).

### Passo 2.2 — `js/spice/spice-raw-parser.js`
Implementar parser robusto para `.raw`:
1. **`parseNgspiceRaw(arrayBuffer)`** (suporta múltiplos plots concatenados — ex.: `.step` ou `.tran` + `.op`):
   - Ler o header em bytes até encontrar `\nBinary:\n` (ou `\nValues:\n` para fallback ASCII).
   - Extrair: `Title`, `Plotname`, `Flags` (`real` / `complex`), `No. Variables` (`N`), `No. Points` (`M`).
   - Parsear as `N` linhas após `Variables:`: índice, nome (normalizado `toLowerCase()`), tipo/unidade (`voltage`, `current`, `time`, `frequency`, `power`).
   - **Se `Binary:` e `Flags: real`:** criar `DataView(buf, dataOffset)` e ler `M` passos × `N` variáveis em `getFloat64(pos, true)` (little-endian), distribuindo em arrays separados (`Float64Array(M)`) por variável.
   - **Se `Binary:` e `Flags: complex`:** ler `2 × Float64` por variável (parte real, parte imaginária), separando `xData` (apenas parte real da variável `0`, ex.: frequência) e `data`/`imag` para cada traço.
   - **Se `Values:` (ASCII):** parsear blocos indexados `0\tval\n\tval\n...` (números complexos vêm como `re,im`).
   - Validar bounds antes de alocar para evitar travamento com arquivo corrompido.
   - Reconstruir `kind` a partir de `Plotname` (`Transient`, `AC Analysis`, `DC transfer`, `Operating Point`, `Noise`).
   - Se `numPoints > maxPoints`, aplicar decimação envelope durante o copy ou truncar com flag `truncated: true`.
2. **`parseLtspiceRaw(arrayBuffer)`** *(deixar stub/contrato pronto aqui; implementação completa na Fase 5)*:
   - Atenção às diferenças críticas do LTspice: header em **UTF-16LE** (alinhamento de 2 bytes, terminador `\x0a\x00`), possível flag `forward`/`stepped`, e em arquivos binários `float64` para o eixo X (`time`) com **`float32` para os demais traços** (a menos que `.options numdgt=15` force double!).

### Passo 2.3 — `js/spice/spice-worker.js` e `js/spice/spice-engine-wasm.js`
1. Em `spice-worker.js`:
   - Instanciar o módulo `ngspice` WASM **uma única vez** (ou recriar limpo por execução se o estado interno do `ngspice` vazar variáveis entre runs — testar na Fase 0! Na prática, resetar ou recriar a instância a partir do `WebAssembly.Module` já compilado é rapidíssimo e elimina bugs de estado residual!).
   - Capturar `print` / `printErr` e encaminhar como `{ type: "log", stream, text }`.
   - Antes de rodar: gravar `extraFiles` no `MEMFS` (somente nomes sanitizados `^[A-Za-z0-9._-]+$`, sem `/`, sem `..`), gravar `circuit.cir`, garantir flag `-b -r out.raw` (ou executar o comando equivalente da API do `eecircuit-engine`).
   - Ler `out.raw` (ou arrays retornados pela API), parsear com `parseNgspiceRaw`, e enviar via `postMessage` usando **`transferList`** com os `.buffer` dos `Float64Array` (zero-copy!).
2. Em `spice-engine-wasm.js`:
   - Manter fila de 1 simulação ativa por vez.
   - Se o usuário clicar **Parar** (ou `timeoutMs` expirar): chamar `worker.terminate()`, rejeitar/finalizar a promise como cancelada, e subir um novo Worker em background na próxima execução.
   - Implementar `downloadOfflineWasm(onProgress)` e `getOfflineCacheStatus()` usando `caches.open("paperdash-spice-wasm-v1")` com streaming via `res.body.getReader()` para barra de progresso real.

### Passo 2.4 — `js/spice/spice-engine-adapter.js`
1. Implementar seleção automática de motor:
   - `"auto"`: tenta `bridge` se o health cacheado estiver online e `tools.ngspice` estiver presente (ou faz ping rápido com timeout de `400 ms` na primeira abertura); caso contrário usa `"wasm"`.
   - `"wasm"`: força Worker local.
   - `"bridge-ngspice"` / `"bridge-ltspice"` / `"bridge-qspice"`: força o backend selecionado (exibindo erro acionável se offline).
2. Expor também `runStepSweepInWasm(req)`: quando `.step` estiver habilitado e o motor for WASM sem suporte nativo conveniente, reexecutar substituindo o parâmetro `.param <nome>=<valor>` para cada item da lista (com progresso `Passo 2/5...` e concatenação em `result.plots[]`, cancelável a qualquer momento!).

### Passo 2.5 — `js/spice/spice-netlist-editor.js` + `spice-templates.js`
1. **Editor de texto `.cir`/`.sp`:**
   - `<textarea>` monoespaçada (`JetBrains Mono`) com numeração de linhas sincronizada + camada de destaque de sintaxe leve (comentários `*`, diretivas `.tran/.ac/.dc/.op/.model/.subckt/.param/.options/.include`, nomes de nós, números/sufixos — mesmo padrão visual usado em `markdown-studio.js` / `cpp-studio.js`).
   - Botão **Formatar / Comentários** e atalho `Ctrl/Cmd + Enter` para **Simular**.
2. **Construtor visual de análises (sem decorar sintaxe):**
   - Checkboxes/inputs para `.tran` (`tstep`, `tstop`, `tstart`, `tmax`, `uic`), `.ac` (`dec/oct/lin`, `points`, `fstart`, `fstop`), `.dc` (`source`, `start`, `stop`, `step`), `.op`.
   - Presets de convergência (**dropdown `.pd-select`**):
     - *Analógico padrão:* `.options method=trap reltol=1e-3`
     - *Chaveamento / Potência:* `.options method=gear maxord=2 reltol=3e-3 abstol=1e-9 chgtol=1e-13 gmin=1e-11`
     - *Alta precisão:* `.options method=trap reltol=1e-5 abstol=1e-12 vntol=1e-7`
   - As diretivas geradas aparecem como bloco sincronizado (ou preview clicável) que o usuário pode inspecionar/editar.
3. **Tradutor de erros amigável (`translateSpiceErrors(log)`):**
   - `Timestep too small` → sugerir preset *Chaveamento / Potência (`method=gear`)*, `t_rise`/`t_fall` maiores em pulsos, pequeno resistor série ou snubber RC.
   - `singular matrix` / `check node ...` → apontar nó exato, lembrar nó `0` (terra), capacitor flutuante ou loop de fontes de tensão/indutores.
   - `could not find library` / `unable to find definition of model` → botão direto para abrir o gerenciador de modelos `.lib`.
   - `no such function` / sintaxe LTspice → sugerir ativar `ngbehavior=ltpsa`.
4. **Templates didáticos livres (`spice-templates.js`):**
   - Divisor resistivo (`.op`), Filtro RC degrau (`.tran`), Filtro RC Bode (`.ac`), Filtro RLC sub/crítico/superamortecido (`.tran` + `.step`), Retificador ponte completa com diodo genérico, Amp-Op inversor (subcircuito ideal), Conversor Buck com chave `SW` + diodo Schottky genérico + snubber.

### Passo 2.6 — `js/spice/spice-waveforms.js` (Waveform Viewer em Canvas 2D)
Projetado desde o início para **500k+ pontos a 60 FPS**:
1. **Arquitetura de 3 camadas `<canvas>` empilhadas (com `ResizeObserver` + `devicePixelRatio`):**
   - *Camada 0 (fundo/grade):* redraw só quando range X/Y, tema ou tamanho mudam.
   - *Camada 1 (traços):* redraw só quando zoom/pan/visibilidade/expressões mudam.
   - *Camada 2 (overlay):* redraw em `pointermove` (crosshair, caixa de zoom, cursores A e B, tooltips).
2. **Decimação Envelope Min–Max por pixel** (para não perder spikes de chaveamento!):
   ```js
   // Para cada coluna px de 0 até plotWidthPx - 1:
   // Encontra índices [i0, i1) correspondentes à faixa [xStart, xEnd] daquela coluna
   // Calcula minY e maxY no bloco (plus primeiro/último ponto para continuidade visual)
   // Desenha segmento vertical (px, toY(maxY)) -> (px, toY(minY)) e liga último -> próximo primeiro
   ```
   - Complexidade `O(N)` numa única passada linear (ou `O(log N + visíveis)` com busca binária de `iMin`/`iMax` no `xData` ordenado!).
   - Resultado: **mesmo com 1.000.000 de pontos**, o `<canvas>` emite no máximo `~4 × plotWidth` vértices!
3. **Recursos interativos:**
   - **Múltiplos painéis (*panes* empilhados)** — adicionar/remover painel, mover traço entre painéis (ex.: `V(out)` em cima, `I(L1)` embaixo).
   - **Zoom & Pan:** scroll = zoom horizontal; `Shift+scroll` = vertical; arraste retângulo = zoom na caixa; duplo clique = *Auto-fit*; gestos touch (pinch = zoom, 1 dedo = pan quando fora do modo caixa).
   - **Modo AC / Bode:** eixo X logarítmico com grid em décadas (`1`, `10`, `100`, `1k`…), **duplo eixo Y** automático: Magnitude (`dB`, traço sólido) à esquerda + Fase *unwrapped* (`°`, traço tracejado) à direita.
   - **Cursores A e B:** arrastáveis no gráfico (desktop e touch); card fixo mostra `A(x, y)`, `B(x, y)`, `Δx`, `Δy`, `1/Δx (Hz)` e inclinação `Δy/Δx`.
   - **Barra de expressões e ondas:** campo `+ Traço / Expressão` com autocomplete dos nomes disponíveis (`v(out)`, `i(v1)`, `@r1[i]`), suporte a `v(a)-v(b)`, `v(out)*@r1[i]`, `db(...)`, `ph(...)`.
   - **Painel de Métricas:** RMS, média, mín, máx, pico-a-pico da região **visível no zoom** (ou entre cursores A e B!).
   - **Aba FFT / THD:** botão rápido que roda `computeFFT` no traço selecionado (com faixa selecionada), plota espectro dB vs Hz e mostra `THD (%)` + frequência fundamental.
   - **Exportação:**
     - **CSV** (RFC 4180, opcional respeitar zoom atual);
     - **PNG** (compõe camadas 0+1+2 + legenda + fundo de acordo com o tema em um `<canvas>` temporário);
     - **Congelar snapshot** (salva ≤400 pontos/traço em `circuit.savedSnapshot` para abrir instantaneamente sem resimular).
   - **Modo Bridge (Fase 4):** quando um traço tiver `numPoints > maxPointsInRam`, chamar `engine.fetchWindow(runId, plotId, vars, xMin, xMax, widthPx * 2)` com *debounce* de `60 ms` durante pan/zoom.

### Passo 2.7 — Layout do `js/spice-studio.js` (MVP)
- **Barra superior compacta:** seletor/título de circuito, `+ Novo`, `Exemplos`, seletor de **Motor** (`Auto` / `WASM` / `Bridge`), indicador de status do motor, botão **Simular (`Ctrl+Enter`)** / **Parar**, botão **Motor Offline**, **Exportar**.
- **Corpo principal responsivo:**
  - Desktop largo (`>= 1024px`, sem Split View PDF): esquerda = `Esquemático / Netlist / Modelos` (tabs internas); direita = `Waveforms / Log & Métricas` (divisor arrastável).
  - Tablet/Split View PDF (`< 1024px`): empilha verticalmente com barra de redimensionamento ou tabs `Editor | Gráfico | Log` no mobile (`< 640px`).
- **Aba `.op`:** tabela limpa `Nó / Ramo | Valor SI | Valor Exato`, com filtro de busca.

### Passo 2.8 — Testes de Aceitação da Fase 2
- Criar `tests/spice/utils.test.mjs` e `tests/spice/raw-parser.test.mjs` (`node --test tests/spice/*.test.mjs` — zero dependência externa!).
- Validar numericamente no `SPICE Studio`:
  1. Divisor `10V`, `1k` / `1k` → `.op` dá `5.000 V` e `I(V1) = -5.00 mA`.
  2. RC `1k`, `1uF`, degrau `5V` → em `t = 1ms`, `V(out) ≈ 3.1606 V` (erro `< 0.5%`).
  3. RC `1k`, `1uF` em `.ac` → `-3.01 dB` e `-45°` em `fc = 1/(2πRC) ≈ 159.15 Hz`.
  4. RLC série subamortecido → overshoot bate com fórmula analítica `exp(-πζ/sqrt(1-ζ²))`.
  5. Waveform de 200k pontos faz pan/zoom fluido sem perder spike de `100 ns` e cancela execução longa via `Parar`.

> **Ponto de parada seguro #1:** Ao concluir a Fase 2, o PaperDash já possui um laboratório SPICE offline completo, rápido e útil com PDF em Split View — mesmo sem o editor visual de esquemático!

---

## 7. Fase 3 — Editor de Esquemático 2D + Extração de Netlist (Union-Find + ERC)

> **Objetivo:** Experência visual estilo LTspice / KiCad+ngspice (posicionar peças, rotacionar, ligar fios ortogonais com junções T, clicar no fio para sondar).  
> **Esforço:** 7–12 dias.

### Passo 3.1 — `js/spice/spice-symbols.js` (Catálogo Paramétrico + Matemática de Pinos)
Definir cada componente em uma grade normalizada (`GRID = 20px` — todos os pinos **obrigatoriamente** em múltiplos inteiros de `GRID`!):

```js
// Transformação afim única — usada TANTO para desenhar quanto para extrair o netlist!
function pinToWorld(comp, pin) {
  let x = pin.x;
  let y = pin.y;
  if (comp.flipX) x = -x;
  if (comp.flipY) y = -y;
  const r = ((comp.rot || 0) % 360 + 360) % 360;
  let rx = x, ry = y;
  if (r === 90)  { rx = -y; ry =  x; }
  if (r === 180) { rx = -x; ry = -y; }
  if (r === 270) { rx =  y; ry = -x; }
  return { x: comp.x + rx, y: comp.y + ry };
}
```
**Catálogo inicial (com ordem exata de pinos do SPICE!):**

| `kind` | Prefixo | Pinos (ordem SPICE!) | Campos editáveis | Observação de corrente |
| :--- | :---: | :--- | :--- | :--- |
| `resistor` | `R` | `[1, 2]` (ex.: `(0,-40)` e `(0,+40)`) | `value` (ex.: `1k`), `tc`, `rtemp` | `@r1[i]` (com `.save`) ou `V_sense` |
| `capacitor` | `C` | `[1, 2]` | `value` (`1u`), `ic` | `@c1[i]` |
| `inductor` | `L` | `[1, 2]` | `value` (`100u`), `ic`, `rser` | `I(L1)` nativo! |
| `vsource` | `V` | `[+, -]` | modo (`DC`/`AC`/`PULSE`/`SINE`/`PWL`) | `I(V1)` nativo! |
| `isource` | `I` | `[+, -]` (corrente sai do `+` p/ `-` via circuito externo; **no SPICE flui do nó 1 ao nó 2 por dentro**) | modo (`DC`/`AC`/`PULSE`/`SINE`/`PWL`) | Valor da própria fonte |
| `diode` | `D` | `[A, K]` (ânodo, cátodo) | `model` (padrão genérico `D_IDEAL` / `D1N4148`) | `@d1[id]` |
| `zener` | `D` | `[A, K]` | `model` / `bv` | `@d1[id]` |
| `bjt_npn` / `bjt_pnp` | `Q` | `[C, B, E]` (**ordem SPICE!**) | `model` | `@q1[ic]`, `@q1[ib]` |
| `mos_n` / `mos_p` | `M` | `[D, G, S]` *(bulk `B` amarrado ao `S` por padrão, ou pino 4 opcional!)* | `model`, `W`, `L` | `@m1[id]` |
| `sw_v` | `S` | `[n+, n-, nc+, nc-]` (chave controlada por tensão) | `Vt`, `Vh`, `Ron`, `Roff` | `@s1[i]` |
| `e_src` / `g_src` | `E`/`G` | `[n+, n-, nc+, nc-]` (VCVS / VCCS) | `gain` | `I(E1)` |
| `opamp_ideal` | `X` | `[in+, in-, out]` *(ou 5 pinos com `V+`, `V-`)* | `subckt` (`PD_OPAMP_IDEAL` ou modelo do usuário) | Pino/ramo |
| `transformer` | `K` | 2 indutores acoplados `L1`, `L2` (4 pinos) | `L1`, `L2`, `k` (ex.: `0.99`) | `I(L1)`, `I(L2)` |
| `ground` | — | `[0]` | — | Sempre mapeia para nó **`0`** |
| `net_label` | — | `[0]` | `name` (ex.: `VOUT`, `VCC`) | Funde nets de mesmo nome |

- **Design visual:** cada símbolo exporta `svgBody` limpo em traço fino (`stroke="currentColor"`, `stroke-width="2"`) que se adapta automaticamente ao tema claro e escuro; textos de `refDes` (`R1`) e `value` (`1k`) **não ficam de cabeça para baixo** ao rotacionar 180°/270° (compensar posição/orientação do label!).

### Passo 3.2 — `js/spice/spice-schematic.js` (Canvas de Esquemático)
Reaproveitar os *conceitos* de [board-cad.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-cad.js) (Ortho, snap em grade) e Pointer Events de [board-editor.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor.js), mas em código limpo e dedicado (SVG ou Canvas 2D — **SVG com camada `<g>` por tipo é ótimo para esquemáticos até ~1.000 componentes**, pois dá hit-testing nítido e exportação SVG trivial para a miniatura da Lousa!).

Funcionalidades em ordem incremental:
1. **Viewport:** pan (botão do meio / `Space+arraste` / 2 dedos), zoom na posição do cursor (`0.25x`–`4x`), grade pontilhada em `GRID = 20px` (ocultada em zoom muito baixo).
2. **Posicionamento & Edição:**
   - Adicionar componente da paleta lateral ou barra/menu radial touch.
   - `R` rotaciona +90° (antes *e* durante o posicionamento/arraste!), `H`/`Shift+E` espelha horizontal, `V` espelha vertical.
   - Duplo clique (ou popover inline) edita `refDes`, `value` e parâmetros (`PULSE`, `SINE`, `AC`, `model`).
   - Referência automática incremental (`R1`, `R2`, `C1`… reutilizando lacunas se desejado ou sempre maior+1).
3. **Fiação Ortogonal (Manhattan) e Junções T:**
   - Ferramenta **Fio (`W` / `F3`)**: clique em qualquer pino, fio existente ou grade livre → cria segmentos estritamente horizontais/verticais (tecla `Tab` alterna cotovelo `HV` ↔ `VH`).
   - **Snap magnético** para pinos e vértices dentro de `hitRadius = 12 / zoom` px (maior no touch: `20 / zoom` px!).
   - **Regra de junção T:** quando um novo fio termina no interior de um segmento existente (colinear, distância `< 1e-3`), dividir automaticamente aquele segmento no ponto `(x, y)` e renderizar **bolinha sólida de junção** (`dot`) quando o grau do vértice for `>= 3`!
   - **Cruzamento sem conexão:** fios perpendiculares que apenas se cruzam no interior **NÃO** geram junção nem bolinha (e podem exibir leve lacuna ou cruzamento limpo).
   - **Normalização após toda edição (`normalizeWires()`):** remover segmentos de comprimento zero, fundir segmentos colineares contíguos sem nó de grau ≥ 3 nem pino/label no meio, e recalcular lista de pontos de junção visual.
4. **Seleção, Mover, Copiar/Colar, Undo/Redo:**
   - Seleção por clique ou *marquee box*.
   - Mover componente preserva fios ligados (estica segmento final ortogonal) ou move o conjunto selecionado mantendo geometria interna.
   - Pilha `undoStack` / `redoStack` (limite de 50 snapshots JSON leves do estado `{ components, wires, labels }`).
5. **Painel de Atalhos Desktop + Toolbar Touch:**
   - Atalhos: `R` (rotacionar), `W` (fio), `G` (GND), `L` (label/indutor — usar `N` para Net Label e `L` para indutor!), `C` (capacitor), `D` (diodo), `V` (fonte V), `S` (rodar simulação ou `Ctrl+Enter`), `P` (sonda), `Esc` (ferramenta seleção), `Delete`/`Backspace`, `Ctrl+Z`/`Ctrl+Y`.
   - Toolbar inferior/flutuante compacta para tablet/touch com botões grandes (`Sel`, `Fio`, `Mover`, `Rot 90°`, `Espelhar`, `Sonda`, `Excluir`).

### Passo 3.3 — `js/spice/spice-netlist-gen.js` (Extrator Union-Find + ERC)
Algoritmo exato (100% puro, testado em Node!):

1. **Coleta de âncoras:**
   - Para cada componente `comp` e cada pino `pin`: calcular `pos = pinToWorld(comp, pin)` e registrar ponto quantizado `key = "${Math.round(x)},${Math.round(y)}"`.
   - Para cada `wire`, percorrer segmentos `A→B`; registrar vértices `A`, `B` e também testar se algum pino, label ou extremidade de outro fio **cai sobre o interior do segmento `AB`** (distância perpendicular `< 0.5px` e projeção dentro de `(0, 1)`).
2. **Union-Find (DSU) sobre pontos quantizados e labels:**
   - Unir `A` e `B` de cada segmento de fio.
   - Unir qualquer ponto `P` que caia no interior de `AB` ao segmento `AB`.
   - Unir todos os `labels` de `kind === "net"` com o mesmo `name.toUpperCase()` (case-insensitive em SPICE!).
   - Unir todos os `labels` de `kind === "ground"` (e labels com nome `"0"` ou `"GND"`?) — padronizar: `kind === "ground"` sempre marca a raiz como **nó `0`**.
3. **Nomeação determinística dos nós:**
   - Raiz com `ground` → `"0"`.
   - Raiz com `net_label` → nome sanitizado do label (se houver 2 labels com nomes distintos no mesmo fio, emitir aviso ERC `"Conflito de rótulos: V1 e V2 no mesmo nó"` e escolher um deterministicamente).
   - Demais raízes → `"N001"`, `"N002"`, ... ordenadas pela menor coordenada `(y, x)` para o netlist não mudar de nome aleatoriamente a cada exportação!
4. **Checks ERC (Electrical Rules Check) antes de rodar:**
   - **Erro bloqueante:** ausência de nó `"0"` (terra); referência duplicada (`R1` e `R1`); componente sem valor obrigatório; nó curto-circuitando fonte de tensão ideal (`V1` com `+` e `-` no mesmo nó).
   - **Aviso não-bloqueante:** pino flutuante (nenhuma conexão); nó de grau 1 (conectado a um único pino); sufixo ambíguo (`1M` em resistor / `1m` em resistor grande); loop fechado apenas de fontes de tensão / indutores sem `rser`; modelo/subcircuito referenciado mas não encontrado em `spice_models` nem nos modelos internos.
5. **Emissão do Netlist + `probeMap`:**
   - Emitir título (`* <circuit.title>`), `.include` / `.model` necessários (injetando bibliotecas internas usadas, como `PD_OPAMP_IDEAL`, `D_IDEAL`, `D1N4148` genérico), lista de componentes ordenada por tipo (`V, I, R, C, L, D, Q, M, S, E, G, K, X`).
   - **Armadilha de correntes no `ngspice`:** emitir automaticamente `.save all` + `@r1[i] @c1[i] @d1[id] ...` (para os componentes sondados ou quando `saveCurrents` estiver ativo — evitar salvar correntes internas de 500 dispositivos quando o usuário não pediu, para economizar RAM!). Lembrar que fontes `V` e indutores `L` já expõem `I(V1)` / `I(L1)` nativamente.
   - Emitir `.options` (do `solverPreset`), diretivas extras, análise(s) habilitada(s) e `.end`.
   - Devolver `{ netlist, ercErrors, ercWarnings, netMap, probeMap }`:
     - `probeMap.wires[wireId]` → `"v(n001)"`
     - `probeMap.components[compId]` → `{ currentExpr: "@r1[i]" | "i(v1)" | "i(l1)", powerExpr: "(v(n001)-v(n002))*@r1[i]" }`
6. **Sondas clicáveis (*Probing*) e Back-Annotation `.op`:**
   - No modo Sonda (ou após rodar simulação):
     - Hover em fio mostra tooltip `V(out)` e destaca todos os fios daquela mesma net!
     - Clique em fio adiciona/remove `V(out)` no Waveform Viewer.
     - Clique em componente adiciona sua corrente (`I(L1)` / `@r1[i]`).
     - `Alt+Clique` (ou toggle `P` na barra touch) em componente adiciona potência instantânea `(V(a)-V(b))*I(comp)`.
   - Após `.op`, renderizar badges discretos ao lado de cada nó/fio com o valor DC (`5.00 V`, `0 V`, etc.), com toggle ligar/desligar.

### Passo 3.4 — Testes Unitários Obrigatórios (`tests/spice/netlist-gen.test.mjs`)
Testar com `node --test`:
- Rotação 0°/90°/180°/270° e `flipX`/`flipY` para R, D, NPN (`C B E`), NMOS (`D G S`).
- Junção T no meio de um segmento (deve unir as 3 pontas no mesmo nó).
- Cruzamento de dois fios sem junção (devem permanecer em **nós distintos**!).
- Fusão por `net_label` com caixas diferentes (`vout` e `VOUT` → mesmo nó).
- Conflito de dois labels diferentes no mesmo fio → gera aviso ERC.
- Falta de terra → gera erro ERC bloqueante.
- Curto-circuito em fonte de tensão → gera erro ERC bloqueante.
- Resistor com valor `1M` → gera aviso ERC (`1M = 1e-3`).
- `probeMap` retorna `i(l1)` / `i(v1)` / `@r1[i]` corretamente.

> **Ponto de parada seguro #2:** Ao concluir a Fase 3, o PaperDash tem um simulador SPICE visual offline completo (esquemático + netlist + waveform viewer + Split View com PDF), funcionando em PC, tablet e celular sem instalar nada!

---

## 8. Fase 4 — Bridge Local Python (`ngspice` Nativo + Modelos `.lib` + `.step` + Segurança)

> **Objetivo:** Destravar velocidade nativa, arquivos `.raw` de milhões de pontos, bibliotecas `.lib` grandes e compatibilidade total com `ngspice` desktop usando o mesmo padrão do `C/C++ Studio`.  
> **Esforço:** 4–6 dias.

### Passo 4.1 — Criar `server/spice_bridge.py` (plugável em `server/cpp_bridge.py`)
Manter [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) enxuto e limpo:
1. Em `spice_bridge.py`, encapsular:
   - `detect_spice_tools()` → verifica `shutil.which("ngspice")`, `shutil.which("xyce")`, `shutil.which("wine")`, e flags de ambiente `SPICE_LTSPICE_CMD` / `SPICE_QSPICE_CMD`.
   - `sanitize_spice_netlist(netlist, extra_files)` (ver Passo 4.2).
   - `run_spice_job(req)` → executa `ngspice -b -r out.raw -o out.log circuit.cir` com `shell=False`, `cwd=tmpdir`, `timeout` (capado em `120s`), registro em `_ACTIVE_SPICE_PROCS[session_id]` para cancelamento via `/spice/cancel`.
   - Parser `.raw` Python (usando `struct` / `array` da stdlib — **zero dependência obrigatória extra além do Python 3!** — sem exigir `numpy`).
   - Cache LRU em memória (`_RAW_CACHE`, máximo 8 runs ou 256 MB, TTL 15 min — mesmo princípio de [Planos/Bloco_Exportar_Executavel.md](file:///home/gabriel/Desktop/PaperDash/Planos/Bloco_Exportar_Executavel.md#L90)).
   - Decimação **Min–Max Envelope** server-side para `GET /spice/raw` retornando header JSON (prefixed `uint32 LE`) + `Float64` contíguos.
2. Em [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py):
   - Importar `spice_bridge` dentro de `try/except ImportError`.
   - Incluir `tools.ngspice`, `tools.xyce`, `tools.wine` e campo `spice` em `build_health_payload()` ([L142-L160](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L142-L160)).
   - Expor `/spice/run`, `/spice/raw`, `/spice/cancel` **tanto** no bloco `if HAS_FASTAPI:` ([L861-L922](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L861-L922)) **quanto** no servidor fallback stdlib ([L1074-L1130](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L1074-L1130))!
   - Atualizar `server/start_cpp_bridge.sh` e `start_cpp_bridge.bat` com aviso informativo opcional caso `ngspice` não esteja no `PATH`.

### Passo 4.2 — Hardening de Segurança Obrigatório
Como o `cpp_bridge.py` aceita `allow_origins=["*"]` em `127.0.0.1:8765`:
1. **Bloquear escape de comandos no `ngspice`:**
   - Rejeitar ou remover linhas perigosas dentro de blocos `.control` … `.endc`: `shell`, `!`, `system`, `cd`, `oscompiled`, `source` com path absoluto, `wrdata`/`write` apontando fora de `tmpdir` ou contendo `..`.
   - Executar `ngspice` **sem** `.control` arbitrário quando o usuário não estiver no modo avançado explícito, ou validar por allowlist de comandos seguros (`run`, `tran`, `ac`, `dc`, `op`, `alter`, `alterparam`, `reset`, `let`, `print`, `write out.raw`, `set`, `meas`, `fourier`, `fft`, `quit`).
2. **Sanitizar `.include` / `.lib`:**
   - Bloquear caminhos absolutos (`/etc/...`, `C:\...`) e traversal (`..`).
   - Permitir apenas arquivos presentes em `extra_files` (nomes `^[A-Za-z0-9._-]+$`) gravados dentro do `tmpdir` isolado da sessão.
3. **Limites de recursos:**
   - Tamanho máximo de netlist + `extra_files` (ex.: 10 MB).
   - Tamanho máximo do `.raw` gerado (ex.: 500 MB — matar processo se ultrapassar).
   - Timeout individual (padrão `30s`, teto `120s`).
   - Sempre limpar `tmpdir` no `finally` (os arrays necessários já foram lidos para `_RAW_CACHE`).
4. **Caminhos de ferramentas externas:** jamais aceitar `executablePath` vindo do cliente HTTP — apenas de variáveis de ambiente do próprio usuário no servidor!

### Passo 4.3 — `js/spice/spice-engine-bridge.js`
- Implementar `checkAvailability(url)` (lê `/health`, atualiza `PaperDashPlatform.setServerHealth(data)`).
- Implementar `simulate(req)`: chama `POST /spice/run` e em seguida solicita os traços iniciais via `GET /spice/raw?...&max_points=4000`.
- Implementar `fetchWindow({ runId, plotId, vars, xMin, xMax, maxPoints })` para pan/zoom progressivo em simulações enormes!
- Decodificar resposta binária:
  ```js
  const dv = new DataView(buf);
  const metaLen = dv.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, metaLen)));
  // Offset alinhado a 8 bytes (o servidor faz padding de zeros até múltiplo de 8!)
  let offset = 4 + metaLen;
  offset = Math.ceil(offset / 8) * 8;
  // Cada série vêm como Float64Array(meta.count)
  ```
- **Atenção ao alinhamento de 8 bytes:** sem esse padding no servidor, `new Float64Array(buf, offset, n)` lança `RangeError: start offset must be a multiple of 8`!

### Passo 4.4 — `js/spice/spice-models.js` (Bibliotecas `.lib` / `.sub` / `.model`)
- Upload de arquivos `.lib`, `.sub`, `.mod`, `.cir`, `.txt` para o `IndexedDB` (`spice_models`).
- Parser simples para listar automaticamente os nomes encontrados (`^\s*\.model\s+(\S+)` e `^\s*\.subckt\s+(\S+)`) e permitir associar facilmente a um diodo/BJT/MOSFET/OpAmp no esquemático.
- **Detector de modelo criptografado:** procurar cabeçalhos típicos (`$ENCRYPTED`, `* LTspice Encrypted`, `**ENCRYPTED`, blocos hex/base64 longos após `ENCRYPTED`) → marcar `encrypted: true` e exibir badge claro: *"Modelo cifrado: incompatível com `ngspice`; requer motor original (LTspice/PSpice) via Bridge Local."*
- Toggle `Compatibilidade` (`ngbehavior=ltpsa` / `ps` / `all`) repassado via `.spiceinit` temporário no `tmpdir` (Bridge) ou via `MEMFS` (WASM, se suportado pelo build).

### Passo 4.5 — Suporte Completo a `.step` / Varredura Paramétrica
- No **Bridge (`ngspice` nativo)**: gerar script seguro de loop ou `.control` com `alterparam` + `reset` + `run` gravando múltiplos plots no `.raw` (cada passo rotulado com `stepLabel`, ex.: `R1=2.2k`).
- No **WASM**: usar o loop de `spice-engine-adapter.js` (`runStepSweepInWasm`).
- No **Waveform Viewer**: legenda agrupada com seletor de passo (*mostrar todos*, *destacar passo k*, *paleta gradiente*).

---

## 9. Fase 5 — Adapter Opcional para `LTspice` e `QSPICE` (Desktop / Wine)

> **Objetivo:** Para quem já tem **LTspice** ou **QSPICE** instalados no PC (especialmente eletrônica de potência com modelos proprietários e velocidade nativa). **100% opcional.**  
> **Esforço:** 4–6 dias.

### Passo 5.1 — Configuração Segura via Ambiente no Host
No computador do usuário (nunca via UI/HTTP arbitrário):
- Linux (com Wine):
  - `export SPICE_WINE_PREFIX="$HOME/.wine"`
  - `export SPICE_LTSPICE_CMD="$HOME/.wine/drive_c/Program Files/ADI/LTspice/LTspice.exe"`
  - `export SPICE_QSPICE_CMD="$HOME/.wine/drive_c/Program Files/QSPICE/QSPICE64.exe"`
  - `export SPICE_QUX_CMD="$HOME/.wine/drive_c/Program Files/QSPICE/QUX.exe"`
- Windows: caminhos nativos dos executáveis.
- Executar com `WINEDLLOVERRIDES="winemenubuilder.exe=d" WINEDEBUG="-all"` no Linux para evitar popups e overhead do Wine.

### Passo 5.2 — Driver LTspice Batch
1. Gravar `circuit.cir` (incluindo `.options plotwinsize=0` por padrão para desabilitar compressão com perdas do LTspice quando se quer alta precisão!).
2. Executar `[wine, ltspice_exe, "-Run", "-b", "circuit.cir"]` (ou sem `wine` no Windows).
3. Ler `circuit.raw`:
   - **Detectar encoding do header pelos primeiros bytes (BOM/null byte no byte 1):** se `raw[1] == 0x00`, o header está em **UTF-16LE** — decodificar em pares de 2 bytes até encontrar `\n\x00B\x00i\x00n\x00a\x00r\x00y\x00:\x00\n\x00` (atenção para não usar `f.readline()` ingênuo!).
   - Ler `Flags:` (`real`/`complex`, `forward`, `stepped`) e `Offset:` (se existir, somar ao eixo `time`).
   - **Diferença crucial:** no LTspice binário padrão, o eixo `0` (`time`) é `float64` (8 bytes) e os demais traços são `float32` (4 bytes), exceto se `numdgt > 6` / `double` estiver indicado ou se for `complex` (16 bytes). Ou usar a biblioteca Python opcional `spicelib` (`RawRead`), caso instalada, mantendo fallback claro se ausente!
   - Converter tudo para o mesmo cache `_RAW_CACHE` do `spice_bridge.py` (`Float64`).

### Passo 5.3 — Driver QSPICE Batch
1. Executar `QSPICE64.exe` no `circuit.cir` (gera `circuit.qraw`).
2. Para evitar manter parser proprietário frágil de `.qraw`, invocar o utilitário oficial `QUX.exe -Export <expr1,expr2> [Npoints] CSV` (ou ASCII) para extrair apenas as curvas pedidas em CSV e carregar no `_RAW_CACHE`.
3. Se `QUX.exe` não estiver configurado/compatível na versão do Wine, retornar erro claro sugerindo `ngspice` ou `LTspice`.

### Passo 5.4 — Fallback Gracioso e Nota sobre PSIM
- Se o usuário abrir um circuito configurado para `bridge-ltspice` no celular (ou com bridge desligado), exibir toast/banner com botão 1-clique: **"Alternar para WASM Offline (ngspice)"**.
- **Altair PSIM:** documentar no modal de configuração do motor que não há automação padrão devido à licença comercial/FlexNet e dependência GUI Windows.

---

## 10. Fase 6 — Integração com o PaperDash e Diferenciais Avançados (Opcional)

### Passo 6.1 — Card Leve na Lousa (`spice-circuit`)
- Adicionar tipo de nó `"spice-circuit"` em `BoardEditor` com dimensões iniciais `280×190`:
  - armazena **apenas** `{ type: "spice-circuit", circuitId, title, thumbnailSvg, summaryMetrics }` — **sem** engine nem waveforms no `IndexedDB` da lousa;
  - duplo clique chama `switchTab("spice")` e abre o `circuitId` correspondente!

### Passo 6.2 — Exportar para Markdown Studio / Aprofundamentos
- Botão **"Copiar Relatório (MD + LaTeX)"** no `SPICE Studio`: copia tabela com métricas (RMS, Avg, Pk-Pk, fc, THD), parâmetros principais e snapshot PNG (ou data URL opcional).

### Passo 6.3 — Skill / Contrato JSON para Geração de Circuitos por IA
- Reaproveitar o schema da seção 3.2 para permitir importar um circuito via JSON (no modal de importação do `SPICE Studio` ou futuramente no mesmo padrão `init`/`patch` de [Instrução.md](file:///home/gabriel/Desktop/PaperDash/Instru%C3%A7%C3%A3o.md)).

### Passo 6.4 — Subcircuitos Hierárquicos (`.subckt`)
- Inspirado diretamente em `cpp-group` e `board-custom-shapes.js`: selecionar parte de um esquemático, definir pinos expostos e gerar automaticamente um símbolo customizado + definição `.subckt`.

### Passo 6.5 — Diferenciais de Ponta (Exploratórios)
1. **Equivalente ao C-Block do QSPICE (Bridge Local):** reaproveitar os blocos `board-cpp-*` + `g++` do [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) para compilar um *code model* XSPICE em C (`.cm`/`.so`/`.dll`) e carregá-lo no `ngspice` nativo, **ou** executar co-simulação em passo fixo `Ts` via `libngspice` (`ctypes`), permitindo testar controladores PID/PWM/PLL em C/C++ acoplados ao circuito!
2. **Solver de Chaves Ideais Didático (Estilo PSIM — Engine 3):** implementar no futuro um terceiro adapter `spice-engine-ideal.js` (MNA + Backward Euler com chaves ideais de 2 estados `Gon`/`Goff`) dentro da mesma interface `SpiceEngineAdapter`, focado em visualização em tempo real de conversores chaveados (sliders de *duty cycle* a 60 FPS).

---

## 11. Estratégia de Testes e Checklist Global de Verificação

### 11.1 Testes Automatizados (Node — sem dependências externas)
Executar com: `node --test tests/spice/*.test.mjs`
- `utils.test.mjs`: `parseSpiceNumber`, `detectAmbiguousUnit`, `formatSI`, `unwrapPhaseDeg`, avaliador RPN (incluindo divisão por zero, precedência e rejeição de sintaxe inválida), `computeSignalStats` (senoide RMS = `Vp/√2`), `computeFFT` (senoide pura + harmônica → THD exato).
- `raw-parser.test.mjs`: buffers sintéticos de `.raw` binário real, binário complexo, ASCII e multi-plot (`.step`), além de arquivo truncado/corrompido.
- `netlist-gen.test.mjs`: toda a lista da seção 7 (Passo 3.4).

### 11.2 Testes Backend Python
Executar com: `python3 -m unittest server/test_spice_bridge.py`
- Sanitizador bloqueia `shell`, `system`, `cd`, `.include /etc/passwd`, `.lib ../../x`, e aceita `.tran`, `.ac`, `.include model.lib` (em `extra_files`).
- Decimação server-side preserva exatamente o mínimo e máximo de um spike artificial de 1 amostra em 100.000 pontos.
- Padding de alinhamento de 8 bytes validado para leitura em `Float64Array`.
- Timeout mata processo zumbi e apaga `tmpdir`.

### 11.3 Checklist Manual Final (Cross-Platform & PWA)
- [ ] **Boot leve:** na aba Network do DevTools, abrir o PaperDash *sem* clicar em `SPICE Studio` → `vendor/ngspice-wasm/` **não** é baixado e `vendor/` base continua ~5,8 MB.
- [ ] **Offline / GitHub Pages:** servir via `python3 -m http.server` (sem COOP/COEP), baixar motor offline, desligar rede, recarregar e simular filtro RC com sucesso.
- [ ] **Mobile / Tablet:** testar em viewport 360 px (`#mobile-nav` sem cortes) e em touch (pinch/pan no esquemático e no `<canvas>` de waveforms, snap em pinos, toolbar touch).
- [ ] **Split View com PDF:** abrir artigo em PDF lado a lado (e cima/baixo) com `SPICE Studio` → redimensionar divisor sem distorcer o `<canvas>`.
- [ ] **Tema Claro / Escuro:** contraste adequado em símbolos SVG, fios, eixos/grade do waveform, código `.cir`, modais e alertas ERC.
- [ ] **Precisão numérica:** divisor (`5.000 V`), RC degrau (`3.1606 V` em `1τ`), RC Bode (`-3.01 dB`, `-45°` em `fc`), retificador + diodo, Buck em regime com `method=gear`.
- [ ] **Cancelamento:** iniciar transiente pesado e clicar em **Parar** → UI responde imediatamente e próxima simulação funciona limpa.
- [ ] **Backup & Exclusão:** exportar `.json` (verificar ausência de `.raw`/WASM), reimportar e excluir artigo verificando limpeza dos circuitos vinculados.
- [ ] **Regressão:** confirmar que `Lousa`, `Quadro`, `PDF`, `C/C++ Studio` e `Markdown Studio` seguem funcionando normalmente após o upgrade `PaperDashDB` v7 → v8.

---

## 12. Cronograma Estimado e Pontos de Parada Seguros

| Fase | Entrega | Esforço Estimado | Valor Entregue |
| :--- | :--- | :---: | :--- |
| **Fase 0** | PoC `ngspice` WASM single-thread + Worker | 1–2 dias | Elimina o maior risco técnico (tamanho, GitHub Pages, mobile). |
| **Fase 1** | `PaperDashDB` v8 + aba `SPICE Studio` *lazy* + `sw.js` + `#mobile-nav` | 1–2 dias | Arquitetura integrada sem peso no boot. |
| **Fase 2** | Netlist Editor + Worker WASM + Parser `.raw` + Waveform Viewer `<canvas>` (Bode, cursores, FFT) | 5–8 dias | **Parada Segura #1:** simulador SPICE offline completo via netlist! |
| **Fase 3** | Esquemático 2D + rotação/flip + junções T + Union-Find + ERC + sondas + `.op` | 7–12 dias | **Parada Segura #2:** experiência visual estilo LTspice offline em PC e tablet! |
| **Fase 4** | Bridge Local (`ngspice` nativo, segurança, cache LRU, decimação server-side, `.lib`, `.step`) | 4–6 dias | **Parada Segura #3:** alto desempenho desktop + modelos de fabricantes! |
| **Fase 5** | Drivers opcionais `LTspice` e `QSPICE` (CLI / Wine) | 4–6 dias | Compatibilidade com projetos e modelos proprietários no PC. |
| **Fase 6** | Card na Lousa, export MD/LaTeX, IA JSON, `.subckt`, C-Block / MNA ideal | Incremental | Diferenciais avançados sob demanda. |

**Total até a Parada Segura #2 (esquemático + WASM offline):** ~14–24 dias úteis focados.  
**Total até a Parada Segura #3 (Híbrido Caminho 5 completo com `ngspice` nativo):** ~18–30 dias úteis focados.
