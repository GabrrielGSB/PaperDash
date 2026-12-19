# Análise de Viabilidade: Simulador SPICE / Circuitos no PaperDash

> **Data:** 18/12/2026  
> **Escopo:** Avaliar a viabilidade técnica, os caminhos de implementação, as dificuldades reais e uma arquitetura recomendada para embutir um simulador de circuitos (referências citadas: **QSPICE**, **LTspice**, **PSIM** e similares) na interface do **PaperDash**.

---

## 1. Resumo Executivo e Veredito

**É viável? Sim — e o PaperDash já tem uma base muito acima da média para isso.**  
Porém, o nível de dificuldade varia radicalmente conforme o **objetivo real**:

| Nível de Ambição | Exemplo Equivalente | Viabilidade no PaperDash | Esforço Relativo |
| :--- | :--- | :--- | :--- |
| **Nível 1 — Laboratório Netlist + Plots** | Editor `.cir`/`.sp` + execução SPICE + gráficos interativos (DC, AC/Bode, Transient) | **Alta (rápido e sólido)** | Baixo–Médio |
| **Nível 2 — Esquemático + SPICE Real** | Fluxo básico estilo **LTspice / KiCad+ngspice** (arrastar R/L/C/fontes/diodos/MOSFETs/op-amps, ligar fios, simular, sondar nós) | **Viável (bom projeto em fases)** | Médio–Alto |
| **Nível 3 — Eletrônica de Potência & Controle** | Experiência estilo **PSIM** (chaves ideais ultra-rápidas, PWM, malhas de controle, blocos discretos) ou **QSPICE** (C-Block / DLL nativa) | **Parcial / Avançado** (melhor via motor nativo + solver dedicado ou bridge local) | Alto |
| **Nível 4 — Paridade total com LTspice / QSPICE / PSIM** | Compatibilidade 100% com `.asc`/`.qsch`/`.lib` criptografados, milhares de modelos de fabricantes, solver proprietário *Modified Trap* e simulador de 100k+ nós | **Inviável para um projeto solo dentro de PWA** | Muito Alto |

### Recomendação Principal (resumo)
Adotar uma **arquitetura híbrida com interface unificada e motor plugável**, seguindo exatamente a filosofia que o PaperDash já usa para C/C++ e PDF:

1. **Módulo dedicado carregado sob demanda (*lazy loading*)** — ex.: `js/spice-studio.js` — no mesmo molde de `js/cpp-studio.js` e `js/markdown-studio.js` (com possível integração/atalho na Lousa).
2. **Motor 1 (Offline / Zero Instalação / PC + Mobile):** `ngspice` compilado para **WebAssembly** single-thread rodando em **Web Worker** (ex.: `eecircuit-engine` ou build próprio Emscripten), carregado **apenas sob demanda** (sem inchar `vendor/` nem `PRECACHE_ASSETS`).
3. **Motor 2 (Desktop / Alto Desempenho / Modelos Avançados):** extensão opcional do micro-servidor local já existente (`server/cpp_bridge.py` → ou `server/spice_bridge.py`) para rodar **`ngspice` nativo** (e opcionalmente **`LTspice`/`QSPICE` em modo batch**, via CLI ou Wine no Linux).
4. **Waveform Viewer próprio em `<canvas>`** (não em SVG como o `cpp-plot` atual), com decimação min-max/LTTB, cursores, escala log (Bode) e expressões matemáticas.

---

## 2. Diagnóstico do PaperDash Atual (O que Ajuda e o que Falta)

Com base na inspeção direta do repositório:

