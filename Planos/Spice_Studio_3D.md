# Planejamento — Visualização e Editor 3D no SPICE Studio (Protoboard e PCB)

> **Situação:** Planejamento inicial em 26/12/2026. Nada implementado no app ainda.
> **Escopo principal:** Permitir que o usuário escolha montar e simular circuitos no **Esquemático 2D padrão** ou em um **Editor 3D realista** (começando por **Protoboard** e preparado estruturalmente para evoluir para **Placa de Circuito Impresso — PCB**).

---

## 1. Objetivo e Visão de Produto

Criar dentro do **SPICE Studio** uma bancada 3D onde o usuário interage com componentes com aparência real — resistores com faixas de cor, capacitores eletrolíticos e cerâmicos, LEDs que acendem com brilho proporcional à corrente, chaves tácteis clicáveis, transistores TO-92/TO-220, CIs DIP-8 e futuramente Arduino Uno — encaixados em uma protoboard de verdade, usando **o mesmo motor de simulação SPICE** (WASM offline, ponte nativa, simulação ao vivo e gráficos de onda) que já existe no PaperDash.

### O que o usuário precisa conseguir fazer
1. **Escolher o modo de trabalho:** alternar entre **Esquemático 2D** e **Bancada 3D (Protoboard)** no próprio SPICE Studio, mantendo a mesma barra de simulação, osciloscópio/formas de onda, netlist e log.
2. **Montar de forma intuitiva e fiel à vida real:** encaixar terminais nos furos da protoboard com *snap* automático, ver quais furos estão conectados internamente ao passar o mouse e ligar pontos com fios (*jumpers*) coloridos em arco 3D.
3. **Ver o circuito "ganhar vida":** no modo **Ao Vivo**, clicar em chaves físicas, ver LEDs acenderem conforme a corrente real calculada pelo `ngspice`, encostar a ponta de prova em qualquer furo ou pino para ler tensão/corrente e acompanhar as curvas no osciloscópio.
4. **Caminho limpo para PCB no futuro próximo:** estruturar pinos, encapsulamentos (*footprints*) e topologia elétrica de forma que a protoboard seja apenas o primeiro "suporte físico", permitindo adicionar placas FR-4 com trilhas em camadas depois sem reescrever os componentes.

### Fora do escopo inicial (MVP)
- Auto-posicionamento e auto-roteamento automático perfeito de um esquemático 2D arbitrário para protoboard (na Etapa 5 entra o fluxo estilo *ratsnest* / guia de montagem).
- Simulação térmica/fumaça física realista (no MVP, sobrecarga aparece como alerta visual discreto no componente).
- Exportação Gerber/Excellon completa (fica prevista na Etapa 6 — Modo PCB).

---

## 2. O que já existe no PaperDash vs. o que precisa ser criado

| Camada | Situação atual no projeto | Ação necessária |
| :--- | :--- | :--- |
| **Motor 3D (`vendor/three/`)** | **Já instalado e offline:** `three.module.js`, `three.core.js`, `OrbitControls.js`, `TransformControls.js`. | Reaproveitar diretamente via ES Modules, sem depender do kernel CAD (`replicad`). |
| **Padrão de Viewport 3D** | **Já validado** em `js/modulos/model3d/cena/viewport.js` (renderização *on-demand*, luz hemisférica + direcional, `viewcube.js`). | Criar viewport enxuto e dedicado ao SPICE 3D (sem ferramentas de CAD mecânico). |
| **Motor SPICE + Ao Vivo** | **Pronto e desacoplado do 2D:** `spice-engine-wasm.js`, `spice-engine-bridge.js`, `spice-live-core.js`, `spice-live.js`, `spice-waveforms.js`, `spice-probe.js`. | Consumir a netlist gerada pela protoboard 3D e devolver tensões/correntes para atualizar LEDs e sondas. |
| **Extrator de Netlist (`UnionFind`)** | **Pronto para 2D** em `js/modulos/spice/netlist/spice-netlist-gen.js`. | Criar `spice-netlist-3d.js` reutilizando o mesmo `UnionFind` com as trilhas internas da protoboard e jumpers. |
| **Catálogo elétrico (`spice-symbols.js`)** | **Pronto (~21 tipos base)** com ordem exata de pinos SPICE e campos (`value`, `model` etc.). | Mapear cada `kind` para um gerador de malha 3D procedural (e encapsulamento físico). |
| **Menu Radial e Roda de Cores** | **Pronto** em `js/modulos/spice/esquematico/spice-radial.js` e `js/componentes/radial-sectors.js`. | Reaproveitar sobre o canvas 3D ao clicar com botão direito em componentes, fios ou furos. |
| **Persistência JSON (`spice-json-io.js`)** | **Pronto para 2D** (`components`, `wires`, `labels`, `analyses`). | Estender de forma retrocompatível com `mode` (`"2d" | "3d"`) e `scene3d`. |
| **Modelos 3D dos componentes** | **Já existem** em `js/componentes/eletronica-3d/`, feitos depois deste plano: resistores, capacitores, LEDs, transistores, CIs DIP, chaves, jumpers, protoboards de 830/400/170 pontos, Arduino Uno e módulos, com as texturas. `createComponent3D()` recebe um componente do SPICE. A Modelagem 3D já usa. | Reaproveitar. Falta conferir se as pernas aceitam qualquer par de furos (seção 4.1). |

