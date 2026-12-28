# Plano: Animações na Lousa

> **Situação:** Todas as etapas (1 a 7) concluídas em 27/12/2026 (`board-anim-core.js`, `board-anim-render.js`, `board-anim-presets.js`, `board-anim-ui.js`, `board-anim-timeline.js`, `board-anim-stage.js`, `board-anim-export.js`, `board-frames.js`, `collab.js`, `perf-monitor.js`, menu circular, barra de contexto, Configurações da Lousa e histórico `Ctrl+Z`/`Ctrl+Y`).
> **Direção:** um motor único baseado em faixas e quadros-chave (no mesmo espírito de `Planos/Animacao_3D.md`), oferecendo duas camadas integradas: **presets rápidos e passos de apresentação** para uso imediato e **linha do tempo completa** (quadros-chave, curvas, trajetórias e fórmulas) para controle total.
> **Próximo passo:** plano concluído — `node --check` (13 arquivos) e `node --test tests/board/animation.test.mjs` (13/13 testes) passaram em 27/12/2026; falta apenas validar visualmente os fluxos no navegador/tablet.

---

## 1. Objetivo e princípios

Permitir animar qualquer elemento da Lousa com controle completo sobre **o quê**, **quando**, **como**, **por quanto tempo** e **em qual ordem**, servindo tanto para estudos rápidos e apresentações de slides quanto para diagramas animados e vídeos explicativos.

O que a pessoa precisa conseguir:

1. Escolher um elemento (forma, post-it, texto, imagem, seta, traço, CAD, grupo ou região), aplicar uma animação pronta (entrada, ênfase, saída, desenho progressivo ou fluxo) e ajustar duração, atraso, curva e repetição.
2. Abrir a linha do tempo, mover o cursor para 2 s, arrastar/girar/redimensionar um elemento e gravar a pose ali como quadro-chave.
3. Editar quadros-chave livremente (arrastar, copiar, colar, inverter, duplicar, apagar) e escolher curvas (`linear`, `smooth`, `spring`, `bounce`, `elastic`, `hold` ou Bézier cúbica personalizada).
4. Desenhar trajetórias curvas na própria Lousa para o elemento percorrer, com opção de rotacionar seguindo a tangente.
5. Sincronizar múltiplos elementos, setas (presas que acompanham os nós automaticamente), traços à mão livre desenhados progressivamente e movimentos de câmera (`panX`, `panY`, `zoom`).
6. Usar animações em **etapas de apresentação** dentro das regiões/slides (`board-frames.js`), avançando passo a passo com cliques ou setas.
7. Exportar a animação de forma determinística (sem perder quadros) em **WebM / MP4**, **GIF animado** ou **sequência de PNGs**.

**Regra de ouro (não destrutiva):** *a Lousa nunca muda por causa da animação*. Enquanto toca ou está fora do repouso, a animação altera apenas a apresentação visual na tela (e na exportação). Parar ou sair do modo Animação devolve todos os elementos exatamente às suas coordenadas, rotações, estilos e opacidades originais.

---

## 2. Como está hoje

Auditoria feita nos arquivos atuais de `js/board-editor.js`, `js/board-editor/` e integrações relacionadas:

| Recurso | Onde está hoje | Situação / impacto para animações |
|---|---|---|
| Estado e persistência da Lousa | `js/board-editor.js` (`createEmptyBoard`, `normalize`, `scheduleSave`) | Guarda `nodes`, `arrows`, `strokes` e `cadShapes`. Ainda não existe `board.animations`. |
| Setas e âncoras | `js/board-editor/board-arrows.js` (`syncBoundArrows`) | Já calcula geometria e portas presas a nós. Precisa de um modo de renderização com *offsets* temporários sem mutar `board.arrows`. |
| Regiões e Apresentação | `js/board-editor/board-frames.js` (`startPresentation`, `showSlide`, `stepPresentation`) | Hoje apenas move a câmera entre regiões de mesmo tamanho com `transition` CSS de `0.45s`. Pode evoluir para disparar passos de animação por slide. |
| Rotação de elementos | `js/board-editor/board-rotate.js` | Já armazena `angle` em nós e grupos; precisa ser lida e composta sem sobrescrever o valor salvo. |
| Efeito 3D e padrões | `js/board-editor/board-elements.js` | Usa `box-shadow` / `filter: drop-shadow` para relevo 3D. Durante animações de movimento/escala, usar apenas `transform`/`opacity` mantém fluidez. |
| Menu circular | `js/board-editor/board-radial-menu.js` | Ponto natural para adicionar o item **Animar** (e subopções rápidas) no menu de contexto de qualquer seleção. |
| Colaboração em tempo real | `js/collab.js` (`COLS = ["nodes", "arrows", "strokes", "cadShapes"]`) | Ainda não sincroniza `animations`. Deverá incluir metadados ou coleção própria de faixas. |
| Monitor de desempenho | `js/perf-monitor.js` | Mede FPS, travadas e `document.getAnimations()`. Animações via `requestAnimationFrame` devem expor um resumo leve para aparecerem no monitor quando ativas. |
| Manifesto PWA | `js/module-manifest.js` / `tests/storage/build_manifest.py` | Novos scripts em `js/board-editor/` devem ser incluídos no manifesto gerado e o `sw.js` atualizado. |

