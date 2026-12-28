# Plano Técnico: Ferramenta de Remover Fundo de Imagem na Lousa

## Visão geral

Implementar uma ferramenta nativa de remoção de fundo para nós `type: "image"` na Lousa do PaperDash usando uma **arquitetura híbrida em duas camadas**, mantendo o compromisso *offline-first* do app:

1. **Camada 1 — Remoção rápida via Canvas 2D (padrão, 0 MB extra):** instantânea em qualquer aparelho, ideal para prints de artigos científicos, equações, gráficos, esquemas e diagramas em fundo branco ou sólido.
2. **Camada 2 — Modo IA local opt-in (ONNX Runtime Web em Web Worker):** baixado sob demanda (~20–45 MB) no mesmo padrão de cache isolado do `ngspice-wasm`, voltado para fotos reais com fundo complexo (bancada, placas, componentes e objetos).

---

## Base já existente no PaperDash

A arquitetura atual da Lousa facilita a implementação sem mudanças estruturais pesadas:

- **Renderização com transparência nativa (`js/modulos/lousa/board-editor.js`):** nós `type: "image"` já renderizam com `background: transparent` sobre qualquer fundo da Lousa (inclusive superfícies escuras/giz), e `readAndNormalizeImage` preserva `image/png` com canal alfa (limitando o lado máximo a `1800 px`).
- **Desacoplamento de assets (`js/base/dados.js`):** as imagens ficam na store `board_assets` (`PaperDashDB`) e em `BoardEditor.assetCache`, referenciadas no nó apenas por `assetId`.
- **Undo/Redo, colaboração e exportação:** gerar um **novo `assetId`** ao aplicar o recorte e atualizar o nó dentro de `pushHistory()` faz com que `Ctrl+Z`/`Ctrl+Y`, `collab.js` (que sincroniza automaticamente novos `assetId`) e `board-files.js` funcionem de forma nativa.
- **Ponto de entrada pronto na UI:** a barra contextual de seleção (`board-context-bar`) hoje exibe apenas **Proporção** (`resetImageAspect`) e **Animar** para imagens.
- **Padrão de cache opt-in (`sw.js` e `js/modulos/spice/modulo.json`):** o `SPICE_WASM_CACHE` (`paperdash-spice-wasm-v1`) já estabelece o modelo para baixar, manter entre versões e remover motores pesados sob demanda via Gerenciador de Armazenamento.

---

## Etapa 1 — Contrato de dados, ciclo de vida de assets e entrada na UI

**Objetivo:** preparar o fluxo não-destrutivo de troca e restauração de imagem antes de implementar os motores de recorte.

### Alterações previstas
- **Modelo do nó `image`:**
  - Manter `node.assetId` como a imagem ativa exibida na Lousa.
  - Adicionar `node.originalAssetId` na primeira remoção de fundo (guardando o `assetId` original para permitir **Restaurar original**).
  - Adicionar metadado leve `node.bgRemoved` (ex.: `{ mode: "canvas" | "ai" }`) para refletir o estado na interface.
- **Ciclo de vida no IndexedDB (sem gerar lixo):**
  - Toda prévia durante ajustes (sliders, conta-gotas) ocorre em `<canvas>` em memória.
  - Somente ao clicar em **Aplicar** o resultado é convertido com `canvas.toDataURL("image/png")`, salvo em `this.assetCache` e persistido via `DB.saveBoardAsset({ asset_id, data_url, mime: "image/png", created_at })` com um novo `assetId = this.genId("img")`.
  - A atualização de `node.assetId` (e opcionalmente `w`, `h`, `aspectRatio` se houver *trim*) é encapsulada em `this.pushHistory()`, seguida de `this.scheduleSave()`, `this.renderNodesAndSvg()` e `this.updateToolbarUI()`.
- **Exportação e projeto (`board-files.js` e `projeto.js`):**
  - Decidir se `originalAssetId` também será incluído na coleta de assets exportados (para manter **Restaurar original** após exportar/importar `.json`) ou se ficará restrito ao IndexedDB local.
- **Ponto de entrada na UI (`js/modulos/lousa/board-editor.js`):**
  - Adicionar botão **Tirar fundo** na `board-context-bar` quando `node.type === "image"`.
  - Exibir ação **Restaurar** quando `node.originalAssetId` estiver presente e o asset existir no `assetCache`/IndexedDB.

### Checklist da Etapa 1
- [ ] Definir estrutura de `originalAssetId` e `bgRemoved` no nó `image`.
- [ ] Implementar helper `applyProcessedImageAsset(nodeId, pngDataUrl, meta)` com `pushHistory()`.
- [ ] Implementar `restoreOriginalImage(nodeId)` com hidratação sob demanda via `DB.getBoardAsset`.
- [ ] Adicionar botão **Tirar fundo** na `board-context-bar` para nós `image`.