---

## 3. Design da Tela e Experiência de Uso (UI/UX)

O visual segue a identidade atual do PaperDash (tema escuro `slate-950` / claro `slate-50`, acentos `indigo #4f46e5`, vidro sutil e superfícies limpas).

### 3.1 Layout da Tela Principal (Modo 3D)
- **Barra superior compacta (mesma do SPICE Studio):**
  - Seletor segmentado **`2D | 3D`** em destaque (com espaço reservado para **`PCB`** no futuro).
  - Botões principais **Simular** e **Ao Vivo** (idênticos ao 2D).
  - Controles rápidos de câmera: **Desfazer / Refazer**, **Modo Selecionar / Fio (Jumper) / Sonda**, **Preset de Câmera** (*Perspectiva*, *Topo 90°*, *Enquadrar circuito*) e **Configurações**.
- **Gaveta lateral flutuante de Componentes (recolhível):**
  - Busca rápida por nome ou categoria (*Passivos, Semicondutores, Fontes, CIs, Placas*).
  - Cards com **miniaturas 3D realistas** (geradas em cache por um mini-renderizador offscreen ou pré-renderizadas) para a pessoa reconhecer o componente como na vida real.
- **Palco 3D central (Bancada):**
  - Protoboard branca de 830 pontos (ou mini 400 pontos) apoiada sobre uma bancada escura minimalista com grade suave.
  - **Feedback de conectividade ao passar o mouse:** ao encostar o cursor (no modo Fio ou ao posicionar um componente) em um furo, os 5 furos da mesma coluna (ou toda a linha do barramento `+`/`-`) acendem com um contorno verde suave — eliminando a principal dificuldade de iniciantes em protoboard.
  - **Encaixe inteligente (*snap*):** ao arrastar um componente sobre a protoboard, aparece um fantasma translúcido com os terminais já dobrados até os furos correspondentes. Se algum furo estiver ocupado ou fora da placa, o destaque fica vermelho.
- **Menu Radial Contextual (`spice-radial.js`):**
  - Botão direito em um componente 3D abre o mesmo menu radial do PaperDash com: **Rotacionar (90°)**, **Valor / Modelo** (com ajuste rápido na roda do mouse, atualizando as faixas de cor do resistor na hora), **Cor** (para LEDs e jumpers), **Sonda** e **Excluir**.
- **Sobreposições flutuantes de medição:**
  - **Tooltip da ponta de prova 3D:** ao passar ou fixar a sonda em um furo/pino, exibe `V(nó)` e/ou `I(comp)` ancorado no ponto 3D projetado na tela.
  - **Osciloscópio / Formas de Onda:** reutiliza exatamente o painel flutuante `spice-waveforms.js` no canto inferior direito.

---

## 4. Arquitetura Técnica

