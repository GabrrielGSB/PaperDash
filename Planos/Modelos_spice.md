# Plano Técnico — Gerenciador de **Modelos** e Editor de **Designs (CAD)** do `SPICE Studio`

> **Data:** 20/12/2026  
> **Objetivo:** Adicionar ao **SPICE Studio** um sistema completo de gerenciamento de **Modelos** (códigos SPICE `.model`/`.subckt`) e **Designs** (símbolos vetoriais customizados com portas tipadas), usando a mesma experiência de explorador de arquivos de **`Arquivos`** ([spice-examples-explorer.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-examples-explorer.js)) e **reutilizando explicitamente as ferramentas CAD da Lousa** ([board-cad.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/board-editor/board-cad.js) e [board-custom-shapes.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/board-editor/board-custom-shapes.js)).

---

## 1. Visão Geral e Princípios de Arquitetura

### 1.1 Requisitos Essenciais
1. **Novo botão `Modelos`** na barra superior do `SPICE Studio`, abrindo uma **janela flutuante arrastável e redimensionável** (mesmo padrão `.spice-float-win` de `Arquivos` e `Netlist`).
2. **Duas pastas raiz criadas por padrão (*seed* inicial):**
   - `Códigos de Modelos` (arquivos `model_code`)
   - `Designs` (arquivos `model_design`)
3. **Subpastas por categoria (espelho do menu circular do `SPICE Studio`):**
   - Tanto em `Códigos de Modelos` quanto em `Designs`, criar inicialmente subpastas para cada categoria definida em [spice-symbols.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-symbols.js):
     - `Passivos`
     - `Fontes`
     - `Semicondutores`
     - `Controle`
     - `Analógico`
     - `Conexões`
     - `Subcircuitos`
4. **Regra de Vinculação Global por Nome (Independente de Pasta):**
   - Um arquivo `model_code` e um arquivo `model_design` são ligados **exclusivamente** pelo nome normalizado (`normalizeKey(name) = name.trim().toLowerCase()`).
   - **Não importa** em qual pasta ou subpasta cada arquivo esteja (podem estar em pastas diferentes, em subpastas customizadas ou na mesma pasta).
   - **Validação de unicidade:**
     - `0` designs com o mesmo nome → status `sem design` (aviso visual; usa símbolo genérico/fallback se for simulado).
     - `1` design com o mesmo nome → status `vinculado ✓` (o modelo obedece exatamente ao `svgBody` e às `pins[]` daquele design).
     - `>1` designs com o mesmo nome → status `conflito (duplicado)` (bloqueia vínculo automático e exige renomear ou remover a duplicata).
5. **Visualização distinta por tipo de arquivo:**
   - **Arquivo de código (`model_code`):** ícone de documento com a palavra **`model`** embutida dentro do ícone + nome do modelo abaixo + indicador discreto do status de vínculo.
   - **Arquivo de design (`model_design`):** card maior exibindo **o formato real do componente** (renderização SVG do `svgBody` + pinos) junto com o nome abaixo.
6. **Duas janelas flutuantes de edição (arrastáveis e redimensionáveis):**
   - **Duplo clique em `model_code`:** abre o **Editor de Código do Modelo** (texto `.model` / `.subckt`, destaque de sintaxe, validação, botões **Salvar** e **Sair**).
   - **Duplo clique em `model_design`:** abre o **Editor de Design do Modelo**, **reaproveitando explicitamente as ferramentas CAD da Lousa** + portas tipadas (`entrada`, `saída`, `configuração`).
7. **Operações completas de gerenciador de arquivos:**
   - Arrastar e soltar (*drag & drop*): mover arquivos entre pastas, mover pastas para dentro de outras pastas (**juntar pastas** com opção de mesclar ou aninhar) e bloqueio automático de ciclos (`isDescendant`).
   - Botão direito (menu de contexto): **Novo arquivo de modelo**, **Novo arquivo de design**, **Nova pasta**, **Renomear**, **Duplicar**, **Excluir**.

### 1.2 Diagrama da Arquitetura