---

## 3. Arquitetura e motor único

**Um motor só, com faixas e função pura `poseAt(t)`.** Tocar na Lousa, arrastar o cursor na linha do tempo, apresentar um slide e exportar quadro a quadro usam exatamente a mesma avaliação: *quanto vale cada propriedade no instante `t`?*

```mermaid
flowchart LR
  T["Linha do tempo / Passo<br/>instante t"] --> M["Motor board-anim-core.js<br/>avaliação por faixa"]
  M --> E["1. Expressões e presets"]
  E --> N["2. Nós e grupos"]
  N --> A["3. Setas (presas e livres)"]
  A --> S["4. Traços e CAD"]
  S --> C["5. Câmera (pan / zoom)"]
  C --> V["Tela, Apresentação<br/>ou Exportação"]
```

A ordem fixa garante determinismo total: uma seta presa a dois blocos sempre acompanha as posições já resolvidas no instante `t`, mesmo quando os blocos estão girando ou seguindo uma curva.

### Alvos e propriedades animáveis

| Tipo de alvo (`target.kind`) | Propriedades animáveis (`key`) | Técnica de renderização leve |
|---|---|---|
| `node` (formas, post-it, texto, imagem, blocos C++) | `x`, `y`, `w`, `h`, `angle`, `scaleX`, `scaleY`, `opacity`, `blur`, `color`, `textColor`, `shadow`, `pathProgress` | `transform` (`translate3d`, `rotate`, `scale`), `opacity`, `filter` (somente se usado) |
| `arrow` (retas, curvas, em L) | `x1`, `y1`, `x2`, `y2`, `opacity`, `width`, `drawProgress`, `flowOffset`, `pulse`, `color` | SVG `stroke-dasharray` / `stroke-dashoffset` para desenho progressivo e fluxo contínuo |
| `stroke` (caneta / marca-texto) | `dx`, `dy`, `angle`, `scale`, `opacity`, `drawProgress` | Revelação progressiva do traço (efeito escrita à mão) via `pathLength` / `stroke-dashoffset` |
| `cad` (esboço técnico) | `dx`, `dy`, `angle`, `scale`, `opacity`, `drawProgress`, `color` | Transformação SVG + desenho progressivo das linhas |
| `group` (grupo lógico) | `dx`, `dy`, `angle`, `scale`, `opacity` | Composição em torno do pivô do grupo sobre os membros |
| `camera` (viewport da Lousa) | `panX`, `panY`, `zoom` (ou foco em `nodeId` / `frameId`) | Atualiza `applyViewportTransform()` durante reprodução/apresentação |

### Catálogo de curvas (`ease`) e modos de repetição

- **Curvas prontas:** `linear`, `smooth` (ease-in-out cúbica), `in`, `out`, `in-out`, `hold` (degrau), `spring` (mola com amortecimento configurável), `bounce` (quique), `elastic` (elástico) e **Bézier cúbica personalizada** `[x1, y1, x2, y2]` editável visualmente.
- **Modos de repetição (`playback`):** `once` (uma vez), `loop` (contínuo), `pingpong` (vai e volta) e `repeat: N` (N repetições).
- **Direção e velocidade:** velocidade global de reprodução (`0.25×`, `0.5×`, `1×`, `1.5×`, `2×`) e inversão opcional por faixa (`reverse: true`).

---

## 4. Modelo de dados (`board.animations`)

Guardado no próprio registro da Lousa (junto com `nodes`, `arrows`, `strokes` e `cadShapes`), garantindo compatibilidade automática com salvamento local, backup JSON e histórico de versões. Quadros antigos sem `animations` continuam funcionando (tratados como `[]`).

```js
board.animations = [{
  id: "anim_1",
  name: "Explicação do Circuito",
  duration: 6.0,          // segundos
  fps: 30,                // usado no avanço quadro a quadro e exportação
  loop: "once",           // "once" | "loop" | "pingpong"
  repeatCount: 1,         // quando loop === "repeat"
  scope: { kind: "board", frameId: null }, // ou vinculado a um slide/região
  tracks: [
    // Faixa por quadros-chave (controle total)
    {
      id: "trk_1",
      target: { kind: "node", id: "node_a" },
      name: "Bloco Entrada",
      muted: false,
      locked: false,
      keys: [
        { t: 0.0, prop: "x", v: 120, ease: "smooth" },
        { t: 1.5, prop: "x", v: 420, ease: [0.22, 1, 0.36, 1] },
        { t: 0.0, prop: "opacity", v: 0, ease: "out" },
        { t: 0.6, prop: "opacity", v: 1, ease: "linear" }
      ],
      motionPath: {
        enabled: false,
        points: [],       // pontos de controle Bézier no espaço da Lousa
        orientToPath: false
      }
    },
    // Faixa por preset rápido (pode ser convertida em quadros-chave a qualquer momento)
    {
      id: "trk_2",
      target: { kind: "arrow", id: "arr_1" },
      preset: {
        id: "draw-arrow", // "fade-in" | "slide-in" | "pop" | "pulse" | "draw" | "flow" | ...
        category: "draw", // "enter" | "emphasis" | "exit" | "draw" | "motion"
        start: 0.8,
        duration: 1.0,
        ease: "smooth",
        repeat: 1,
        params: { direction: "left", distance: 48 }
      },
      trigger: { type: "after-previous", stepIndex: 1, delay: 0.1 }
    },
    // Faixa por fórmula (opcional, para oscilações contínuas e movimento paramétrico)
    {
      id: "trk_3",
      target: { kind: "node", id: "node_b" },
      expr: {
        dy: "sin(t * 2 * pi * 0.5) * 18",
        angle: "sin(t * pi) * 4"
      },
      muted: false,
      locked: false
    },
    // Faixa de câmera
    {
      id: "trk_4",
      target: { kind: "camera" },
      keys: [
        { t: 0.0, prop: "panX", v: 0, ease: "smooth" },
        { t: 0.0, prop: "panY", v: 0, ease: "smooth" },
        { t: 0.0, prop: "zoom", v: 1, ease: "smooth" }
      ]
    }
  ],
  marks: [
    { id: "mk_1", t: 1.5, name: "Entrada concluída", color: "#6366f1" }
  ]
}];
```