```mermaid
flowchart LR
  subgraph UI["Interface SPICE Studio (js/modulos/spice/spice-studio.js)"]
    SW["Seletor de Modo<br/>2D | 3D (futuro: PCB)"]
    SCH2D["Esquemático 2D<br/>spice-schematic.js"]
    BB3D["Bancada 3D<br/>js/modulos/spice/3d/spice-3d-editor.js"]
  end

  SCH2D -->|"grade 2D"| NG2["spice-netlist-gen.js<br/>(UnionFind 2D)"]
  BB3D -->|"furos + jumpers"| NG3["spice-netlist-3d.js<br/>(UnionFind Protoboard)"]

  NG2 & NG3 -->|"Netlist SPICE + pinMap"| ENG["Motor SPICE<br/>WASM / Bridge / Ideal"]
  ENG -->|"curvas + frames ao vivo"| WF["spice-waveforms.js<br/>+ spice-probe.js"]
  ENG -->|"estado ao vivo (V, I)"| BB3D
  ENG -->|"estado ao vivo (V, I)"| SCH2D
```

### 4.1 Estratégia dos Modelos 3D: Procedural em Three.js primeiro
Em vez de depender de arquivos `.glb` pesados baixados da internet, a biblioteca inicial será **100% procedural em Three.js**:
- **Zero peso extra de assets:** todo o catálogo base ocupa poucos kilobytes de código JS e funciona 100% offline.
- **Totalmente paramétrico:**
  - **Resistor:** lê `comp.value` (`"220"`, `"4.7k"`, `"100k"`), calcula as 4 ou 5 faixas de cor EIA e pinta uma `CanvasTexture` em cache no corpo cerâmico.
  - **Pernas dobráveis:** os terminais são gerados com `TubeGeometry` entre o corpo do componente e as coordenadas exatas dos furos escolhidos (permitindo resistores/capacitores com espaçamento de 2, 3, 4 ou 5 furos).
  - **LEDs e Chaves:** materiais PBR (`MeshPhysicalMaterial` / `MeshStandardMaterial`) com `emissiveIntensity` ligado diretamente à corrente do `spice-live.js`, e êmbolo animado no clique da chave táctil.
- **Extensibilidade futura para `.glb`:** se no futuro você quiser importar modelos 3D externos complexos (ex.: módulos sensores ou placas detalhadas), basta adicionar `GLTFLoader.js` em `vendor/three/` como complemento opcional, mantendo os mesmos pontos de ancoragem de pinos (`pinOffsets`).

### 4.2 Modelo Elétrico da Protoboard (`spice-breadboard-model.js`, sem DOM)
Uma protoboard padrão de **830 pontos** (passo físico `2,54 mm` = 1 unidade de grade) possui:
- **2 barramentos superiores** (`top+`, `top-`): 2 seções de 25 furos (ou contínuos de 50 furos, configurável).
- **2 barramentos inferiores** (`bot+`, `bot-`): mesma regra.
- **Área central (colunas `1..63`):**
  - Lado superior: fileiras `A, B, C, D, E` (todos os 5 furos da mesma coluna `c` pertencem ao mesmo nó interno `col_top_${c}`).
  - Valeta central (espaçamento de `7,62 mm` = 3 passos, ideal para encaixar CIs DIP atravessando o canal).
  - Lado inferior: fileiras `F, G, H, I, J` (todos os 5 furos da mesma coluna `c` pertencem ao mesmo nó interno `col_bot_${c}`).

Na extração de netlist (`spice-netlist-3d.js`):
1. Inicializa o `UnionFind` unindo todos os furos de cada grupo interno da protoboard.
2. Para cada `jumper` (`{ from: holeIdA, to: holeIdB }`), executa `uf.union(holeIdA, holeIdB)`.
3. Para cada componente com `pinHoles: [hole0, hole1, ...]`, resolve o nó elétrico de cada pino na ordem exata definida em `spice-symbols.js`.
4. Identifica o nó de referência (`0` / Terra) a partir de um componente `ground`, do terminal `-` da fonte marcada como referência, ou do barramento `-` conectado à fonte — gerando avisos ERC claros se faltar referência `0` ou houver pino solto.