---

## Etapa 2 — Motor rápido em Canvas 2D (padrão imediato, 0 MB extra)

**Objetivo:** entregar recorte instantâneo, 100% offline e sem dependências externas para imagens de fundo liso/branco.

### Novo arquivo
- `js/modulos/lousa/edicao/board-bg-remove.js` usando o padrão `Object.assign(BoardEditor, { ... })` (como em `edicao/board-elements.js`).

### Pipeline de processamento (`getImageData`)
1. **Amostragem automática da cor de fundo:** calcular a cor predominante nas bordas (4 cantos + perímetro) para abrir a janela já com uma prévia pronta.
2. **Dois modos de remoção:**
   - **Contíguo (Flood-fill BFS a partir das bordas):** preserva áreas internas da mesma cor (ex.: interior branco de caixas, símbolos e componentes).
   - **Global (Cor-chave em toda a imagem):** remove a cor inclusive em regiões fechadas (ideal para equações, fórmulas e texto com "ilhas" como `o`, `a`, `e`).
3. **Distância de cor + suavização (*feathering*):** distância ponderada em RGB (ou YCbCr) com dois parâmetros — `tolerância` (alpha = `0`) e `suavização` (transição gradual de alpha entre `0` e `255`) — para evitar bordas serrilhadas.
4. **Descontaminação de borda (*defringe*):** remover a contaminação da cor de fundo nos pixels semitransparentes para evitar halo branco quando a imagem estiver sobre os fundos escuros/giz da Lousa.
5. **Recorte automático de margens (*trim*, opcional):** calcular o *bounding box* dos pixels não-transparentes, cortar sobras e atualizar `aspectRatio`, `w` e `h` proporcionalmente.

### Checklist da Etapa 2
- [ ] Criar `js/modulos/lousa/edicao/board-bg-remove.js`.
- [ ] Implementar detecção automática da cor de fundo pelas bordas.
- [ ] Implementar modo **Contíguo (BFS)** e modo **Global**.
- [ ] Implementar `tolerância`, `suavização` (*feathering*) e *defringe*.
- [ ] Implementar opção de *trim* automático das bordas transparentes.

---

## Etapa 3 — Popover de prévia e acabamento de UX

**Objetivo:** oferecer ajuste visual fluido, sem travar a Lousa, com validação clara para temas claros e escuros.

### Interface do painel flutuante
- **Área de prévia interativa:**
  - Fundo quadriculado (transparência) com alternador rápido de fundo de teste (**Xadrez / Claro / Escuro**) para conferir halos antes de aplicar.
  - **Conta-gotas direto na prévia:** clicar em um pixel define a cor-alvo; `Shift + clique` adiciona sementes extras de flood-fill ou cores secundárias.
- **Controles enxutos:**
  - Abas: **Rápido (Cor)** e **IA (Foto)**.
  - Modo: **Apenas bordas** / **Toda a imagem**.
  - Sliders: **Tolerância** e **Suavização**.
  - Checkbox: **Cortar sobras transparentes**.
  - Ações: **Restaurar original** (quando aplicável), **Cancelar** e **Aplicar**.
- **Desempenho:**
  - Durante o arrasto dos sliders, processar uma cópia reduzida (lado máximo `640 px`) sincronizada com `requestAnimationFrame`.
  - Ao clicar em **Aplicar**, executar o pipeline na resolução real do asset (já normalizado até `1800 px`).

### Checklist da Etapa 3
- [ ] Criar UI do popover/modal e estilos em `css/modulos/lousa/`.
- [ ] Implementar prévia em resolução reduzida (`<= 640 px`) com `requestAnimationFrame`.
- [ ] Implementar conta-gotas (`clique` e `Shift + clique`) com mapeamento correto de coordenadas.
- [ ] Adicionar alternador de fundo de prévia (xadrez / claro / escuro).
- [ ] Opcional: expor atalho para **Tirar fundo** no menu circular (`board-radial-menu.js`) ao clicar com o botão direito em uma imagem.

---

## Etapa 4 — Modo IA local opt-in (ONNX Runtime Web + Web Worker)

**Objetivo:** suportar recorte de fotos reais com fundo complexo rodando no aparelho do usuário, sem aumentar o peso inicial do PaperDash.