### Regras que evitam conflito

| Situação | Regra |
|---|---|
| Elemento apagado da Lousa | A faixa permanece na lista marcada como **"sem alvo"** (com opção de religar ou limpar) e não quebra a reprodução. |
| Seta presa a nós animados | A seta recalcula suas extremidades a partir das poses temporárias dos nós no instante `t`, sem gravar nada em `board.arrows`. |
| Grupo e filho ambos animados | O deslocamento/rotação/escala do grupo é composto sobre a pose local do filho. |
| Editar o modelo com o cursor fora de `0` | Fora do modo **Gravar poses**, o motor avisa e volta ao repouso antes de mutar o elemento original, impedindo que uma pose vire posição fixa. |
| Desfazer / refazer (`Ctrl+Z` / `Ctrl+Y`) | Alterações em `board.animations` usam passos próprios no histórico da Lousa, preservando clareza e integridade. |
| Modo **Animações desativadas** / `prefers-reduced-motion` | Ignora movimentos contínuos e transições longas, pulando direto para o estado final de cada passo na apresentação. |
| Backups antigos | `normalize` garante `board.animations = Array.isArray(rec.animations) ? rec.animations : []`. |

---

## 5. Interface e controle total

Seguindo o padrão visual atual do PaperDash: janelas flutuantes em vidro 3D (`.radial-ed-win`), botão de fechar no canto (`.radial-ed-close-btn`) e botões afundados no estilo do menu superior (`.nav-icon-3d.header-action-3d`).

### 5.1 Pontos de entrada

- **Menu circular (`board-radial-menu.js`):** item **Animar** ao clicar com botão direito em qualquer elemento, seleção múltipla, grupo ou região/slide.
- **Barra de contexto:** selo compacto indicando quantas animações/passos o elemento possui (clique abre o Inspetor).
- **Configurações da Lousa (`board-editor.js`):** interruptor `.opt-toggle` **Animações da Lousa** (liga/desliga globalmente) e atalho **Abrir linha do tempo**.

### 5.2 Inspetor rápido de elemento (camada fácil)

Janela compacta `.radial-ed-win` ancorada sem bloquear a Lousa:

- **Galeria de presets** em abas: *Entrada*, *Ênfase*, *Saída*, *Desenho/Fluxo* e *Movimento*, com prévia instantânea ao passar o mouse.
- **Controles de tempo:** *Início*, *Duração*, *Atraso*, *Curva (easing)*, *Repetição* (`uma vez`, `loop`, `ping-pong`, `N vezes`) e *Reverter*.
- **Gatilho de apresentação:** `Ao clicar`, `Com anterior`, `Após anterior`, `Ao entrar no slide` ou `Contínuo`.
- **Ordem do passo (`stepIndex`):** lista reordenável por arrasto dentro do slide atual.
- **Ação "Converter em quadros-chave":** expande qualquer preset em quadros editáveis na linha do tempo para ajuste fino.

### 5.3 Linha do tempo completa (controle total)

Painel recolhível na base da Lousa (com opção de redimensionar altura e zoom temporal):

```
┌ Explicação ▾ ┬ ⏮ ◀ ▶ ⏭ ┬ 1,50 s / 6,00 s ┬ 1× ▾ ┬ ● Gravar poses ┬ ↻ ┬ Onion ┬ Exportar ┐
│              │ 0,0s        1,0s        2,0s        3,0s        4,0s        5,0s        6,0s │
│ ▾ Bloco A  👁 🔒│ ◆───────────◆───────────────◆                                           │
│   x          │ ◆───────────◆                                                              │
│   opacity    │ ◆─────◆                                                                    │
│ ▸ Seta 1  ∿  │         ▓▓▓▓▓▓▓▓▓ Desenho (draw)                                           │
│ ▸ Bloco B  ƒ │ ═════════════════ sin(t * pi) * 18 ════════════════                        │
│ ▸ Câmera     │ ◆───────────────────────────────◆                                          │
└──────────────┴────────────────────────────────────────────────────────────────────────────┘
                                 ▲ cursor (arrastável)
```

Controles incluídos:

- **Transporte:** ir ao início, voltar 1 quadro, tocar/pausar, avançar 1 quadro, velocidade (`0.25×`–`2×`), modo de repetição.
- **● Gravar poses (auto-keyframe):** ligado, qualquer alteração de posição, tamanho, rotação ou opacidade no canvas grava automaticamente um quadro-chave no instante do cursor.
- **+ Quadro (`K`):** grava o estado atual dos elementos selecionados no cursor.
- **Gestão de faixas:** silenciar (`mute`), travar (`lock`), isolar (`solo`), renomear, reordenar, filtrar por seleção e recolher/expandir propriedades.
- **Edição de quadros-chave:** seleção múltipla (arrastar caixa ou `Shift+clique`), mover no tempo, copiar/colar, espelhar/inverter ordem, distribuir uniformemente e escolher easing por quadro.
- **Editor de curvas (expansível):** gráfico interativo da curva Bézier cúbica com alças arrastáveis e mini-prévia em tempo real.
- **Marcadores (`M`):** pontos nomeados e coloridos na régua para alinhar falas, explicações ou transições.
- **Onion Skin (fantasmas):** mostra versões translúcidas do elemento no quadro anterior e próximo para ajustar arcos e velocidades.
- **Trajetória no canvas:** ao ativar *Caminho de movimento*, exibe a curva Bézier diretamente sobre a Lousa com pontos arrastáveis e opção *Seguir tangente*.
- **Atalhos de teclado** (quando o foco não estiver em campo de texto): `Espaço` (tocar/pausar), `K` (criar quadro), `M` (marcador), `,` / `.` (quadro anterior/próximo), `Delete` (apagar quadros selecionados), `Ctrl+C` / `Ctrl+V` (copiar/colar quadros).
- **Toque e tablet:** alvos de toque maiores para cursor, quadros e alças da trajetória; pinça horizontal para zoom na régua de tempo.

### 5.4 Integração com Apresentações (`board-frames.js`)

- Quando a apresentação está ligada em regiões/slides, cada região mostra selos numerados (`1`, `2`, `3`…) nos elementos animados (visíveis apenas fora da tela cheia).
- Ao avançar no modo apresentação (`→`, `Espaço`, clique): primeiro executa o próximo passo de animação do slide atual; só avança para o próximo slide depois que todos os passos terminam.
- Ao voltar (`←`, `Backspace`): desfaz/retorna o passo anterior ou volta ao slide anterior já no estado final.
- Suporte a gatilhos automáticos (`on-slide-enter`, `with-previous`, `after-previous`, `continuous`).

---

## 6. Desempenho e exportação

### Desempenho

- **Um único loop `requestAnimationFrame`** compartilhado por todas as faixas ativas (nunca um timer por elemento).
- **Prioridade para GPU:** sempre que possível aplica `transform` e `opacity` diretamente nos elementos DOM existentes (sem reconstruir `innerHTML` do quadro inteiro a cada frame).
- **Setas e traços:** atualiza apenas atributos SVG (`d`, `x1/y1/x2/y2`, `stroke-dashoffset`, `transform`) dos itens que realmente estão sendo animados no frame.
- **Aba em segundo plano:** pausa o loop quando `document.hidden` for verdadeiro e retoma do tempo correto ao voltar.
- **Acessibilidade:** respeita `prefers-reduced-motion: reduce` por padrão (com opção explícita de pré-visualização manual).
- **Integração com `perf-monitor.js`:** expõe contador leve de faixas ativas e tempo médio por tick para diagnóstico caso uma cena fique pesada.

### Exportação determinística

Usa exatamente a mesma função `poseAt(t)` para renderizar frame a frame em tempo fixo (`i / fps`), evitando perda de quadros em computadores mais lentos:

- **Área:** região/slide selecionado, caixa delimitadora dos elementos animados ou viewport atual.
- **Formatos:**
  - **WebM / MP4** (via `MediaRecorder` / `canvas.captureStream` com controle de taxa de bits e resolução 720p / 1080p / 4K, ou frame-stepping quando disponível);
  - **GIF animado** (tamanho, FPS e loop configuráveis);
  - **Sequência de PNGs** (útil para edição externa).
- **Transparência opcional** (exportar sem o fundo da Lousa quando desejado).

---

## 7. Etapas de implementação

Cada etapa é independente, entregável e testável antes da próxima.

### Etapa 1 — Motor e modelo de dados · concluída
- [x] Criar `js/board-editor/board-anim-core.js` (módulo puro, sem DOM, testável em Node): avaliação de quadros-chave, curvas `ease` (incluindo Bézier cúbica, `spring`, `bounce`, `elastic`), modos `loop`/`pingpong`/`repeat`, fórmulas seguras (sem `eval` irrestrito) e `poseAt(board, anim, elapsed)`.
- [x] Estender `createEmptyBoard` e `loadForCurrentContext` em `js/board-editor.js` para suportar `board.animations`.
- [x] Adicionar camada de aplicação visual não destrutiva (`js/board-editor/board-anim-render.js`) capaz de aplicar `transform`, `opacity`, `drawProgress`, `flowOffset`, câmera temporária e atualização de setas presas sem mutar `board`.
- [x] Criar testes unitários em `tests/board/animation.test.mjs` cobrindo interpolação, curvas, repetições, expressões, trajetórias e `poseAt` (imutabilidade, nós, setas presas com rotação, grupos, traços, CAD, câmera, alvos ausentes, faixas silenciadas e erros de fórmula).