### 4.3 Contrato de Dados JSON (extensão retrocompatível)
Em `spice-json-io.js`, circuitos 2D antigos continuam abrindo sem alteração. Circuitos com modo 3D passam a incluir o bloco opcional `scene3d`:

```json
{
  "title": "LED com Resistor na Protoboard",
  "mode": "3d",
  "components": [],
  "wires": [],
  "scene3d": {
    "board": { "kind": "breadboard_830", "splitRails": false },
    "components": [
      {
        "id": "R1",
        "kind": "resistor",
        "package": "axial_025w",
        "value": "220",
        "pinHoles": ["c12_e", "c16_e"],
        "rot": 0
      },
      {
        "id": "D1",
        "kind": "led",
        "package": "led_5mm",
        "model": "LED_RED",
        "color": "#ef4444",
        "pinHoles": ["c16_d", "c17_d"]
      }
    ],
    "jumpers": [
      { "id": "J1", "from": "top_pos_10", "to": "c12_a", "color": "#ef4444", "lift": 1.0 },
      { "id": "J2", "from": "c17_a", "to": "top_neg_16", "color": "#1e293b", "lift": 1.0 }
    ],
    "camera": { "pos": [0, -140, 120], "target": [0, 0, 0] }
  }
}
```

### 4.4 Arquivos Novos e Arquivos Modificados

**Arquivos novos (`js/modulos/spice/3d/`):**
| Arquivo | Responsabilidade |
| :--- | :--- |
| `js/modulos/spice/3d/spice-breadboard-model.js` | Matemática pura da protoboard (830 e 400 pts): coordenadas físicas em mm, grupos elétricos internos, busca de furo mais próximo e validação de colisão. **Sem DOM** (testável em Node). |
| `js/modulos/spice/3d/spice-netlist-3d.js` | Extração de netlist SPICE e ERC a partir de `scene3d` usando `UnionFind` e `SpiceSymbols`. **Sem DOM**. |
| `js/modulos/spice/3d/spice-3d-viewport.js` | Cena Three.js dedicada, iluminação de bancada, `OrbitControls`, `InstancedMesh` dos furos, destaque de trilha no hover e renderização *on-demand*. |
| `js/modulos/spice/3d/spice-3d-editor.js` | Orquestrador do editor 3D: ferramentas (Selecionar, Inserir, Jumper, Sonda), *snap* nos furos, undo/redo, integração com `spice-radial.js` e callbacks `onChange` / `onLiveFrame`. |
| `tests/spice/spice-3d-netlist.test.mjs` | Testes automatizados da topologia da protoboard, curto-circuito, jumpers e geração de netlist. |

As texturas, a fábrica de componentes e os jumpers, que este plano previa em três arquivos novos, já estão em `js/componentes/eletronica-3d/`.

**Arquivos existentes que mudam:**
- `js/modulos/spice/spice-studio.js`: adiciona o seletor `2D | 3D`, carregamento *lazy* dos módulos `js/modulos/spice/3d/*`, alternância de palco e repasse dos frames do `spice-live.js` para o editor 3D.
- `js/modulos/spice/spice-json-io.js`: valida e preserva `mode` e `scene3d`.
- `css/modulos/spice/spice.css`: estilos da gaveta lateral 3D, badge de modo `2D | 3D` e tooltip da ponta de prova 3D.
- `js/modulos/spice/modulo.json`: inclui os novos scripts e garante que `vendor/three/` fique disponível quando o usuário abrir o modo 3D. Depois, rodar `py ferramentas/gerar_manifesto.py`, que refaz o `js/module-manifest.js`, e subir `CACHE_NAME` no `sw.js`.

---

## 5. Catálogo Inicial de Componentes 3D Realistas