```mermaid
flowchart TB
  subgraph STUDIO["SPICE Studio (js/spice-studio.js)"]
    BTN["Botão 'Modelos' na .spice-topbar"]
    SCH["Esquemático (spice-schematic.js)"]
    GEN["Gerador de Netlist (spice-netlist-gen.js)"]
    SYM["Registro de Símbolos (spice-symbols.js)"]
  end

  subgraph EXPLORER["Janela Flutuante: Modelos (spice-models-explorer.js)"]
    ROOT_CODE["Pasta: Códigos de Modelos<br/>(Passivos, Fontes, Semicondutores, ...)"]
    ROOT_DESIGN["Pasta: Designs<br/>(Passivos, Fontes, Semicondutores, ...)"]
    BIND["Resolvedor Global de Vínculo<br/>normalizeKey(name) -> model <-> design"]
  end

  subgraph EDITORS["Janelas Flutuantes de Edição"]
    CODE_ED["Editor de Código do Modelo<br/>(spice-model-code-editor.js)<br/>Salvar | Sair | Validação .model/.subckt"]
    DES_ED["Editor de Design CAD<br/>(spice-design-editor.js)<br/>Portas: Entrada | Saída | Configuração"]
  end

  subgraph BOARD_CAD["Reuso Explícito da Lousa"]
    CAD["js/board-editor/board-cad.js<br/>(Snap, Ortho, Polar, Offset, Trim, Fillet)"]
    SHP["js/board-editor/board-custom-shapes.js<br/>(Primitivas SVG, UI de ferramentas CAD, compilação)"]
  end

  subgraph STORE["Persistência Offline"]
    IDB[("IndexedDB PaperDashDB<br/>store: spice_models_tree / spice_models")]
    LS[("localStorage (espelho síncrono leve)")]
  end

  BTN --> EXPLORER
  ROOT_CODE <--> BIND
  ROOT_DESIGN <--> BIND
  ROOT_CODE -->|"Duplo clique"| CODE_ED
  ROOT_DESIGN -->|"Duplo clique"| DES_ED
  DES_ED -->|"Reaproveita engine + UI CAD"| BOARD_CAD
  BIND -->|"Compila e registra"| SYM
  SYM --> SCH
  CODE_ED --> GEN
  EXPLORER <--> STORE
```

---

## 2. Mapa de Arquivos (Novos e Modificados)

### 2.1 Arquivos novos a criar
```text
js/spice/
  spice-models-explorer.js       # Janela/gerenciador de arquivos (pastas, D&D, menu contexto, vínculo global)
  spice-model-code-editor.js     # Janela flutuante de edição de texto (.model/.subckt) com Salvar/Sair
  spice-design-editor.js         # Janela flutuante de edição CAD do símbolo + portas tipadas
tests/spice/
  models-explorer.test.mjs       # Testes de árvore, merge de pastas, vínculo global, validação e compilação SVG
```