**Pronto quando:** uma animação definida nos dados toca corretamente na Lousa com setas acompanhando nós, e parar devolve todos os elementos idênticos ao estado original.

Como ficou:
- `board-anim-core.js` expõe `window.BoardAnimCore` (`timeAt`, `ease`, `interpValue`, `evalExpr`, `evalMotionPath`, `rotatePoint`, `resolveNodePort`, `tidyTrack`, `setKey`, `removeKey`, `createAnimation`, `normalizeAnimations`, `evalTrackProps`, `poseAt`).
- `board-anim-render.js` estende `BoardEditor` com `getAnimations`, `getAnimation`, `addAnimation`, `removeAnimation`, `applyAnimationPose`, `clearAnimationPose`, `seekAnimation`, `playAnimation`, `pauseAnimation`, `stopAnimation` e `getActiveAnimationStats`, com loop único `requestAnimationFrame` e pausa automática quando a aba fica oculta (`visibilitychange`).
- `js/board-editor.js` agora inicializa/normaliza `board.animations` e chama `stopAnimation()` ao trocar de quadro.
- Ambos os arquivos foram registrados no `boot` do módulo `board` em `tests/storage/build_manifest.py` e `js/module-manifest.js`.
- Teste rápido no console (com um nó `id` na Lousa): `const id = BoardEditor.addAnimation({ name: "Teste", duration: 2, tracks: [{ id: "t1", target: { kind: "node", id: BoardEditor.board.nodes[0].id }, keys: [{ t: 0, prop: "x", v: BoardEditor.board.nodes[0].x }, { t: 2, prop: "x", v: BoardEditor.board.nodes[0].x + 120 }] }] }); BoardEditor.playAnimation(id);` e depois `BoardEditor.stopAnimation();`.
- **Observação:** neste ambiente o `node` não está instalado/no `PATH`, então a execução de `node --test tests/board/animation.test.mjs` deve ser rodada localmente em um ambiente com Node.

### Etapa 2 — Presets rápidos e Inspetor de elemento · concluída
- [x] Criar `js/board-editor/board-anim-presets.js` com presets organizados em *Entrada* (`fade-in`, `slide-in`, `zoom-in`, `pop-in`, `spin-in`, `blur-in`), *Ênfase* (`pulse`, `bounce`, `shake`, `wiggle`, `flash`), *Saída* (`fade-out`, `slide-out`, `zoom-out`), *Desenho/Fluxo* (`draw-stroke`, `flow-dashes`) e *Movimento* (`float`, `orbit`, `patrol`).
- [x] Criar `js/board-editor/board-anim-ui.js` (`.radial-ed-win` + `.header-action-3d`): Inspetor rápido arrastável com prévia ao passar o mouse, ajuste de início/duração/atraso/curva/repetição/direção/distância/gatilho, ordenação de passos e botão **Converter em quadros-chave**.
- [x] Adicionar entrada **Animar** no menu circular (`board-radial-menu.js`), selo de animação na barra de contexto e interruptor **Animações da Lousa** nas Configurações da Lousa.

**Pronto quando:** qualquer pessoa consegue animar elementos em poucos cliques, pré-visualizar e salvar sem abrir a linha do tempo.

Como ficou:
- `board-anim-presets.js` (puro, sem DOM) expõe `window.BoardAnimPresets` (`CATEGORIES`, `PRESETS`, `list`, `get`, `compilePreset`, `convertTrackToKeys`).
- `board-anim-core.js` passa a compilar `track.preset` automaticamente em `evalTrackProps` usando os dados base do elemento.
- `board-anim-ui.js` adiciona o painel flutuante `#board-anim-inspector` (`openAnimInspector`, `closeAnimInspector`, `resolveAnimTarget`, `countTargetAnimations`, `getTargetTracks`, `ensureDefaultAnimation`), sem bloquear o canvas.
- Menu circular (`node-shape-edit`, `node-text-edit` e `arrow-edit`) ganha o botão `anim:open` (**Animar**); a barra de contexto exibe **Animar** / **Animar (N)**; as Configurações da Lousa ganham o `.opt-toggle` **Animações da Lousa** (`boardAnimationsEnabled`), que também bloqueia `playAnimation` e prévia no hover quando desligado.
- Estilos adicionados em `styles.css` (`.board-anim-win`), arquivos registrados em `tests/storage/build_manifest.py` / `js/module-manifest.js` e testes de presets adicionados em `tests/board/animation.test.mjs`.

### Etapa 3 — Linha do tempo completa e gravação de poses · concluída
- [x] Criar `js/board-editor/board-anim-timeline.js`: painel recolhível na base da Lousa com régua escalável, cursor, transporte, velocidade (`0.25×`–`2×`), gerenciador de múltiplas animações por Lousa (criar, renomear, duplicar, apagar) e controles de faixa (`mute`, `lock`, `solo`).
- [x] Implementar **● Gravar poses** (auto-keyframe) e **+ Quadro (`K`)** integrados ao arraste, redimensionamento e rotação existentes em `board-editor.js` / `board-rotate.js`.
- [x] Implementar seleção múltipla, arraste, copiar/colar, inverter, distribuir e apagar quadros-chave, além de marcadores nomeados (`M`).
- [x] Garantir separação limpa no histórico (`Ctrl+Z` / `Ctrl+Y`) e proteção contra editar o modelo original com o cursor fora de `0`.