| `kind` (`spice-symbols.js`) | Encapsulamento 3D | Detalhes realistas e feedback ao vivo |
| :--- | :--- | :--- |
| `resistor` | Axial 1/4W | Corpo bege/azul (filme metálico), faixas de cor geradas direto do `value`, terminais dobráveis (passo 2 a 6 furos). |
| `capacitor` | Eletrolítico radial / Disco cerâmico | Eletrolítico azul/preto com faixa negativa e tampa metálica ranhurada (para `>= 1u`); disco laranja para valores menores. |
| `inductor` | Bobina axial / toroide | Enrolamento de cobre esmaltado visível. |
| `led` | LED 5 mm translúcido | Cúpula acrílica com chanfro no cátodo (`K`), pino do ânodo (`A`) mais longo; **acende no modo Ao Vivo** conforme a corrente (e alerta se exceder ~30 mA). |
| `diode` / `zener` | DO-41 / Vidro DO-35 | Corpo preto com faixa prateada (diodo) ou corpo vidro alaranjado com faixa preta (Zener). |
| `bjt_npn` / `bjt_pnp` | TO-92 | Corpo meia-lua preto com serigrafia do modelo (`2N2222`, `BC547`) e 3 pinos (E, B, C) espaçados em 3 furos. |
| `mos_n` / `mos_p` | TO-220 | Corpo preto com aba metálica furada de dissipação e 3 pinos (G, D, S). |
| `opamp_ideal` | CI DIP-8 | Corpo preto com chanfro no pino 1, atravessa a valeta central da protoboard (`E` e `F`), serigrafia (`UA741` / `TL072`). |
| `sw_man` | Chave táctil 4 pinos / Slide | Botão quadrado que **afunda ao clicar** no modo Ao Vivo, alternando o estado da chave no `spice-live.js`. |
| `vsource` / `ground` | Módulo de alimentação / Bateria 9V | Conecta nos barramentos `+`/`-` da protoboard ou via fios flexíveis, com display mini mostrando a tensão configurada. |
| *Arduino Uno* (integração futura com `Planos/Feitos/Simulador_de_Arduino.md`) | Placa Uno azul com headers fêmea | Fica ao lado da protoboard na bancada; jumpers ligam os headers (`D0–D13`, `A0–A5`, `5V`, `GND`) diretamente aos furos da protoboard. |

---

## 6. Etapas de Implementação

### Etapa 0 — Bancada e Protoboard 830 pontos (Prova de Conceito)
- Criar `spice-breadboard-model.js` e `spice-3d-viewport.js`.
- Renderizar a protoboard 830 pontos com `InstancedMesh` para os 830 furos, serigrafia via `CanvasTexture`, `OrbitControls` e renderização *on-demand*.
- Implementar o destaque em tempo real da fileira/barramento eletricamente conectado ao passar o mouse sobre qualquer furo.
- **Critério de pronto:** abrir a cena 3D a 60 FPS estáveis, girar/aproximar sem lag e ver o destaque exato das conexões internas da protoboard.

### Etapa 1 — Motor de Conectividade e Netlist 3D (Sem DOM)
- Implementar `spice-netlist-3d.js` e `tests/spice/spice-3d-netlist.test.mjs`.
- Suportar múltiplos componentes, jumpers, barramentos contínuos/divididos e validações ERC (sem terra, curto entre terminais, furo duplicado).
- **Critério de pronto:** testes automatizados em Node gerando netlists válidas que simulam no `ngspice` (ex.: divisor de tensão, filtro RC, LED + resistor).

### Etapa 2 — Fábrica Procedural de Componentes 3D
> **Quase pronta (conferido em 27/12/2026):** a biblioteca `js/componentes/eletronica-3d/` já tem estes componentes. Resta conferir o critério de pronto e o que a tabela da seção 5 pede ao vivo.

- Usar `js/componentes/eletronica-3d/`, completando o que faltar.
- Cobrir os 10 componentes prioritários da tabela da seção 5 (resistor com código de cores, capacitor, LED, diodo, BJT, MOSFET, DIP-8, chave táctil, fonte/bateria e jumper em arco).
- **Critério de pronto:** todos os componentes renderizam com terminais alinhados no passo exato de `2,54 mm` da protoboard.

### Etapa 3 — Editor Interativo 3D e Integração no SPICE Studio
- Implementar `spice-3d-editor.js` e ligar o seletor `2D | 3D` em `spice-studio.js`.
- Inserir componente da gaveta lateral com *snap* nos furos, mover, rotacionar (`R`), esticar passo de terminais axiais, criar jumpers clicando de furo em furo, desfazer/refazer (`Ctrl+Z`/`Ctrl+Y`) e abrir o menu radial (`spice-radial.js`) com botão direito.
- Salvar e carregar circuitos 3D em `spice-json-io.js` e no `IndexedDB`.
- **Critério de pronto:** montar um circuito do zero na protoboard 3D, salvar, recarregar a página e rodar uma simulação `.tran` vendo as curvas no `spice-waveforms.js`.