### 2.2 Arquivos existentes a modificar
| Arquivo | Alteração exata |
| :--- | :--- |
| [js/app.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/app.js) | Incluir os 3 novos scripts em `SPICE_STUDIO_SCRIPTS` (antes de `spice-studio.js`). Opcionalmente estender `PaperDashDB` ou reutilizar a store `spice_models` já existente para persistir a árvore completa. |
| [js/spice-studio.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice-studio.js) | Adicionar botão **`Modelos`** em `.spice-topbar`, janela flutuante `#spice-models-win` (usando `bindFloatingWindowDrag`) e sincronização automática com `SpiceSymbols` / `SpiceSchematic` / `SpiceNetlistGen`. |
| [js/spice/spice-symbols.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-symbols.js) | Estender `registerCustomSymbol()` para aceitar `category`, `ports[]` tipadas (`input`, `output`, `config`), `modelName`, `labelOffset`, `valueOffset` e suportar remoção/renomeação (`unregisterCustomSymbol(kind)`). |
| [js/spice/spice-netlist-gen.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-netlist-gen.js) | Resolver definições `.model` / `.subckt` vindas do `SpiceModelsExplorer` (ignorando pastas; buscando por nome normalizado), injetando-as automaticamente no netlist e respeitando a ordem de pinos definida nas portas do design. |
| [js/spice/spice-schematic.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-schematic.js) | Atualizar paleta/menu circular ao salvar um modelo/design (`refreshPalette()`), e renderizar cores/marcadores sutis das portas tipadas quando em modo de edição/conexão. |
| [styles.css](file:///home/gabriel/Área%20de%20trabalho/PaperDash/styles.css) | Estilos `.spice-models-*`, card de arquivo `model` com selo interno, card ampliado de preview SVG de design, badges de vínculo e adaptação do layout CAD dentro da janela flutuante (modo claro e escuro). |

---

## 3. Contratos de Dados e Persistência

### 3.1 Estrutura da Árvore (`spice_models_tree_v1`)
Espelha o padrão já validado em [spice-examples-explorer.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-examples-explorer.js) (flat list com `parentId`, facilitando *drag & drop*, mesclagem de pastas e prevenção de ciclos):

```json
{
  "schema_version": "1.0",
  "updated_at": "2026-12-20T22:30:00.000Z",
  "items": [
    {
      "id": "fld_root_codes",
      "type": "folder",
      "name": "Códigos de Modelos",
      "parentId": null,
      "role": "codes_root",
      "system": true,
      "category": null
    },
    {
      "id": "fld_root_designs",
      "type": "folder",
      "name": "Designs",
      "parentId": null,
      "role": "designs_root",
      "system": true,
      "category": null
    },
    {
      "id": "fld_code_semi",
      "type": "folder",
      "name": "Semicondutores",
      "parentId": "fld_root_codes",
      "category": "Semicondutores",
      "system": false
    },
    {
      "id": "mdl_1n4148",
      "type": "model_code",
      "name": "D1N4148",
      "parentId": "fld_code_semi",
      "code": ".model D1N4148 D(Is=2.52n Rs=0.568 N=1.752 Cjo=4p M=0.4 tt=20n)\n",
      "spiceKind": "model",
      "prefix": "D",
      "extractedPins": ["A", "K"],
      "extractedParams": ["Is", "Rs", "N", "Cjo", "M", "tt"],
      "encrypted": false,
      "updated_at": "2026-12-20T22:30:00.000Z"
    },
    {
      "id": "des_1n4148",
      "type": "model_design",
      "name": "D1N4148",
      "parentId": "fld_des_semi",
      "gridSize": 20,
      "shapes": [
        { "kind": "line", "x1": 0, "y1": -40, "x2": 0, "y2": -10, "strokeWidth": 2 },
        { "kind": "polyline", "points": [[-12, -10], [12, -10], [0, 10], [-12, -10]], "strokeWidth": 2 },
        { "kind": "line", "x1": -12, "y1": 10, "x2": 12, "y2": 10, "strokeWidth": 2 },
        { "kind": "line", "x1": 0, "y1": 10, "x2": 0, "y2": 40, "strokeWidth": 2 }
      ],
      "ports": [
        { "id": "p1", "name": "A", "role": "input", "order": 0, "x": 0, "y": -40, "side": "top" },
        { "id": "p2", "name": "K", "role": "output", "order": 1, "x": 0, "y": 40, "side": "bottom" }
      ],
      "labelAnchor": { "x": 20, "y": -4, "anchor": "start" },
      "valueAnchor": { "x": 20, "y": 9, "anchor": "start" },
      "svgBody": "<path .../>",
      "updated_at": "2026-12-20T22:30:00.000Z"
    }
  ]
}
```

### 3.2 Semântica das Portas Tipadas (`ports[].role`)
| `role` | Cor guia no editor CAD | Finalidade | Mapeamento no SPICE |
| :--- | :---: | :--- | :--- |
| **`input`** | Azul (`#2563eb`) | Porta de entrada elétrica do componente | Pino elétrico na ordem `order` (ex.: `IN+`, `IN-`, `A`, `G`, `B`) |
| **`output`** | Verde (`#16a34a`) | Porta de saída elétrica do componente | Pino elétrico na ordem `order` (ex.: `OUT`, `K`, `D`, `C`) |
| **`config`** | Âmbar (`#d97706`) | Porta de configuração / referência / parâmetro auxiliar | Pino de controle (se conectado no esquemático) ou parâmetro editável do modelo (ex.: `Vt`, `Gain`, `Ref`) |

> **Regra obrigatória de grade:** todas as portas (`x`, `y`) são forçadas para múltiplos inteiros de `GRID = 20` (`snapToGrid(v, 20)`), garantindo encaixe perfeito com os fios do esquemático e com o `UnionFind` de [spice-netlist-gen.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-netlist-gen.js).

### 3.3 Estratégia de Persistência
- **Primária:** `IndexedDB` (`PaperDashDB`, reutilizando a store `spice_models` já existente com uma chave mestre ou um registro por item).
- **Espelho síncrono:** `localStorage` (`paperdash_spice_models_tree_v1`) para manter consistência imediata ao recarregar a página (`F5`) ou trocar de aba, no mesmo padrão já adotado em `spice-studio.js`.
- **Seed idempotente:** na primeira abertura, semear as duas pastas raiz + subpastas de categoria + cópias iniciais dos símbolos padrão (`resistor`, `capacitor`, `inductor`, `vsource`, `isource`, `diode`, `zener`, `bjt_npn`, `bjt_pnp`, `mos_n`, `mos_p`, `sw_v`, `opamp_ideal`) com seus respectivos `model_code` e `model_design`.

---

## 4. Detalhamento dos Módulos

### 4.1 Resolvedor Global de Vínculo (`resolveModelBindings`)
Função pura dentro de `spice-models-explorer.js` (testada em Node!):

```js
function normalizeNameKey(name) {
  return String(name || "").trim().toLowerCase();
}

function resolveModelBindings(items) {
  const designsByName = new Map(); // key -> Array<design>
  const codesByName = new Map();   // key -> Array<code_file>

  for (const it of items) {
    const key = normalizeNameKey(it.name);
    if (!key) continue;
    if (it.type === "model_design") {
      if (!designsByName.has(key)) designsByName.set(key, []);
      designsByName.get(key).push(it);
    } else if (it.type === "model_code") {
      if (!codesByName.has(key)) codesByName.set(key, []);
      codesByName.get(key).push(it);
    }
  }

  // Para cada model_code:
  // - designs.length === 1 -> status: "linked", design: designs[0]
  // - designs.length === 0 -> status: "missing_design", design: null
  // - designs.length > 1   -> status: "duplicate_design", design: null
  // Para cada model_design:
  // - codes.length === 1   -> status: "linked", model: codes[0]
  // - duplicate design     -> status: "duplicate_design"
  // - codes.length === 0   -> status: "orphan_design"
}
```
- **Sempre que um item é criado, renomeado, editado ou excluído**, `resolveModelBindings(items)` é recalculado e o registro em `SpiceSymbols` é sincronizado imediatamente.

### 4.2 Gerenciador de Arquivos (`js/spice/spice-models-explorer.js`)
Interface consistente com `Arquivos` ([spice-examples-explorer.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/spice/spice-examples-explorer.js)):
- **Barra de navegação:** breadcrumb clicável (`Modelos / Designs / Semicondutores`), botão `↑ Voltar`, campo de busca global (ignora pastas e acha pares rapidamente), botões `+ Pasta`, `+ Modelo`, `+ Design`.
- **Grade de itens:**
  - **Pasta:** ícone de pasta + nome + contador de itens dentro.
  - **Arquivo de código (`model_code`):**
    ```text
    ┌─────────┐
    │  ┌───┐  │   <- SVG de arquivo dobrado
    │  │mod│  │   <- texto "model" centralizado dentro do ícone
    │  │el │  │
    │  └───┘  │
    │ D1N4148 │   <- nome do modelo
    │  ● ok   │   <- badge discreto (verde: vinculado | âmbar: sem design | vermelho: conflito)
    └─────────┘
    ```
  - **Arquivo de design (`model_design`):**
    - Card maior (ex.: `118px × 118px` vs `92px × 92px` do código).
    - `<svg viewBox="-56 -56 112 112">` renderizando ao vivo o `svgBody` do componente + bolinhas coloridas discretas nas portas (`input`/`output`/`config`).
    - Nome do design abaixo + badge de status de vínculo.
- **Drag & Drop:**
  - Arrastar `model_code` ou `model_design` para qualquer pasta move `parentId`.
  - Arrastar uma **pasta A** sobre uma **pasta B** abre menu rápido:
    - **Mover para dentro** (`A.parentId = B.id`, validando `!isDescendant(B, A)`).
    - **Juntar pastas (Mesclar conteúdo)** (move todos os filhos diretos de `A` para `B`, mantendo ou removendo `A`).
- **Menu de Botão Direito (Contexto):**
  - No fundo vazio da pasta atual:
    - `Novo arquivo de modelo` (cria `model_code` e já abre o editor de texto).
    - `Novo arquivo de design` (cria `model_design` e já abre o editor CAD).
    - `Nova pasta`.
  - Sobre um arquivo (`model_code` / `model_design`):
    - `Abrir editor`
    - `Ir para par vinculado` (pula direto para a pasta do arquivo par com o mesmo nome, se existir!)
    - `Renomear`
    - `Duplicar`
    - `Excluir`
  - Sobre uma pasta:
    - `Abrir`, `Renomear`, `Excluir` *(pastas raiz `system: true` não podem ser excluídas)*.

### 4.3 Editor de Código do Modelo (`js/spice/spice-model-code-editor.js`)
Janela flutuante arrastável e redimensionável (`.spice-float-win`, `z-index: 980`):
- **Cabeçalho draggable:** `Código do Modelo — <nome>` + badge `● alterado` quando *dirty*.
- **Área principal:**
  - `<textarea>` monoespaçada com numeração de linhas e destaque de sintaxe SPICE (reutilizando `SpiceNetlistEditor.highlightNetlist()`).
  - Barra lateral/rodapé compacto de **Análise em Tempo Real**:
    - Detecta `.model <NOME> <TIPO>(...)` ou `.subckt <NOME> <PINO1> <PINO2> ...`.
    - Mostra **pinos extraídos** e **parâmetros detectados**.
    - Verifica se o nome interno (`.model NOME` / `.subckt NOME`) diverge do nome do arquivo.
    - Verifica compatibilidade com o `model_design` vinculado (ex.: `⚠️ O código .subckt declara 3 pinos, mas o design "X1" possui 4 portas`).
    - Detecta modelos criptografados (`$ENCRYPTED`, etc.).
- **Botões obrigatórios no rodapé:**
  - **`Sair`**: fecha a janela (se houver alterações não salvas, pede confirmação `Salvar / Descartar / Cancelar`).
  - **`Salvar`**: grava o código, atualiza `extractedPins` / `extractedParams`, recalcula vínculos globais, atualiza `SpiceSymbols` e mostra toast de confirmação.

### 4.4 Editor de Design com Reuso Explícito das Ferramentas CAD da Lousa (`js/spice/spice-design-editor.js`)
Janela flutuante arrastável e redimensionável (`.spice-float-win`, `width: 900px; height: 620px; z-index: 990`):

> **Reuso explícito da Lousa:** este editor **não reimplementa** matemática nem UI CAD do zero. Ele reutiliza diretamente os módulos já existentes da Lousa:
> - **`js/board-editor/board-cad.js`** (`window.BoardCad`):
>   - Grade / Snap magnético / *Snap to Endpoint / Midpoint / Center / Intersection*.
>   - Modo **Ortho** (`F8`), **Polar** (`F10`), rastreamento angular e *Dynamic Input*.
>   - Operações geométricas CAD (Offset, Trim, Fillet, Extend, Mirror, Rotate, Array/Copy quando aplicável).
> - **`js/board-editor/board-custom-shapes.js`** (`window.BoardCustomShapes`):
>   - Primitivas vetoriais compatíveis (`line`, `polyline`, `rect`, `circle`, `arc`, `path`/Bézier).
>   - **Mesma barra/layout de ferramentas CAD** usada na Lousa para criar novas formas customizadas (copiando o mesmo conjunto visual de botões, ícones, atalhos e estado ativo — garantindo familiaridade total para o usuário!).
>   - Funções utilitárias de compilação SVG e normalização de bounding box.

**Extensões específicas de eletrônica sobre o CAD da Lousa:**
1. **Ferramentas de Portas Tipadas** (destacadas na paleta lateral/superior do editor):
   - **➕ Porta de Entrada (`input`):** bolinha + seta azul (`#2563eb`).
   - **➕ Porta de Saída (`output`):** bolinha + seta verde (`#16a34a`).
   - **➕ Porta de Configuração (`config`):** losango/pino âmbar (`#d97706`).
   - Clique na área CAD encaixa automaticamente a porta em `GRID = 20`.
   - Duplo clique na porta edita `name` (ex.: `IN+`, `OUT`, `Vt`), `role` (`input`/`output`/`config`) e `order` (posição exata no netlist `.subckt`).
2. **Lista lateral de Portas (reordenável):**
   - Exibe `0: A (Entrada)`, `1: K (Saída)`, `2: REF (Configuração)`.
   - Permite subir/descer ordem para bater exatamente com a ordem de nós esperada pelo SPICE (ex.: BJT `[C, B, E]`, MOSFET `[D, G, S]`).
3. **Âncoras de Rótulo:**
   - Opção visual para posicionar o ponto padrão onde aparecerão o **nome (`R1`)** e o **valor (`1k`)** no esquemático.
4. **Botões de Controle:**
   - **Testar Encaixe na Grade** (mostra preview em tamanho real sobre a grade `GRID = 20`).
   - **Sair** (com confirmação se houver alterações não salvas).
   - **Salvar Design**:
     - Compila todas as primitivas CAD em `svgBody` limpo (`stroke="currentColor"`, `fill="none"`).
     - Extrai `ports[]` ordenadas por `order`.
     - Atualiza o `model_design`, dispara `resolveModelBindings()`, registra imediatamente o símbolo em `SpiceSymbols.registerCustomSymbol(...)` e atualiza a paleta/esquemático do `SPICE Studio`.

### 4.5 Regra de Carregamento Lazy do CAD da Lousa
No PaperDash, `board-cad.js` e `board-custom-shapes.js` podem não estar carregados se o usuário foi direto para o `SPICE Studio` sem abrir a Lousa antes.
- Criar helper `ensureBoardCadLoaded()` em `spice-design-editor.js` (reusando `loadScriptOnce()` de [js/app.js](file:///home/gabriel/Área%20de%20trabalho/PaperDash/js/app.js)):
  ```js
  async function ensureBoardCadLoaded() {
    if (!window.BoardCad) await window.loadScriptOnce("./js/board-editor/board-cad.js");
    if (!window.BoardCustomShapes) await window.loadScriptOnce("./js/board-editor/board-custom-shapes.js");
  }
  ```
- Assim, o boot do PaperDash **continua leve** (~5,8 MB) e as ferramentas CAD só são carregadas quando o usuário realmente abre o editor de design de um modelo!

---

## 5. Plano de Implementação em Fases

| Fase | Entregável | Principais Arquivos | Critério de Saída |
| :--- | :--- | :--- | :--- |
| **F1 — Dados e Explorador** | Botão `Modelos`, janela flutuante, seed das duas pastas raiz + subpastas de categoria, ícones distintos (`model` e preview SVG), D&D (mover + juntar pastas), menu de botão direito, `resolveModelBindings()`. | `js/spice/spice-models-explorer.js`, `js/spice-studio.js`, `styles.css` | Criar/arrastar/juntar pastas e ver badges de vínculo atualizando globalmente independente da pasta. |
| **F2 — Editor de Código** | Janela flutuante de edição de `.model`/`.subckt`, destaque de sintaxe, validação de pinos/parâmetros/conflito de nome, botões `Salvar` e `Sair`. | `js/spice/spice-model-code-editor.js` | Duplo clique em arquivo `model` edita, valida e salva com aviso de alterações pendentes. |
| **F3 — Editor de Design (CAD da Lousa)** | Reuso lazy de `board-cad.js` e `board-custom-shapes.js` com a mesma barra de ferramentas CAD da Lousa + portas tipadas (`input`, `output`, `config`), compilação `svgBody` e botões `Salvar` / `Sair`. | `js/spice/spice-design-editor.js` | Desenhar forma com ferramentas CAD da Lousa, posicionar portas na grade `20px`, salvar e ver preview SVG no card de Design. |
| **F4 — Integração com Simulador** | Vínculo real `model_code` + `model_design` → `SpiceSymbols.registerCustomSymbol()`, aparição no esquemático/menu circular e emissão correta no `SpiceNetlistGen`. | `js/spice/spice-symbols.js`, `js/spice/spice-netlist-gen.js`, `js/spice/spice-schematic.js`, `js/app.js` | Componente customizado criado em `Modelos` pode ser inserido no esquemático, ligado com fios e simulado com sucesso. |
| **F5 — Testes e Polimento** | Testes automatizados em Node, revisão de contraste claro/escuro e responsividade em janela flutuante. | `tests/spice/models-explorer.test.mjs` | Todos os testes de `node --test tests/spice/*.test.mjs` passando. |

---

## 6. Casos de Teste Obrigatórios (`tests/spice/models-explorer.test.mjs`)
1. **Seed inicial:** existem exatamente 2 pastas raiz (`Códigos de Modelos` e `Designs`), ambas com todas as subpastas de categoria do menu circular.
2. **Vínculo independente de pasta:** `model_code` em `Códigos de Modelos/Subcircuitos` e `model_design` em `Designs/Controle` com o mesmo nome (`MEU_BLOCO` e `meu_bloco`) resultam em status `linked`.
3. **Detecção de design duplicado:** dois arquivos `model_design` com o mesmo nome em pastas diferentes geram status `duplicate_design`.
4. **Detecção de modelo sem design:** `model_code` sem `model_design` correspondente gera status `missing_design`.
5. **Prevenção de ciclo em pastas:** mover ou mesclar uma pasta para dentro de um descendente dela mesma é bloqueado.
6. **Mesclagem (*merge*) de pastas:** juntar pasta A em pasta B preserva todos os arquivos e atualiza os `parentId` corretamente.
7. **Snap de portas:** portas tipadas (`input`, `output`, `config`) salvas no editor são garantidamente múltiplos de `GRID = 20`.
8. **Divergência de pinos:** alerta quando um `.subckt` declara `N` pinos mas o `model_design` vinculado tem `M !== N` portas.