**Pronto quando:** é possível montar uma animação complexa com vários elementos e propriedades inteiramente pela linha do tempo.

Como ficou:
- `board-anim-core.js` ganhou suporte a faixas `solo` em `poseAt` e os utilitários puros `moveKeys`, `invertKeys`, `distributeKeys`, `addMark` e `removeMark`.
- `board-anim-render.js` passou a aplicar e restaurar `width`/`height` animados em nós DOM e a sincronizar o cursor/leitura de tempo via `_syncTimelinePlayhead()` sem reconstruir o DOM da linha do tempo a cada frame.
- `board-clipboard.js` incluiu `board.animations` nos instantâneos de `getHistorySnapshot()` / `applyHistorySnapshot()` para `Ctrl+Z` / `Ctrl+Y`, reaplicando ou limpando a pose ativa ao desfazer/refazer.
- `board-anim-timeline.js` monta o painel `#board-anim-timeline` recolhível/redimensionável na base de `#board-shell` (`.radial-ed-win` + `.header-action-3d`), com gerenciador de animações, transporte (`⏮`, `◀`, `▶/⏸`, `▶|`, `⏹`), velocidade (`0.25×`–`2×`), repetição, **● Gravar poses**, **+ Quadro (`K`)**, **+ Marcador (`M`)**, filtro **Só seleção**, seleção bidirecional com a Lousa, zoom da régua, atalhos de teclado (`Space`, `K`, `M`, `,`/`.`, `Delete`, `Ctrl+C`/`Ctrl+V`), seleção múltipla/arraste/curva/cópia/inversão/distribuição/remoção de quadros-chave e marcadores clicáveis/editáveis.
- `board-editor.js` (`move-selection`, `resize-node` e botão **Linha do tempo de animações** nas Configurações da Lousa), `board-rotate.js` (`startRotateSelection` / `endRotateSelection`) e `board-anim-ui.js` (botão para abrir a linha do tempo no inspetor rápido) foram integrados com gravação não destrutiva e `guardAnimationBeforeEdit()` quando o cursor está fora de `0` sem gravação automática.
- Estilos adicionados em `styles.css` (`.board-anim-timeline` e `.bat-*`), `board-anim-timeline.js` registrado em `tests/storage/build_manifest.py` / `js/module-manifest.js`, cache atualizado em `sw.js` e testes unitários adicionados em `tests/board/animation.test.mjs`.

### Etapa 4 — Trajetórias curvas, Onion Skin e Editor de curvas · concluída
- [x] Implementar **Caminho de movimento** editável sobre a Lousa (curva Bézier com pontos e alças arrastáveis + opção *Seguir tangente*).
- [x] Implementar **Onion Skin** (fantasmas translúcidos do quadro anterior e próximo configuráveis).
- [x] Adicionar **Editor de curvas** expansível na linha do tempo para editar Bézier cúbica `[x1, y1, x2, y2]` com alças e prévia ao vivo.
- [x] Refinar desenho progressivo de traços à mão livre (`stroke`) e fluxo animado em setas/linhas (`flowOffset`).

**Pronto quando:** curvas de movimento, velocidade e desenho progressivo podem ser refinadas visualmente direto na Lousa.

Como ficou:
- `board-anim-core.js` agora suporta `anchor: "center"` em `motionPath` (mantendo compatibilidade quando omitido) e exporta os helpers puros `createMotionPath`, `addMotionPathPoint`, `removeMotionPathPoint` e `cubicBezierFromEase`.
- `board-anim-render.js` refinou `setDashProgress` (ocultando corretamente traços em `drawProgress <= 0.001`, aplicando `stroke-dasharray` padrão `"12 8"` em `flowOffset` sem sobrescrever tracejados customizados), adicionou `setGroupStrokeProgress` para traços livres e CAD com múltiplos segmentos, escondeu/exibiu pontas de seta (`polygon`/`data-arrow-head`/`marker-end`) conforme `drawProgress >= 0.9` e integrou `renderAnimStageOverlays()` / `clearAnimStageOverlays()`.
- `board-anim-stage.js` implementa o **Caminho de movimento** (`#board-anim-overlay` em `#board-world`, com curva Bézier tracejada, duplo clique para inserir ponto, botão direito para remover mantendo mínimo de 2, alças arrastáveis com `Shift` para espelhamento simétrico e *Seguir tangente*), **Onion Skin** (`#board-anim-onion` com fantasmas azuis/verdes configuráveis de `Ant`, `Próx` e `Passo`) e o **Editor de curvas** expansível (gráfico Bézier com overshoot visível, alças arrastáveis, campos `x1..y2`, 10 chips de preset e bolinha de prévia animada ao vivo).
- `board-anim-timeline.js` ganhou botões **Onion** (com `Ant`, `Próx`, `Passo`), **Curvas**, flag **〰** por faixa de nó e barra contextual de trajetória (*Seguir tangente*, **+ Ponto**, **Limpar trajetória**), além da limpeza de rAF/overlays ao fechar.
- Estilos adicionados em `styles.css`, `board-anim-stage.js` registrado em `tests/storage/build_manifest.py` / `js/module-manifest.js`, cache atualizado em `sw.js` (`paperdash-pwa-v872`) e testes unitários adicionados em `tests/board/animation.test.mjs`.