### Etapa 4 — Simulação Ao Vivo e Pontas de Prova 3D
- Conectar os frames do `spice-live.js` ao `spice-3d-editor.js`:
  - LEDs variando brilho emissivo em tempo real;
  - clique na chave táctil alterando o estado durante a simulação;
  - ponta de prova 3D mostrando tensão/corrente no furo ou componente e adicionando a curva no osciloscópio ao clicar.
- **Critério de pronto:** circuito com fonte + chave + resistor + LED funcionando em tempo real na protoboard 3D com resposta visual imediata.

### Etapa 5 — Ponte 2D ↔ 3D (Guia de Montagem / *Ratsnest*)
- Permitir abrir um circuito criado no 2D dentro da bancada 3D no modo "Montar na Protoboard": os componentes do 2D aparecem na bandeja lateral e linhas finas elásticas (*ratsnest*) mostram quais pinos precisam ser conectados até toda a topologia bater com o esquemático.
- **Critério de pronto:** usuário monta na protoboard um circuito que projetou no 2D com conferência automática de ligações pendentes.

### Etapa 6 — Evolução para Modo PCB 3D (Futuro Próximo)
- Introduzir o suporte `pcb_fr4` substituindo a matriz fixa da protoboard:
  - dimensões configuráveis da placa FR-4 (verde, azul, preta ou branca), furos de fixação e serigrafia;
  - catálogo de *footprints* THT e SMD (0805, SOT-23, SOIC-8) reutilizando o mesmo mapeamento de pinos;
  - roteamento manual de trilhas de cobre em 2 camadas (Top/Bottom) + vias;
  - DRC básico (curto-circuito e folga mínima) e exportação futura para fabricação.

---

## 7. Performance e Boas Práticas no Three.js

- **Renderização sob demanda (*on-demand*):** igual ao `js/modulos/model3d/cena/viewport.js`, o `renderer.render()` só roda quando a câmera se move, o usuário interage ou chega um frame novo da simulação ao vivo (30 Hz). Com o circuito parado, o uso de GPU é **0%**.
- **Instancing para furos e pinos:** os 830 furos metálicos da protoboard usam um único `InstancedMesh` (1 *draw call* em vez de 830 objetos na cena).
- **Cache de geometrias e texturas:** dois resistores de `1k` compartilham a mesma `BufferGeometry` e a mesma `CanvasTexture`.
- **Integração com Modo Desempenho:** respeitar `prefers-reduced-motion` / redução de efeitos (desligando sombras suaves ou reduzindo `pixelRatio` para `1` em notebooks mais simples).

---

## 8. Riscos e Pontos de Atenção

| Risco | Impacto | Mitigação |
| :--- | :--- | :--- |
| **Colisão visual de fios (jumpers)** | Vários fios ligando a mesma região podem se atravessar. | Calcular altura do arco (`lift`) proporcional à distância e permitir arrastar o ponto de controle central do fio ou escolher roteamento ortogonal rente à placa. |
| **CIs e componentes com muitos pinos** | Alinhar manualmente 8 ou 14 pinos pode ser chato. | Tratar o componente inteiro como um bloco rígido que faz *snap* automático na valeta central da protoboard. |
| **Falta de referência `0` (GND)** | Iniciantes montam bateria + LED na protoboard sem colocar símbolo de "Terra". | No modo 3D, definir automaticamente o terminal `-` da primeira fonte de alimentação (ou o barramento `-` ligado a ela) como nó `0` quando não houver `ground` explícito, informando no log. |
| **Duplicação de `vendor/three/` no cache PWA** | O módulo `spice` hoje não declara `vendor/three/` em `js/modulos/spice/modulo.json`. | Referenciar `vendor/three/` como ativo compartilhado ou sob demanda nessa ficha (reaproveitando o cache já usado pelo `model3d`). |