### 2.1 O que você já tem e pode reaproveitar
| Recurso existente | Onde está | Como ajuda no simulador SPICE |
| :--- | :--- | :--- |
| **Canvas infinito + pan/zoom + snap + Pointer Events** | [js/board-editor.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor.js) | Base pronta para mouse, touch e stylus em desktop e tablet. |
| **Editor de primitivas CAD + Ortho + OSNAP** | [js/board-editor/board-cad.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-cad.js) | Útil para desenhar símbolos elétricos, contornos, grade de precisão e snapping (`endpoint`, `midpoint`, `intersection`, `perpendicular`). |
| **Editor de formas personalizadas com portas e subfluxos** | [js/board-editor/board-custom-shapes.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-custom-shapes.js) | Conceito quase idêntico a um **editor de símbolos + subcircuitos (`.subckt`)**. |
| **Setas ortogonais (`elbow`) e `waypoints` presas a portas** | [js/board-editor/board-arrows.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-arrows.js) | Reutilizável conceitualmente para fiação Manhattan (90°), mas precisa de evolução elétrica (ver seção 2.2). |
| **Padrão de lazy loading para módulos pesados** | [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L2671-L2765) e [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L3826-L3850) | `cpp-studio.js`, `markdown-studio.js` e `pdf.js` já carregam só quando abertos — essencial para não pesar o boot nem o PWA. |
| **Bridge Python local (HTTP + NDJSON stream + WebSocket, FastAPI opcional + fallback stdlib)** | [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) | Infraestrutura pronta para executar simuladores nativos (`ngspice`, `LTspice`, `QSPICE`, `Xyce`) no Linux, Windows, macOS e Termux. |
| **Persistência estruturada offline (`IndexedDB` `PaperDashDB` v7)** | [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L4-L85) | Já isola `papers`, `user_states`, `pdfs`, `pdf_annotations`, `boards`, `board_assets`, `kanbans` e `audio_tracks`. |
| **Split View redimensionável + Markdown/KaTeX** | [index.html](file:///home/gabriel/Desktop/PaperDash/index.html#L246-L299) | Permite estudar um artigo/PDF de eletrônica lado a lado com o circuito simulado (ou documentar deduções em LaTeX junto com as formas de onda). |
| **Menu radial customizável** | [js/board-editor/board-radial-menu.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-radial-menu.js) | Ótimo para seleção rápida de componentes (R, L, C, D, GND, V, probe) no touch/caneta. |
| **Compilação de blocos C/C++ em grafo** | `js/board-editor/board-cpp-*.js` | Diferencial único para uma fase futura parecida com **C-Block do QSPICE** (ver seção 7). |

### 2.2 Lacunas concretas encontradas no código atual
Esses pontos são críticos e precisam ser conhecidos antes de planejar a implementação:

1. **Sem rotação nem espelhamento de nós:** não há suporte a `rotate` (0°/90°/180°/270°) nem `flip`/`mirror` horizontal/vertical em `board-editor.js`, `board-arrows.js` ou `board-custom-shapes.js`. Em um esquemático de circuitos, rotacionar e espelhar símbolos (e transformar junto as coordenadas dos pinos!) é obrigatório.
2. **Conexões são apenas nó↔nó, não fio↔fio:** em `board-arrows.js`, as setas usam `startBind`/`endBind` apontando para um `nodeId`/`portId`. Em circuitos, é indispensável suportar **junções T (nó elétrico / ponto de conexão no meio de um fio)** e **rótulos de nó (`net labels`)** para fundir nets.
3. **Semântica do grafo é oposta à de `board-cpp-eval.js`:** blocos C++ formam um fluxo **direcionado** (saída → entrada, compilado em instruções imperativas). Circuitos formam um **grafo não-direcionado de nós equipotenciais** (KCL/KVL, onde vários pinos se unem num mesmo nó elétrico via *Union-Find*).
4. **`cpp-plot` atual usa SVG inline com todos os pontos:** em [js/board-editor/board-cpp-render.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-cpp-render.js#L2198-L2226), `buildCppPlotSVGHTML()` monta `<polyline points="...">` como string DOM. Funciona bem para centenas de pontos, mas **trava o navegador** com simulações transientes SPICE (50 mil a 1 milhão de pontos). Formas de onda exigem `<canvas>` com decimação.
5. **`board-custom-shapes.js` salva em `localStorage`:** usa a chave `paperdash_custom_shapes_v1` ([board-custom-shapes.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor/board-custom-shapes.js#L3)), que tem cota típica de ~5–10 MB. Bibliotecas de símbolos, `.lib`/`.sub` SPICE e waveforms binárias precisam ir para **`IndexedDB`** (ou cache temporário no bridge Python, como já planejado em [Planos/Bloco_Exportar_Executavel.md](file:///home/gabriel/Desktop/PaperDash/Planos/Bloco_Exportar_Executavel.md)).
6. **`vendor/` inteiro pesa só 5,8 MB hoje:** colocar um bundle WebAssembly de `ngspice` (~39 MB descompactado no `eecircuit-engine`) dentro de `vendor/` e do `PRECACHE_ASSETS` de [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js) multiplicaria o peso do app por ~7× e degradaria instalação/atualização PWA no celular.
7. **Hospedagem em GitHub Pages (sem headers COOP/COEP):** o comentário em [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js#L99) indica uso no GitHub Pages, que **não permite configurar headers HTTP customizados** (`Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`). Isso bloqueia `SharedArrayBuffer` (WASM multi-thread com pthreads) sem gambiarras como `coi-serviceworker`, que podem conflitar com o próprio `sw.js`.
8. **CSS estático (`vendor/tailwind.min.css`):** como o Tailwind é pré-compilado localmente, classes novas fora do bundle não terão efeito — estilos dedicados do simulador devem ir em `styles.css`.
9. **Barra inferior mobile (`#mobile-nav`):** em [index.html](file:///home/gabriel/Desktop/PaperDash/index.html#L322) está declarada como `grid-cols-8`, enquanto `MODULES` em [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L330-L397) já tem **11 módulos**. Adicionar mais uma aba exige repensar a navegação mobile (ex.: botão "Mais"/overflow ou agrupar ferramentas).

---

## 3. Alinhamento de Expectativas: LTspice vs. QSPICE vs. PSIM

Essas três ferramentas foram citadas juntas, mas **funcionam com filosofias numéricas bem diferentes**:

| Ferramenta | Natureza do Motor | Ponto Forte | O que é fácil / difícil de reproduzir no PaperDash |
| :--- | :--- | :--- | :--- |
| **LTspice** (Analog Devices) | SPICE analógico contínuo, otimizado com *Modified Trap* proprietário e modelos de semicondutores altamente ajustados. | Convergência excelente para fontes chaveadas e analógicos, biblioteca gigante da ADI/LT, grátis. | **Fácil:** sintaxe SPICE básica (`.tran`, `.ac`, `.dc`, `.op`, `.step`), sondas de tensão/corrente.<br>**Difícil:** *Modified Trap* proprietário, símbolos/modelos `.asc`/`.asy`/`.lib` da ADI e velocidade nativa AVX/multi-core. |
| **QSPICE** (Qorvo / Mike Engelhardt) | SPICE moderno + compilação nativa de blocos comportamentais em **C++/Verilog** (DLLs) + solver reescrito do zero. | Velocidade muito alta, lógica digital/controle mista com código C++ compilado embutido no circuito, grátis. | **Fácil:** conceito de editar netlist/parâmetros e misturar código + circuito.<br>**Difícil:** engine proprietária fechada, geração/carregamento de DLLs nativas e visualizador `QUX`. |
| **PSIM** (Altair) | Não é um SPICE clássico de modelos físicos complexos — usa **chaves ideais e solver piecewise-linear/nodal fixo** focado em eletrônica de potência e controle. | Simula conversores (Buck, Boost, inversor trifásico, PWM, PLL, controle digital/DSP) **ordens de magnitude mais rápido** e sem tantos erros de convergência. | **Fácil:** blocos de controle + chaveamento ideal (se você construir um solver nodal/MNA simplificado).<br>**Difícil:** biblioteca industrial (motores, térmico, perda de comutação, geração C embarcado) e licença **estritamente comercial**. |

> **Conclusão importante:** se o seu foco principal for **circuitos analógicos/gerais + sintaxe padrão SPICE**, o motor open-source natural é o **`ngspice`**. Se o seu foco principal for **eletrônica de potência rápida com chaves ideais + malhas de controle (estilo PSIM)**, o `ngspice` funciona, mas sofre mais com convergência em chaveamento rígido — nesse caso, um solver de chaves ideais (próprio ou híbrido) ou o uso de LTspice/QSPICE via bridge local entrega uma experiência muito melhor.

---

## 4. Os 5 Caminhos Arquiteturais Possíveis

### Caminho 1 — `ngspice` em WebAssembly (100% no Navegador)
Usa o `ngspice` (licença **Modified BSD**, sucessora do Berkeley SPICE 3f5 + XSPICE) compilado para WebAssembly via Emscripten — por exemplo através do pacote **`eecircuit-engine`** (licença **MIT**) ou de uma compilação própria (`emcc`).

* **Como funciona:**
  * Roda inteiramente dentro de um **Web Worker** (sem travar a UI).
  * Recebe um netlist texto (`.cir`), executa `.op` / `.dc` / `.ac` / `.tran` / `.noise` / `.tf` / `.step` (implementado por loop de reexecução em JS se necessário), e devolve vetores `Float64Array` via *Transferable Objects* ou arquivo virtual `.raw` do FS em memória do Emscripten (`MEMFS`).
* **Vantagens:**
  * **100% offline** e **multiplataforma** (PC, Linux, Windows, macOS, Android, iPad/iOS).
  * **Zero instalação** para o usuário (basta abrir o PaperDash).
  * Compatível com **GitHub Pages** se compilado **single-thread** (`-sUSE_PTHREADS=0`), sem exigir `SharedArrayBuffer`.
  * Licenças permissivas (**MIT** no wrapper `eecircuit-engine` / **BSD-3-Clause** no `ngspice`).
* **Desvantagens / Limitações:**
  * **Tamanho do payload:** o `eecircuit-engine` empacotado/descompactado fica na casa de **~39 MB** em disco (bem menor quando comprimido em gzip/Brotli pelo servidor, mas ainda várias vezes maior que os 5,8 MB de todo o `vendor/` atual). Exige *lazy loading* real e cache opt-in (não precachear automaticamente no celular).
  * **Velocidade:** single-thread em WASM costuma ser ~2×–5× mais lento que binário nativo otimizado, e sofre em transientes muito longos ou circuitos chaveados de potência com `max_step` muito pequeno.
  * **Memória no mobile:** iOS Safari impõe tetos mais rígidos para alocação contígua em `WebAssembly.Memory` e abas pesadas podem ser encerradas pelo sistema.
  * **Compatibilidade parcial de modelos:** aceita subcircuitos SPICE padrão, mas **não** abre modelos criptografados de fabricantes (LTspice/PSpice) e alguns recursos/XSPICE dependem de como o WASM foi compilado.
  * **Sem `SharedArrayBuffer` por padrão no GitHub Pages** (compilação sem pthreads perde paralelismo em matrizes grandes).

---

### Caminho 2 — Bridge Python Local (`spice_bridge.py` / extensão do `cpp_bridge.py`) + `ngspice` ou `Xyce` Nativo
Segue exatamente o modelo já consolidado no PaperDash com [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) (onde o navegador manda código para `127.0.0.1:8765` e recebe stream).

* **Como funciona:**
  * O frontend envia netlist (e `.lib`/`.sub` incluídos) para `POST /spice/run` ou `POST /spice/run_stream`.
  * O Python grava em diretório temporário isolado (`tempfile.mkdtemp`), executa `ngspice -b -r out.raw circuit.cir` (ou usa a biblioteca compartilhada `libngspice` via `ctypes` para streaming em tempo real e pausa/retomada), lê o `.raw` binário e devolve os vetores compactados (ou em streaming NDJSON/binário via WebSocket) para o PaperDash.
* **Vantagens:**
  * **Desempenho nativo total** (sem limite de memória do browser, multi-thread/OpenMP quando habilitado no `ngspice` ou paralelo no `Xyce`).
  * **Zero peso extra** no bundle web / `vendor/` do PaperDash.
  * **Suporte completo a XSPICE, code models compilados, bibliotecas grandes no disco local** e arquivos `.raw` gigantes (com decimação *no servidor* antes de enviar ao browser!).
  * Funciona no **Linux**, **Windows**, **macOS** e até no **Android via Termux** (se `ngspice` estiver disponível/compilado).
* **Desvantagens:**
  * **Exige instalar `ngspice` (ou `Xyce`) e rodar o servidor Python** na máquina.
  * Não funciona standalone em iPhone/iPad (exceto acessando via Wi-Fi o PC na rede local).
  * **Risco de segurança** se o bridge aceitar diretivas `.include` / `.lib` arbitrárias apontando para fora do sandbox ou comandos shell em `.control` (ex.: `shell rm -rf ...` no `ngspice`!).
  * **Licença do `Xyce` é GPLv3** (atenção se um dia quiser distribuir empacotado/fechado; já `ngspice` é BSD).

---

### Caminho 3 — Automação Headless de LTspice / QSPICE / PSIM via Bridge Local (+ Wine no Linux)
Em vez de reimplementar o motor, o PaperDash vira um **frontend de estudo/esquemático/documentação** que dispara o executável real instalado na máquina do usuário.

* **LTspice (Analog Devices):**
  * CLI maduro: `LTspice.exe -Run -b circuito.cir` (ou `.asc`). No Linux, roda bem via **Wine** (especialmente em modo batch com `WINEDEBUG="-all"`).
  * Licença **freeware proprietária** (uso gratuito, mas você **não** pode redistribuir o executável dentro do PaperDash).
* **QSPICE (Qorvo):**
  * Suporta execução CLI do backend (`QSPICE64.exe` / `QSPICE80.exe`) e exportação via utilitário `QUX.exe -Export ...` para CSV/ASCII (sem abrir a GUI, que tem histórico de problemas visuais sob Wine).
  * Licença **freeware proprietária** (também sem redistribuição embutida).
* **PSIM (Altair):**
  * Suporta linha de comando em Windows, mas é **fortemente acoplado à GUI Windows** e exige **licença comercial ativa** (arquivo node-locked ou servidor FlexNet/FLEXlm — problemático sob Wine).
* **Vantagens:**
  * **Fidelidade industrial máxima** e acesso real aos modelos proprietários/criptografados e à velocidade dos motores originais (inclusive `Modified Trap` do LTspice e DLLs C++ do QSPICE).
  * Ideal para o seu próprio PC de trabalho/estudo se você já tem essas ferramentas instaladas.
* **Desvantagens:**
  * **Inviável para PWA pública/offline universal** e **inviável no celular/tablet**.
  * Instalação complexa no Linux (prefixo Wine configurado, paths `C:\...` vs `/home/...`).
  * **Frágil a mudanças de versão** (flags e formatos `.raw`/`.qraw` podem mudar).
  * **PSIM** exige licença paga e costuma falhar silenciosamente em modo batch sob Wine quando o license manager falha.
  * **Atenção:** QSPICE/LTspice geram resultados binários (`.raw`, `.qraw`) que exigem parser específico (há bibliotecas Python como `spicelib` / `PyLTSpice` que ajudam a automatizar netlists e ler `.raw`).

---

### Caminho 4 — Solver MNA Próprio em JavaScript / C++ → WASM (Estilo CircuitJS1 ou PSIM Didático)
Escrever (ou adaptar) um motor de **Análise Nodal Modificada (MNA)** enxuto com passo fixo ou adaptativo simples, focado em circuitos lineares (R, L, C, fontes, transformadores, amp-op ideal) e chaves ideais/diodos *piecewise-linear* (estilo PSIM).

* **Vantagens:**
  * **Ultra-leve** (dezenas de KB, não dezenas de MB!).
  * **Tempo real interativo** (arrastar um potenciômetro/duty cycle e ver a onda e o fluxo de corrente animarem a 60 FPS — algo que o SPICE batch não faz bem).
  * **Muito bom para ensino e eletrônica de potência didática** (chaves ideais estilo PSIM convergem rápido e não travam em `timestep too small` facilmente).
  * Controle total do código, sem dependências externas nem dor de cabeça de COOP/COEP.
* **Desvantagens:**
  * **Muito trabalho matemático e de validação** para suportar modelos realistas (MOSFET nível 3/BSIM, BJT Ebers-Moll/Gummel-Poon, saturação magnética, diodo com recuperação reversa, análise AC/Noise/Monte Carlo, subcircuitos arbitrários).
  * Se copiar/adaptar o **CircuitJS1 (Falstad)**, herda licença **GPLv2/GPLv3** (copyleft).
  * Risco de "reinventar o SPICE pior" e perder semanas depurando instabilidade numérica em vez de avançar no produto.

---

### Caminho 5 — Arquitetura Híbrida (⭐ Recomendada)
Desacopla a **interface/esquemático/waveform viewer** da **engine de simulação** por meio de uma interface única (`SpiceEngineAdapter`):

```js
// Contrato único no PaperDash
await engine.simulate({ netlist, files, analysis, options, onProgress, signal })
// Retorno normalizado: { ok, variables, traces: Map<string, Float64Array>, log, stats }
```

Os adaptadores são plugáveis:
1. **Engine padrão (sempre disponível, offline, PC + mobile):** `ngspice-wasm` em Web Worker (carregado sob demanda na primeira vez que o usuário abre o simulador).
2. **Engine local (detectada automaticamente via `/health`, estilo `PaperDashPlatform`):** `ngspice` nativo (e, se configurado pelo usuário no próprio PC, `LTspice` / `QSPICE` em modo batch).
3. *(Opcional futuro)* **Engine rápida de chaves ideais (estilo PSIM):** solver MNA em JS/C++→WASM apenas para ensino/tempo real e eletrônica de potência didática.

**Por que esse caminho combina com o PaperDash:**
* Mantém o app principal **leve (5,8 MB)** para quem não usa circuitos.
* Garante **offline total** em PC e tablet (Caminho 1), mas destrava **velocidade nativa e modelos pesados** no desktop (Caminho 2) e até **LTspice/QSPICE reais** para quem os tem instalados (Caminho 3).
* Reaproveita o mesmo padrão mental de UX que o PaperDash já usa em `CppStudio` ("Local conectado / desconectado").

---

### Tabela Comparativa dos 5 Caminhos

| Critério | C1: `ngspice` WASM | C2: Bridge + `ngspice`/`Xyce` | C3: Bridge + LTspice/QSPICE/PSIM | C4: Solver MNA próprio | C5: Híbrido (C1 + C2 [+ C3]) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Offline no browser (PWA)** | ✅ Total | ❌ Exige servidor local | ❌ Exige servidor + app externo | ✅ Total | ✅ Total (via C1) |
| **Funciona no GitHub Pages** | ✅ (single-thread) | ⚠️ UI sim, engine local | ⚠️ UI sim, engine local | ✅ Total | ✅ Total |
| **Mobile / Tablet (Android & iOS)** | ⚠️ Sim (com teto de RAM) | ❌ Só via Wi-Fi / Termux* | ❌ Não | ✅ Excelente | ⚠️ Sim (via C1) |
| **Peso adicional no app** | Alto (~39 MB unpacked, *lazy*) | ~0 MB | ~0 MB | Muito baixo (<100 KB) | ~0 MB no boot (*lazy* C1) |
| **Velocidade em circuitos grandes/chaveados** | Média–Baixa | Alta | Muito alta (nativa) | Alta (só modelos simples) | Alta (desktop) / Média (web) |
| **Precisão SPICE / modelos `.subckt`/`.lib`** | Alta | Muito alta | Máxima (incl. cifrados) | Baixa | Muito alta |
| **Eletrônica de potência (estilo PSIM)** | Média (exige ajustes) | Média–Boa | Excelente (QSPICE/LTspice/PSIM) | Boa p/ chaves ideais | Boa → Excelente |
| **Complexidade de implementação** | Média | Baixa–Média | Média–Alta (parsers + Wine) | Alta (matemática) | Média (incremental!) |
| **Licença / redistribuição** | BSD / MIT (tranquilo) | Usuário instala (`ngspice` BSD) | Proprietária (não redistribuível) | 100% sua (ou GPL se CircuitJS1) | Tranquila |

*\*No Android, Termux pode rodar `cpp_bridge.py`, mas a disponibilidade e facilidade de instalar `ngspice` variam conforme repositório/arquitetura e não existe equivalente simples no iOS.*

---

## 5. Onde Colocar na Interface do PaperDash?

Há três decisões possíveis de UX:

| Opção | Descrição | Prós | Contras |
| :--- | :--- | :--- | :--- |
| **A. Dentro da Lousa (`board`)** | Criar blocos `spice-r`, `spice-c`, `spice-v`, `spice-plot` direto no `BoardEditor`, como foi feito com `cpp-*`. | Reaproveita canvas, zoom, pan, menu radial, formas personalizadas e notas lado a lado. | **Mistura duas semânticas incompatíveis** (diagrama livre / DAG C++ vs. esquemático elétrico com grade fixa, rotação 90°, pinos elétricos e junções T). Aumenta demais o risco de quebrar [js/board-editor.js](file:///home/gabriel/Desktop/PaperDash/js/board-editor.js) (que já tem 5.049 linhas!). |
| **B. Novo Módulo Dedicado (`SPICE Studio`, lazy-loaded)** | Nova aba em `MODULES` (`id: "spice"`), carregando `./js/spice-studio.js` sob demanda (igual a `CppStudio` e `MarkdownStudio`), com seu próprio canvas de esquemático, editor de netlist e painel de waveforms. | Código limpo e isolado; UX otimizada para circuitos (grade elétrica, atalhos R/W/G/L/C, sondas, barra de análises); **não infla** `board-editor.js` nem o boot; funciona perfeitamente em **Split View com o Leitor de PDF**! | Mais código inicial de pan/zoom/seleção (ou extração de utilitários comuns); mais um item em `#mobile-nav` (que já tem 11 itens). |
| **C. Modelo Misto (Recomendado)** | Criar o **`SPICE Studio` dedicado** para desenho/simulação/waveforms, **e** permitir inserir na Lousa um **card/bloco leve de referência (`spice-circuit`)** que mostra a miniatura SVG do circuito + resumo/gráfico congelado e abre o `SPICE Studio` ao dar duplo clique. | Separação limpa de responsabilidades, zero regressão no `BoardEditor`, e integração visual total com anotações de estudo e artigos. | Pequeno esforço extra para serializar a miniatura SVG e o vínculo `circuit_id`. |

> **Dica de navegação mobile:** antes de adicionar uma 12ª aba em `MODULES`, vale transformar o `#mobile-nav` (hoje com `grid-cols-8` em [index.html](file:///home/gabriel/Desktop/PaperDash/index.html#L322)) em uma barra com ícones principais + botão "Mais" (sheet/drawer), evitando espremer 12 ícones em telas de 360–440 px.

---

## 6. Dificuldades Técnicas Reais (As "Armadilhas")

### 6.1 Extração de Netlist a partir do Esquemático (MUITO subestimada!)
Desenhar um circuito bonito é só 30% do problema; **gerar um netlist SPICE válido sem bugs silenciosos** é onde a maioria dos editores web quebra:
* **Fusão de nós (*Net Extraction*):** é necessário usar estrutura **Union-Find (DSU)** unindo:
  * todos os terminais conectados a segmentos de fio que se tocam em extremidades;
  * pontos de **junção T** (terminal ou fio pousando *no meio* de um segmento existente — atenção a cruzamentos sem ponto, que **não** conectam!);
  * todos os **rótulos de net** (`net labels`) com mesmo nome (`VIN`, `VCC`, `GND`);
  * aliases globais de terra (`GND`, `0`, `AGND` quando conectado) sempre mapeados para o nó **`0`** (SPICE exige referência!).
* **Rotação e espelhamento:** cada componente precisa transformar seus pinos (`pinOffset`) pela matriz de rotação (0°/90°/180°/270°) e flip (H/V) **antes** de calcular snap e conexão com fios.
* **Ordem dos pinos em semicondutores/subcircuitos:** inverter Dreno/Source/Gate de um MOSFET ou a ordem de pinos de um `.subckt` de op-amp gera resultados absurdos sem erro de sintaxe.
* **Diagnósticos prévios (ERC — *Electrical Rules Check*):**
  * circuito sem nó `0` (terra);
  * nós flutuantes (resolvível avisando ou com `rshunt`/`gmin`, mas melhor avisar);
  * loop puramente de fontes de tensão / indutores com corrente em série sem resistência série (`Rser`);
  * valores com sufixos SPICE (**armadilha clássica:** em SPICE, `1M` = **1 mili (`1e-3`)**, não 1 mega! Mega é **`1MEG`**; `1F` = femto ou farad dependendo da posição; unidades acopladas tipo `10uF` ou `4.7kOhm` variam entre simuladores).
* **Subcircuitos hierárquicos (`.subckt`):** lidar com nomes únicos de nós internos, passagem de parâmetros (`{R1}`) e símbolos gerados.

### 6.2 Convergência Numérica e Eletrônica de Potência
Se você usar o simulador para **fontes chaveadas, conversores Buck/Boost/Inversores ou diodos/MOSFETs reais**:
* **Stiff ODEs e *"timestep too small"*:** transições muito rápidas (`dv/dt`, `di/dt` altos em chaves) fazem o método de Newton-Raphson divergir.
* **Trapezoidal vs. Gear vs. *Modified Trap*:**
  * `ngspice` suporta `method=trap` (rápido, porém sujeito a *trap ringing* — oscilação numérica artificial após bordas bruscas) e `method=gear` (mais estável, porém introduz amortecimento numérico artificial que pode mascarar oscilações reais).
  * O **`Modified Trap`** do LTspice (que limpa o *ringing* sem amortecer tanto) é proprietário e **não existe nativamente no `ngspice` padrão**.
* **Mitigações práticas que a UI deve oferecer:**
  * presets de simulação ("Padrão Analógico", "Chaveamento / Potência — Gear + tolerâncias relaxadas", "Precisão Alta");
  * opções acessíveis sem editar texto cru (`reltol`, `abstol`, `vntol`, `chgtol`, `gmin`, `max_step`, `uic` / condições iniciais);
  * orientações claras de erro (ex.: traduzir `doAnalyses: TRAN: Timestep too small` para dicas práticas como adicionar resistência parasita/snubber, `method=gear`, aumentar `t_rise`/`t_fall` de pulsos PWM ou conferir nó flutuante).
* **Por que o PSIM parece "mágico" em potência:** ele evita semicondutores contínuos exponenciais e usa chaves ideais + modelo piecewise-linear. Em SPICE, aproximar isso exige chaves `SW` com `Ron`/`Roff` razoáveis (evitar `Ron=1u` com `Roff=1T`, que piora o condicionamento da matriz!) e pequenas capacitâncias/snubbers parasitas.

### 6.3 Ecossistema de Modelos SPICE (`.model`, `.subckt`, `.lib`)
* **Dialetos incompatíveis:** um `.subckt` baixado da internet para **PSpice** ou **LTspice** frequentemente usa sintaxe não idêntica ao `ngspice` (ex.: `LIMIT()`, `TABLE`, `IF()`, `PWR()`, `A-devices` proprietários do LTspice, operadores `^` vs `**`, parâmetros de `MbreakN`). O `ngspice` tem modo de compatibilidade (`set ngbehavior=ltpsa` / `ps` no `.spiceinit`), que resolve muita coisa, mas **não tudo**.
* **Modelos criptografados:** modelos comerciais cifrados para LTspice/PSpice/PSIM **não rodam** em `ngspice` de jeito nenhum.
* **Direitos autorais:** não se pode redistribuir livremente bibliotecas de componentes de terceiros (LTspice/ADI, PSpice, fabricantes) dentro do repositório público do PaperDash; o ideal é embarcar apenas **modelos genéricos/básicos livres** (diodo ideal, 1N4148 genérico, 2N2222 genérico, MOSFET ideal/genérico, op-amp ideal) e permitir ao usuário **importar seus próprios `.lib`/`.sub`/`.model` no `IndexedDB`**.

### 6.4 Visualizador de Formas de Onda (*Waveform Viewer*)
Um simulador só parece "tipo LTspice/QSPICE/PSIM" se o gráfico for excelente. O `cpp-plot` atual em SVG **não dá conta**. Você precisará de um componente dedicado em **`<canvas>` (Canvas 2D com `devicePixelRatio`)**:
* **Decimação inteligente para manter 60 FPS:** nunca desenhar 500.000 pontos direto no pixel! Usar **envelope Min–Max por coluna de pixel** (para *nunca* perder picos/spikes estreitos de comutação, diferente de amostrar 1 a cada N pontos!) ou LTTB para curvas suaves.
* **Recursos essenciais:**
  * zoom por caixa (retângulo), pan, zoom independente nos eixos X/Y, *auto-fit*;
  * múltiplos painéis (*plot panes* empilhados, igual LTspice/PSIM) para não misturar 400 V com 20 mA no mesmo eixo;
  * **eixo X logarítmico + duplo eixo Y** (magnitude em dB e fase desenrolada em graus) para **análise AC / diagrama de Bode**;
  * **cursores A e B** mostrando `t`, `y`, `Δt`, `Δy`, `1/Δt` (frequência);
  * **expressões / matemática de ondas:** `V(out) - V(in)`, `V(d)*I(L1)` (potência instantânea), RMS, valor médio, pico-a-pico, *duty cycle*, FFT / THD (para eletrônica de potência!);
  * **sondas (*probes*) clicáveis no esquemático:** clicar num fio plota `V(nó)`, clicar num componente plota `I(R1)` / `I(L1)` (no Alt/Shift+clique plota potência instantânea, como no LTspice);
  * **exportação CSV / JSON / PNG** (para colar em artigos/Lousa/Markdown Studio).
* **Ponto importante de parsing:** em análises grandes, **não** peça saída ASCII gigante se puder ler o **`.raw` binário** (`Float64` interleaved / little-endian) ou vetores `Float64Array` direto da memória do WASM — muito mais rápido e leve.

### 6.5 Performance, Web Workers, GitHub Pages e `sw.js`
* **Web Worker obrigatório:** rodar `ngspice` na thread principal congela toda a aba (botões, scroll, zoom). Toda simulação WASM deve ocorrer em Worker dedicado, com botão **Parar / Cancelar** (em WASM síncrono, cancelar de verdade exige `worker.terminate()` e recriar o Worker — projetar para isso desde o início!).
* **COOP/COEP e `SharedArrayBuffer`:**
  * O PaperDash é publicado/pensado para **GitHub Pages**, onde você não controla headers HTTP.
  * **Recomendação:** usar build **single-thread** (`USE_PTHREADS=0`) do `ngspice-wasm`, que funciona em qualquer servidor estático, `localhost` e GitHub Pages **sem `coi-serviceworker`**. Evitar `coi-serviceworker` aqui porque ele também é um Service Worker e disputaria escopo/ciclo de vida com o [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js) do PaperDash (além de exigir reload forçado na primeira visita).
* **Estratégia de cache e tamanho (`sw.js`):**
  * **NÃO** adicionar `ngspice.wasm` (~39 MB descompactado) ao `PRECACHE_ASSETS` de [sw.js](file:///home/gabriel/Desktop/PaperDash/sw.js).
  * Carregar sob demanda via `loadSpiceEngine()` quando o usuário abrir o módulo `SPICE Studio` — e oferecer um botão explícito *"Baixar motor offline (~XX MB)"* que grava no `Cache API` (e exibe progresso de download).
* **Mobile / iOS Safari:**
  * Definir aviso/limite seguro de pontos salvos no transiente (ex.: `max_points` / `.options` / `tstart` para não estourar RAM).

### 6.6 Persistência, Backup e `localStorage` vs. `IndexedDB`
* Criar uma versão `8` de `PaperDashDB` em [js/app.js](file:///home/gabriel/Desktop/PaperDash/js/app.js#L10) com stores dedicadas:
  * `circuits` (`keyPath: "circuit_id"`) — esquemático, netlist, parâmetros, configurações de gráfico, vínculo opcional `paper:<paper_id>`;
  * `spice_models` (`keyPath: "model_id"`) — bibliotecas `.lib` / `.sub` / `.model` e símbolos customizados do usuário (fora do `localStorage`!).
* **NÃO salvar** resultados brutos de simulação (`.raw`, milhões de `Float64`) no `IndexedDB` nem no backup `.json` por padrão! Salvar apenas a definição do circuito, os probes selecionados e (opcionalmente) uma miniatura SVG/PNG + snapshot leve decrescido se o usuário quiser congelar um gráfico para estudo offline instantâneo. Isso segue a mesma regra já documentada em [Planos/Bloco_Exportar_Executavel.md](file:///home/gabriel/Desktop/PaperDash/Planos/Bloco_Exportar_Executavel.md#L144).

### 6.7 UX Multiplataforma (PC + Tablet + Caneta + Split View)
* Simuladores desktop dependem muito de mouse + atalhos (`R` rotacionar, `Ctrl+R`, `W`/F3 fio, `G` terra, `F8` mover, `Esc`).
* No **tablet/touch** (público forte do PaperDash), será preciso:
  * barra compacta de ação rápida (Rotacionar 90°, Espelhar, Mover, Fio, Sonda, Excluir);
  * áreas de clique maiores (*hit radius* dinâmico proporcional ao zoom) nos pinos e fios;
  * menu radial contextual aproveitando a estética de `board-radial-menu.js`;
  * layout responsivo quando o **Leitor de PDF** estiver aberto em Split View (empilhar Esquemático ↔ Waveforms verticalmente quando a largura cair abaixo de ~900 px).

### 6.8 Licenças e Aspectos Legais
* **`ngspice`:** **Modified BSD (3-clause)** — muito permissiva; permite embutir e distribuir mantendo o aviso de copyright.
* **`eecircuit-engine`:** **MIT** — muito permissiva (verificar apenas avisos das dependências/build `ngspice` embutidos).
* **`CircuitJS1` / `Xyce`:** **GPLv2 / GPLv3** — *copyleft* forte; incorporar código ou distribuir junto obriga a abrir o trabalho derivado sob GPL compatível.
* **LTspice / QSPICE:** freeware proprietários — você pode *invocar* o executável instalado pelo usuário, mas **não** pode empacotá-lo/redistribuí-lo no PaperDash.
* **PSIM:** comercial proprietário (Altair) — sem redistribuição e com licença paga para o usuário final.

### 6.9 Segurança no Bridge Local
Caso estenda [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py) (ou crie `server/spice_bridge.py`):
* O **`ngspice` aceita comandos de shell** dentro de blocos `.control` (ex.: `shell ...`) e diretivas `.include` / `.lib` arbitrárias!
* Como o servidor escuta `127.0.0.1:8765` com `CORSMiddleware(allow_origins=["*"])` ([server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py#L864-L870)):
  * **Bloqueie/sanitize** `shell`, `system`, `cd`, `echo >` e caminhos absolutos/`..` em `.include`/`.lib` — permita apenas arquivos explicitamente enviados na requisição (`extra_files`) gravados no `tmpdir` isolado;
  * Use o modo seguro do `ngspice` (`set ngbehavior` sem comandos shell arbitrários / desabilitar `shell` ou validar previamente) e **restrinja CORS** se passar a expor na rede local;
  * Mantenha `timeout` rígido e limite de tamanho do `.raw` para evitar travamento por loop infinito ou disco cheio.

---

## 7. Diferencial Único do PaperDash: C-Block / Controle Estilo QSPICE

Um ponto em que o PaperDash tem vantagem rara sobre outros apps web: ele **já possui** um editor visual de blocos C/C++ (`js/board-editor/board-cpp-*.js`) e compilação local via `g++`/`gcc` ([server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py)).

Em uma **fase avançada**, isso permite explorar uma versão própria do conceito de **C-Block do QSPICE** (ou bloco de controle digital estilo PSIM):
1. **Via bridge local (`ngspice` + `XSPICE`):** gerar um *code model* XSPICE em C a partir de um bloco do PaperDash, compilar para `.cm`/`.so`/`.dll` com `gcc` (que o PaperDash já detecta em `/health`!) e carregar no `ngspice` via `.control` / `codemodel`.
2. **Ou via co-simulação em passo fixo (estilo PSIM/HIL didático):** quando `libngspice` estiver ativo no Python (via `ctypes`), avançar a simulação em passos de amostragem `Ts`, lendo tensões/correntes, executando o controlador em C/C++ (ou JS) e atualizando fontes comportamentais/duty cycle PWM a cada ciclo.

> **Aviso realista:** isso é uma feature avançada (Fase 4+), não deve ser feita no MVP — mas vale registrar porque casa perfeitamente com a arquitetura que você já construiu!

---

## 8. Arquitetura Sugerida e Esboço Técnico

```mermaid
flowchart TB
  subgraph UI["PaperDash Frontend (Lazy: js/spice-studio.js)"]
    SCH["Editor de Esquemático<br/>(grade, rotação 90°, junções T, probes)"]
    NET["Extrator de Netlist<br/>(Union-Find + ERC + subcircuits)"]
    TXT["Editor de Netlist (.cir/.sp)<br/>& Biblioteca de Modelos"]
    WAV["Waveform Viewer (Canvas 2D)<br/>(Min-Max/LTTB, Bode, cursores, FFT)"]
  end

  ADP["SpiceEngineAdapter<br/>(interface única)"]
  SCH --> NET --> ADP
  TXT --> ADP
  ADP --> WAV

  subgraph BROWSER["Motor Offline (Padrão)"]
    WW["Web Worker<br/>(cancelável via terminate)"]
    WASM["ngspice WASM<br/>(single-thread, lazy cache)"]
    WW --> WASM
  end

  subgraph LOCAL["Bridge Local Opcional (127.0.0.1:8765)"]
    PY["spice_bridge.py / cpp_bridge.py<br/>(sandbox tmpdir + sanitização)"]
    NG["ngspice nativo<br/>(binário .raw / libngspice)"]
    EXT["LTspice / QSPICE CLI<br/>(opcional, incl. Wine no Linux)"]
    PY --> NG
    PY -.-> EXT
  end

  IDB[("IndexedDB PaperDashDB v8<br/>stores: circuits, spice_models")]

  ADP -->|"Padrão offline (PC/Mobile)"| WW
  ADP -.->|"Se online em /health"| PY
  SCH <--> IDB
  TXT <--> IDB
```

### 8.1 Esboço do Formato de Dados (JSON salvo em `circuits`)
Coerente com o padrão declarativo do PaperDash (IDs semânticos, fácil de gerar/atualizar até por IA via `init`/`patch`!):

```json
{
  "circuit_id": "circ_buck_12v_5v",
  "title": "Conversor Buck 12V → 5V",
  "paper_ref": "paper:exemplo-potencia",
  "updated_at": "2026-12-18T22:00:00.000Z",
  "mode": "schematic",
  "grid_size": 20,
  "components": [
    {
      "id": "V1",
      "kind": "vsource",
      "x": 120, "y": 200,
      "rot": 0, "flipX": false, "flipY": false,
      "value": "12",
      "params": { "ac": "", "tran": "" }
    },
    {
      "id": "R1",
      "kind": "resistor",
      "x": 260, "y": 140,
      "rot": 90, "flipX": false, "flipY": false,
      "value": "1k"
    },
    {
      "id": "C1",
      "kind": "capacitor",
      "x": 360, "y": 200,
      "rot": 0, "flipX": false, "flipY": false,
      "value": "10u"
    }
  ],
  "wires": [
    { "id": "w1", "points": [[120, 160], [120, 140], [220, 140]] }
  ],
  "labels": [
    { "id": "lbl_gnd", "name": "0", "x": 120, "y": 260, "kind": "ground" },
    { "id": "lbl_out", "name": "VOUT", "x": 360, "y": 140, "kind": "net" }
  ],
  "analyses": [
    { "id": "an_tran", "type": "tran", "enabled": true, "tstep": "1u", "tstop": "5m", "tmax": "2u", "uic": false }
  ],
  "probes": [
    { "expr": "V(VOUT)", "pane": 0, "color": "#4f46e5" }
  ],
  "directives": ".options method=trap reltol=1e-3",
  "extra_netlist": ""
}
```

> **Bônus incrível para o PaperDash:** como o formato é JSON declarativo com IDs semânticos, no futuro você poderá até usar uma **skill de IA** (no mesmo espírito de [Instrução.md](file:///home/gabriel/Desktop/PaperDash/Instru%C3%A7%C3%A3o.md)) para gerar circuitos didáticos a partir de um artigo em PDF direto no `SPICE Studio`!

### 8.2 Endpoints Sugeridos no Bridge Local (caso implemente C2/C3)
Seguindo a convenção já existente em [server/cpp_bridge.py](file:///home/gabriel/Desktop/PaperDash/server/cpp_bridge.py):
* `GET /health` → estender o payload adicionando `tools.ngspice`, `tools.xyce`, `tools.ltspice`, `tools.qspice` (e se `wine` está presente no Linux).
* `POST /spice/run` → recebe `{ engine, netlist, extra_files, analysis, options, max_points, timeout }`; devolve metadados + séries já convertidas/decimadas (ou URL binária temporária em cache LRU `/spice/raw?id=...` em `Float64`, evitando JSONs de 50 MB).
* `POST /spice/cancel` → encerra simulação longa em andamento pelo `session_id`.

### 8.3 Organização de Arquivos Recomendada
```text
js/spice-studio.js                 # Orquestrador da aba (lazy-loaded como cpp-studio.js)
js/spice/spice-netlist-editor.js   # Editor de texto .cir + syntax highlight + diretivas
js/spice/spice-schematic.js        # Canvas de esquemático, símbolos, rotação, junções T, OSNAP
js/spice/spice-netlist-gen.js      # Union-Find, ERC, gerador de netlist e parser de erros
js/spice/spice-waveforms.js        # Waveform Viewer em Canvas 2D (Min-Max, Bode, cursores, FFT)
js/spice/spice-engine-adapter.js   # Interface única: Worker WASM + Bridge Local
js/spice/spice-worker.js           # Web Worker do ngspice WASM
vendor/ngspice-wasm/               # Carregado SOB DEMANDA (fora do PRECACHE_ASSETS inicial!)
server/spice_bridge.py             # (Opcional) bridge ou módulo importado pelo cpp_bridge.py
```

---

## 9. Roadmap Realista por Fases

| Fase | Entrega Concreta | Esforço | Critério de Sucesso |
| :--- | :--- | :---: | :--- |
| **Fase 0 — Prova de Conceito (PoC)** | Rodar um netlist RC fixo em `ngspice` WASM (`eecircuit-engine` ou build próprio) dentro de um Web Worker e plotar num `<canvas>` simples fora do app ou numa aba experimental. | **Baixo** | Medir tamanho real baixado, tempo de boot, compatibilidade no PC **e no celular/tablet**, e checar ausência de erro de COOP/COEP. |
| **Fase 1 — MVP "Netlist + Waveform Viewer"** | Aba `SPICE Studio` (*lazy-loaded*), editor `.cir`, biblioteca de exemplos (RC, RLC, retificador, divisor, amp-op), execução em Worker (`.op`, `.dc`, `.ac`, `.tran`), **Waveform Viewer em Canvas 2D** (pan/zoom, múltiplos painéis, Bode dB/fase, 2 cursores, export CSV/PNG), persistência em `PaperDashDB` v8. | **Médio** | Já é 100% útil para estudo real e eletrônica com PDF em Split View! *(Ótimo ponto de parada se você preferir escrever netlists/pedir netlists à IA).* |
| **Fase 2 — Editor de Esquemático 2D + Sondas** | Biblioteca inicial de símbolos SVG (R, L, C, V/I independentes e controladas, Diodo, Zener, BJT, MOSFET, Op-Amp, Chave `SW`, GND, Net Label), grade fixa, **rotação 90° e flip**, fios ortogonais com **junção T**, extrator Union-Find + ERC, sondas clicáveis no fio/componente, geração bidirecional Esquemático → Netlist. | **Alto** | Desenhar um filtro RC, retificador ou amplificador no mouse/tablet, clicar em Simular e clicar no fio para ver a forma de onda. |
| **Fase 3 — Bridge Local (`ngspice` / `LTspice` / `QSPICE`) + Modelos `.lib`** | Detecção automática em `/health`, execução nativa rápida com `.raw` binário + decimação no servidor, gerenciador de bibliotecas `.lib`/`.sub` no `IndexedDB`, análise `.step`/paramétrica, **FFT/THD**, métricas RMS/Avg/Pk-Pk e expressões matemáticas de onda. | **Médio–Alto** | Simular conversores chaveados e circuitos grandes em velocidade nativa e reutilizar modelos de fabricantes (ou rodar LTspice/QSPICE no PC). |
| **Fase 4 — Recursos Avançados (Opcional)** | Subcircuitos hierárquicos (`.subckt`), miniatura SVG/card embarcado na Lousa (`spice-circuit`), **geração de circuitos por IA via JSON**, e experimentação de **C-Block / controle digital** (co-simulação `libngspice` + `g++` ou solver de chaves ideais estilo PSIM). | **Muito Alto** | Fluxo próximo de um laboratório completo de engenharia dentro do PaperDash. |

---

## 10. Riscos, Mitigações e Checklist de Decisões

### Principais riscos e como mitigar
| Risco | Impacto | Mitigação |
| :--- | :---: | :--- |
| Escopo explodir tentando clonar LTspice inteiro | Alto | Começar pela **Fase 1 (Netlist + Waveform Viewer)** — entrega valor imediato antes do esquemático. |
| `ngspice` WASM inflar o PWA / quebrar no mobile | Alto | *Lazy load* fora do `PRECACHE_ASSETS`, cache opt-in ("baixar motor offline"), testar cedo no dispositivo móvel real. |
| Bugs sutis na extração de netlist (junção T, pino invertido, `M` vs `MEG`) | Alto | Testes unitários automatizados em Node para `spice-netlist-gen.js` + visualização sempre acessível do netlist gerado + ERC antes de rodar. |
| Travamento do browser em transientes longos | Médio | Web Worker com cancelamento por `terminate()`, decimação Min-Max no `<canvas>`, presets com `max_step` razoável. |
| Convergência frustrante em eletrônica de potência | Médio–Alto | Presets `method=gear` / tolerâncias, tradução amigável dos erros do `ngspice`, bridge local opcional para LTspice/QSPICE. |
| Quebra de `board-editor.js` existente | Médio | Isolar o simulador em `js/spice-studio.js` em vez de empilhar dentro do `BoardEditor`. |
| Execução arbitrária via `.control`/`shell` no bridge local | Alto | Bloquear comandos `shell`/`system` e `.include` fora do `tmpdir` da sessão. |

### Decisões que você precisa tomar antes de começar
1. **Qual é o foco principal de uso?**
   * *Circuitos gerais / analógicos / estudo de artigos* → priorizar **`ngspice` WASM (C1) + Bridge `ngspice` (C2)**.
   * *Eletrônica de potência / chaveamento rápido / controle (estilo PSIM)* → considerar forte investimento no **Bridge Local (C2/C3 para LTspice/QSPICE)** ou um **solver complementar de chaves ideais (C4)** em vez de depender só de `ngspice` WASM.
   * *Compatibilidade com projetos `.asc` / `.qsch` que você já tem no PC* → priorizar **Caminho 3 (Bridge + LTspice/QSPICE)** logo após o Waveform Viewer.
2. **Você faz questão de rodar 100% no celular/tablet offline, ou o uso pesado será no PC?**
   * Se **PC + tablet offline** → Caminho 5 (WASM single-thread *lazy* + Bridge opcional).
   * Se **quase só PC** → Caminho 2 (ou 2 + 3) já entrega velocidade muito superior com zero peso no app.
3. **Prefere começar com editor de netlist (Fase 1, entrega rápida) ou ir direto ao esquemático visual?**
   * Ir pela **Fase 1 primeiro** reduz drasticamente o risco porque valida engine + parser `.raw` + Waveform Viewer em `<canvas>` antes de enfrentar rotação, junções T e Union-Find.
4. **Onde você prefere que o simulador viva na UI?**
   * Aba própria `SPICE Studio` (recomendado) vs. integração dentro da Lousa.

---

## 11. Conclusão

Colocar um simulador SPICE dentro do PaperDash é **totalmente viável** e tem enorme sinergia com o propósito do projeto (estudo ativo de artigos em PDF, anotações em Markdown/LaTeX, lousa visual e bridge local em Python).

O caminho mais inteligente e seguro é **não** tentar construir um clone monolítico de LTspice/QSPICE/PSIM dentro do `BoardEditor` de uma vez. Em vez disso:

1. Faça uma **PoC rápida** validando **`ngspice` WASM single-thread (`eecircuit-engine` ou build próprio)** em um **Web Worker**, carregado sob demanda (sem inchar os 5,8 MB atuais de `vendor/` nem esbarrar em COOP/COEP no GitHub Pages).
2. Construa primeiro o **Waveform Viewer em `<canvas>`** + **Editor de Netlist** em um módulo dedicado (`js/spice-studio.js`).
3. Em seguida, adicione o **Editor de Esquemático 2D** (grade elétrica, rotação 90°/espelhamento, junções T, Union-Find e sondas clicáveis), reaproveitando os conceitos de OSNAP e portas que você já domina em `board-cad.js` e `board-custom-shapes.js`.
4. Por fim, plugue o **Bridge Local opcional** (`ngspice` nativo e, se fizer sentido para o seu fluxo de eletrônica de potência, `LTspice`/`QSPICE` em modo batch) usando a mesma arquitetura que já sustenta o `C/C++ Studio` hoje.

---

## 12. Referências Técnicas Consultadas

* **ngspice (Modified BSD):** simulador SPICE open-source (sucessor Berkeley SPICE 3f5 + XSPICE + CIDER) e biblioteca compartilhada `libngspice` (`https://ngspice.sourceforge.io/`).
* **`eecircuit-engine` (MIT):** pacote npm que empacota `ngspice` compilado para WebAssembly (`https://www.npmjs.com/package/eecircuit-engine`, `https://github.com/eelab-dev/EEcircuit-engine`). Nota: bundle descompactado reportado em torno de ~39 MB em chunks *lazy*.
* **Cross-Origin Isolation / `SharedArrayBuffer` em sites estáticos:** `coi-serviceworker` (`https://github.com/gzuidhof/coi-serviceworker`) — usado como workaround em GitHub Pages quando WASM usa pthreads; evitável usando build single-thread.
* **Automação CLI de LTspice / QSPICE / PSIM:**
  * LTspice flags `-b` e `-Run` (`https://ltwiki.org/index.php?title=Command_Line_Switches`); biblioteca Python `spicelib` / `PyLTSpice` (`https://github.com/nunobrum/PyLTSpice`).
  * QSPICE CLI / `QUX.exe -Export` (`https://www.qorvo.com/design-hub/design-tools/interactive/qspice`).
  * Altair PSIM: ferramenta comercial com licenciamento restritivo (FlexNet/node-locked) que dificulta execução headless em Wine.
* **CircuitJS1 (Falstad):** simulador MNA em navegador (GPLv2/GPLv3) (`https://www.falstad.com/circuit/`).
* **Xyce (Sandia National Labs):** simulador SPICE paralelo em C++ (GPLv3) (`https://xyce.sandia.gov/`).