### Etapa 5 — Câmera animada e Apresentações · concluída
- [x] Suportar faixa `camera` (`panX`, `panY`, `zoom`) com atalho *"Enquadrar seleção"* e *"Enquadrar região/slide"*.
- [x] Integrar gatilhos (`on-click`, `with-previous`, `after-previous`, `on-slide-enter`, `continuous`) ao modo Apresentação em `js/board-editor/board-frames.js`.
- [x] Exibir selos numerados de ordem de passo nos slides fora do modo tela cheia.
- [x] Respeitar `prefers-reduced-motion` e o interruptor global das Configurações da Lousa.

**Pronto quando:** uma apresentação com múltiplos slides executa passos de animação sincronizados com movimentos suaves de câmera ao avançar e voltar.

Como ficou:
- `board-anim-core.js` ganhou os helpers puros `trackDuration(track)` e `planSlideSteps(tracks)`, ordenando e agrupando gatilhos `on-slide-enter`, `on-click`, `with-previous`, `after-previous` e `continuous`.
- `board-anim-render.js` adicionou `shouldReduceBoardMotion()` (respeita `prefers-reduced-motion` e `boardAnimationsEnabled`), suporte a `manualPreview` em `playAnimation()`, selos numerados fora da apresentação (`renderAnimStepBadges` / `clearAnimStepBadges` em `#board-anim-badges`) e o runner de passos da apresentação (`_collectSlideAnimTracks`, `startPresentationSlideAnims`, `advancePresentationAnimStep`, `stopPresentationAnims` e `_evalPresentationPose`, mantendo faixas futuras de entrada ocultas em `t = 0` até o clique).
- `board-anim-timeline.js` ganhou `computeViewportForBox`, `ensureCameraTrack`, `recordCameraPoseAtCursor`, `frameSelectionInCamera` e `frameSlideInCamera`, com os botões **+ Câmera**, **Enq. seleção** e **Enq. slide** na barra da linha do tempo.
- `board-frames.js` passou a avançar/voltar passos animados antes de trocar de slide, respeitar `shouldReduceBoardMotion()` na transição de câmera, exibir `passo X/Y` no contador e restaurar viewport/selos ao sair; `board-editor.js` atualiza os selos em `renderNodesAndSvg()` e `toggleBoardAnimations()`; `board-anim-ui.js` e `board-anim-timeline.js` usam `{ manualPreview: true }` ao testar manualmente.
- Estilos `.board-anim-step-badge` adicionados em `styles.css`, manifesto atualizado (`js/module-manifest.js`), cache atualizado em `sw.js` (`paperdash-pwa-v873`) e testes unitários de `trackDuration`/`planSlideSteps` adicionados em `tests/board/animation.test.mjs`.

### Etapa 6 — Exportação determinística · concluída
- [x] Criar `js/board-editor/board-anim-export.js` reutilizando `poseAt(t)` e o pipeline de renderização existente de exportação PNG da Lousa.
- [x] Suportar WebM/MP4, GIF animado e sequência de PNGs, escolhendo área (slide/região, seleção ou viewport), resolução, FPS e fundo transparente opcional.
- [x] Exibir barra de progresso cancelável e alerta antes de sair da página durante a exportação.

**Pronto quando:** um slide ou cena animada é exportado com fluidez constante mesmo em máquinas mais modestas.

Como ficou:
- `board-anim-export.js` expõe os codificadores binários puros em `window.BoardAnimExportUtils` (`encodeGif89a` com paleta 256 cores/transparência + LZW, `buildStoreZip` com CRC32, `computeExportDimensions` sempre com dimensões pares e `pickVideoMimeType` com fallback automático MP4 → WebM).
- Reutiliza `BoardAnimCore.poseAt(board, anim, t)` e o pipeline `html2canvas` + `paintBackdrop` de `exportAsPng()`, consolidando `translate`/`rotate`/`scale` individuais em um único `transform` nos nós clonados para compatibilidade total com `html2canvas`.
- O modal `#board-anim-export-modal` (`.radial-ed-win` + `.header-action-3d`) permite escolher animação, formato (**WebM**, **MP4**, **GIF animado**, **Sequência de PNGs (.zip)**), área (**Região / Slide**, **Seleção / Elementos animados**, **Viewport atual**), resolução (**720p**, **1080p**, **4K**, **Nativa**), FPS (**12** a **60**), fundo transparente opcional, barra de progresso cancelável e proteção `beforeunload` com restauração integral em `finally`.
- Botões **Exportar** adicionados no cabeçalho da linha do tempo (`board-anim-timeline.js`) e **Exportar animação (vídeo / GIF / PNGs)** nas Configurações da Lousa (`board-editor.js`).
- Estilos adicionados em `styles.css`, `board-anim-export.js` registrado em `tests/storage/build_manifest.py` / `js/module-manifest.js`, cache atualizado em `sw.js` (`paperdash-pwa-v874`) e testes unitários dos codificadores adicionados em `tests/board/animation.test.mjs`.