### Arquitetura do motor IA
- **Worker dedicado:** criar `js/modulos/lousa/edicao/board-bg-worker.js` para isolar o carregamento e a inferência do `onnxruntime-web` fora da *main thread*, mantendo pan/zoom responsivos.
- **Modelo quantizado:** usar um modelo compacto de segmentação de primeiro plano (ex.: **RMBG-1.4** ou **MODNet** em `int8`/`fp16`, ~20–45 MB).
- **Compatibilidade com o servidor atual (`server/paperdash_server.py`):**
  - Priorizar **WebGPU** quando disponível (~0,5–2 s em PC).
  - Usar fallback automático para **WASM single-thread** (`numThreads = 1`), pois `paperdash_server.py` não envia cabeçalhos `COOP`/`COEP` (`SharedArrayBuffer`) — preservando compatibilidade total com `gdrive-sync.js`.
- **Composição de saída:** redimensionar a imagem para o tensor de entrada do modelo (ex.: `1024×1024` ou `512×512`), gerar a máscara de probabilidade, redimensionar a máscara de volta à resolução original com suavização bilinear e compor o canal alfa no `<canvas>`.
- **Gestão de RAM:** encerrar/liberar a sessão ONNX após inatividade (ex.: 2–3 minutos sem uso) para não manter memória ocupada junto com Three.js e PDF.js.

### Cache opt-in no Service Worker (`sw.js`)
- Criar cache dedicado `BG_AI_CACHE = "paperdash-bg-ai-v1"` (prefixo `"paperdash-bg-ai-"`), espelhando o `SPICE_WASM_CACHE`:
  - **Nunca** entra em `PRECACHE_ASSETS`.
  - É preservado durante a limpeza do evento `activate` em atualizações do app.
  - No primeiro acesso à aba **IA (Foto)**, exibir confirmação informando o tamanho do download e barra de progresso; após concluído, opera 100% offline.

### Checklist da Etapa 4
- [ ] Criar `js/modulos/lousa/edicao/board-bg-worker.js` com suporte a WebGPU e fallback WASM single-thread.
- [ ] Integrar download sob demanda com barra de progresso e cancelamento.
- [ ] Adicionar `BG_AI_CACHE` (`paperdash-bg-ai-v1`) e prefixo protegido em `sw.js`.
- [ ] Implementar descarga automática da sessão ONNX por inatividade.
- [ ] Tratar fallback amigável e mensagem clara em dispositivos com memória limitada.

---

## Etapa 5 — Registro no manifesto, armazenamento e validação

**Objetivo:** integrar a ferramenta ao ciclo de build, cache PWA e gerenciamento de armazenamento do PaperDash.

### Arquivos e comandos de integração
- Registrar `edicao/board-bg-remove.js` (e o worker/subitem de cache opt-in da IA, nos moldes de `js/modulos/spice/modulo.json`) em `js/modulos/lousa/modulo.json`.
- Executar `py ferramentas/gerar_manifesto.py` para regenerar `js/module-manifest.js`.
- Incrementar `CACHE_NAME` em `sw.js`.
- Garantir que o cache `paperdash-bg-ai-v1` apareça no Gerenciador de Armazenamento (`js/modulos/armazenamento/storage-manager.js`) com opção de baixar ou apagar sem afetar os dados das lousas.

### Resumo de arquivos impactados

| Arquivo | Ação | Etapa |
| :--- | :--- | :--- |
| `js/modulos/lousa/board-editor.js` | Botão na `board-context-bar` e integração de estado | 1 |
| `js/modulos/lousa/edicao/board-bg-remove.js` | Novo submódulo: motor Canvas 2D + popover + ponte com worker | 1–4 |
| `js/modulos/lousa/edicao/board-bg-worker.js` | Novo Web Worker para inferência ONNX opt-in | 4 |
| `js/modulos/lousa/board-files.js` e `projeto.js` | (Opcional) Incluir `originalAssetId` na exportação de assets | 1 |
| `js/modulos/lousa/modulo.json` | Registrar novos scripts e subitem de cache opt-in | 5 |
| `sw.js` | Proteger cache `paperdash-bg-ai-v1` e subir `CACHE_NAME` | 4–5 |
| `js/module-manifest.js` | Regenerado via `py ferramentas/gerar_manifesto.py` | 5 |

### Checklist final de validação
- [ ] Print de PDF/equação em fundo branco recortado via Canvas 2D sobre fundo claro e fundo escuro/giz (sem halo branco).
- [ ] Foto com fundo complexo recortada via modo IA (WebGPU e fallback WASM single-thread).
- [ ] `Ctrl+Z` / `Ctrl+Y` e **Restaurar original** funcionando sem corromper o nó.
- [ ] Recarregamento da página preservando a imagem recortada (`hydrateBoardAssets`).
- [ ] Exportação/importação `.json` da Lousa e sincronização em `collab.js`.
- [ ] Teste completo em modo offline (DevTools → Offline) após o download opt-in do modelo IA.