### Etapa 7 — Colaboração, manifesto, acessibilidade e polimento · concluída
- [x] Avaliar inclusão de `animations` em `js/collab.js` (sincronização por faixa ou snapshot leve com resolução de conflito por `id`/`updatedAt`).
- [x] Atualizar `tests/storage/build_manifest.py` / `js/module-manifest.js` e incrementar `CACHE_NAME` em `sw.js`.
- [x] Revisar suporte a toque/tablet, foco de teclado, `aria-label` e redução de movimento.
- [x] Registrar métricas leves em `js/perf-monitor.js` e validar desempenho com dezenas de elementos animados simultaneamente.

**Pronto quando:** tudo funciona offline no PWA, em desktop e tablet, com testes passando e sem impacto de desempenho quando nenhuma animação está tocando.

Como ficou:
- `board-anim-core.js` adicionou `updatedAt` em `createAnimation()` para resolução determinística de conflitos.
- `collab.js` passou a sincronizar a coleção `animations` com validação (`id` string + `tracks` array), resolução de conflito preservando a versão local quando `local.updatedAt > remote.updatedAt` e atualização da linha do tempo/inspetor ao receber mudanças remotas.
- `board-anim-render.js` adicionou cache leve de nós DOM (`_animNodeCache`, validando `el.isConnected` e limpo em `clearAnimationPose`) e média móvel `_animAvgTickMs` exposta via `getActiveAnimationStats()`; `perf-monitor.js` exibe o cartão `.perf-board-anim` na aba **Animações** (custo zero com a janela fechada).
- Acessibilidade e toque/tablet: `aria-label` explícitos e `Escape` na linha do tempo (`board-anim-timeline.js`) e no modal de exportação (`board-anim-export.js`), `touch-action: none` em alças/régua/cabeçalhos, `:focus-visible` nítido e alvos ampliados em `@media (pointer: coarse)` (`styles.css`).
- Teste de estresse (60 nós animados + 30 setas presas em 60 quadros verificando imutabilidade do `board`) adicionado em `tests/board/animation.test.mjs`, manifesto atualizado (`js/module-manifest.js`) e cache atualizado em `sw.js` (`paperdash-pwa-v875`).

---

## 8. Mapa de arquivos e riscos

### Arquivos previstos

| Arquivo | Papel |
|---|---|
| `js/board-editor/board-anim-core.js` *(novo)* | Motor puro (`poseAt`, interpolação, easing, expressões seguras) |
| `js/board-editor/board-anim-render.js` *(novo)* | Aplicação visual não destrutiva em nós, grupos, setas, traços e CAD |
| `js/board-editor/board-anim-presets.js` *(novo)* | Catálogo de presets e conversão preset → quadros-chave |
| `js/board-editor/board-anim-ui.js` *(novo)* | Inspetor rápido do elemento (`.radial-ed-win`) |
| `js/board-editor/board-anim-timeline.js` *(novo)* | Linha do tempo completa, editor de curvas, Onion Skin e marcadores |
| `js/board-editor/board-anim-export.js` *(novo)* | Exportação determinística WebM/MP4, GIF e sequência de PNGs |
| `js/board-editor.js` *(modificado)* | Campo `board.animations`, ganchos de gravação de poses e opção global nas Configurações |
| `js/board-editor/board-frames.js` *(modificado)* | Passos de animação dentro das apresentações e selos de ordem |
| `js/board-editor/board-radial-menu.js` *(modificado)* | Ação **Animar** no menu circular |
| `js/collab.js` *(modificado)* | Sincronização opcional de `animations` |
| `styles.css` *(modificado)* | Estilos de vidro/3D do Inspetor, Linha do Tempo, trajetórias e selos de passo |
| `tests/board/animation.test.mjs` *(novo)* | Testes unitários do motor `board-anim-core.js` |

### Riscos técnicos e mitigações

| Risco | Mitigação |
|---|---|
| Queda de FPS com muitos elementos usando `effect3d` (`box-shadow` / `filter`) | Animar apenas `transform` e `opacity` durante a reprodução; evitar alterar `box-shadow`, `width`, `height` ou `blur` a cada frame quando não solicitado. |
| Reconstruir o SVG inteiro a cada quadro travar setas/traços grandes | Atualizar apenas atributos dos nós DOM/SVG que pertencem às faixas ativas no frame (cache de referências enquanto toca). |
| Pose temporária acabar salva por engano como posição real | Separar estritamente `baseBoard` (imutável durante preview) de `pose`; fora de **Gravar poses**, sair do preview antes de qualquer edição. |
| Expressões `expr` abrirem brecha de segurança | Usar parser/avaliador matemático restrito (mesma abordagem segura de fórmulas, sem `eval` nem `Function` com texto livre). |
| Exportação de filtros SVG (`drop-shadow`, `stroke-dashoffset`) falhar no `html2canvas` | Reutilizar o mesmo padrão de SVG explícito de `embedEffect3d` em `board-elements.js` e validar com exportação de teste já na Etapa 6. |
