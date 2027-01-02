/* A Lousa: o estado, as preferências, abrir e gravar, a tela e os eventos. Os outros arquivos da pasta acrescentam o resto a
   este objeto, por assunto; o carregamento segue a ordem da ficha (modulo.json). */
const BoardEditor = {
  SHAPE_DEFS: {
    text: {
      label: "Texto / Markdown",
      defaultW: 240,
      defaultH: 100,
      defaultColor: "neutral",
      defaultText: "",
      placeholder: "Markdown (.md) ou $$\\int_a^b f(x)\\,dx$$"
    },
    rect: {
      label: "Retângulo",
      defaultW: 200,
      defaultH: 120,
      defaultColor: "blue",
      defaultText: "",
      placeholder: ""
    },
    ellipse: {
      label: "Elipse",
      defaultW: 150,
      defaultH: 150,
      defaultColor: "violet",
      defaultText: "",
      placeholder: ""
    },
    diamond: {
      label: "Losango",
      defaultW: 160,
      defaultH: 160,
      defaultColor: "green",
      defaultText: "",
      placeholder: ""
    },
    pill: {
      label: "Início / Fim",
      defaultW: 180,
      defaultH: 68,
      defaultColor: "rose",
      defaultText: "",
      placeholder: "Início / Fim"
    },
    parallelogram: {
      label: "Entrada / Saída",
      defaultW: 200,
      defaultH: 100,
      defaultColor: "blue",
      defaultText: "",
      placeholder: "Entrada / Saída"
    },
    document: {
      label: "Documento",
      defaultW: 190,
      defaultH: 115,
      defaultColor: "yellow",
      defaultText: "",
      placeholder: "Documento..."
    },
    database: {
      label: "Banco de Dados",
      defaultW: 150,
      defaultH: 140,
      defaultColor: "violet",
      defaultText: "",
      placeholder: "Base / Dados"
    },
    hexagon: {
      label: "Preparação / Loop",
      defaultW: 190,
      defaultH: 104,
      defaultColor: "green",
      defaultText: "",
      placeholder: "Preparação..."
    },
    arrow: {
      label: "Seta",
      defaultW: 180,
      defaultH: 36,
      defaultColor: "slate"
    }
  },

  COLORS: {
    yellow: { label: "Amarelo", bg: "#fef08a", border: "#eab308", text: "#422006", darkBg: "#fef08a", darkBorder: "#ca8a04", darkText: "#422006", swatch: "#facc15" },
    blue: { label: "Azul", bg: "#dbeafe", border: "#3b82f6", text: "#1e3a8a", darkBg: "#162b6a", darkBorder: "#60a5fa", darkText: "#dbeafe", swatch: "#3b82f6" },
    green: { label: "Verde", bg: "#dcfce7", border: "#22c55e", text: "#14532d", darkBg: "#0f3d27", darkBorder: "#4ade80", darkText: "#dcfce7", swatch: "#22c55e" },
    rose: { label: "Rosa", bg: "#ffe4e6", border: "#f43f5e", text: "#881337", darkBg: "#620f2e", darkBorder: "#fb7185", darkText: "#ffe4e6", swatch: "#f43f5e" },
    violet: { label: "Roxo", bg: "#ede9fe", border: "#8b5cf6", text: "#4c1d95", darkBg: "#371772", darkBorder: "#a78bfa", darkText: "#ede9fe", swatch: "#8b5cf6" },
    neutral: { label: "Neutro", bg: "#ffffff", border: "#cbd5e1", text: "#0f172a", darkBg: "#1c2638", darkBorder: "#475569", darkText: "#f1f5f9", swatch: "#94a3b8" }
  },

  STROKE_COLORS: [
    { id: "ink", label: "Preto / Branco", light: "#0f172a", dark: "#f8fafc", swatch: "#334155" },
    { id: "blue", label: "Azul", light: "#2563eb", dark: "#60a5fa", swatch: "#2563eb" },
    { id: "red", label: "Vermelho", light: "#dc2626", dark: "#f87171", swatch: "#dc2626" },
    { id: "green", label: "Verde", light: "#16a34a", dark: "#4ade80", swatch: "#16a34a" },
    { id: "amber", label: "Âmbar", light: "#d97706", dark: "#fbbf24", swatch: "#d97706" }
  ],

  board: null,
  activeTool: "select",
  arrowStyle: "solid",
  drawColorId: "ink",
  drawWidth: 3,
  selectedItems: [], // Array<{ kind: 'node' | 'arrow' | 'stroke', id: string }>,
  editingNodeId: null,
  editingSplitView: false,
  editingFullscreen: false,
  boardFullscreen: false,
  fullscreenSplitView: false,
  splitPreviewOnly: false,
  splitOrientation: localStorage.getItem("paperdash-lousa-split-orientation") || "horizontal",
  splitRatio: Math.min(80, Math.max(20, Number(localStorage.getItem("paperdash-lousa-split-ratio")) || 50)),
  splitScrollSync: localStorage.getItem("paperdash-lousa-split-scroll-sync") === "1",
  _isSyncingScroll: false,
  _splitResizerBound: false,
  _editingDraftId: null,
  _editingDraftText: null,
  _mdPreviewTimer: null,
  _fsMdPreviewTimer: null,
  paletteOpen: true,
  spaceHeld: false,
  tempPanFromDoubleClick: false,
  history: [],
  redoStack: [],
  saveTimer: null,
  eventsBound: false,
  activePointers: new Map(),
  interaction: null,
  paletteDrag: null,
  pinchState: null,
  lastTouchTap: null,
  _pendingTapCandidate: null,
  lastMouseClick: null,
  _pendingMouseClick: null,
  _suppressNextNodeDblClickUntil: 0,
  contextMenuPage: "main",
  contextMenuHoverId: null,
  radialPinchPointers: new Map(),
  radialPinchState: null,
  _suppressRadialOutsideCloseUntil: 0,
  _nodeScrollMap: new Map(),
  SNAP_STEP: 24,

  RESIZE_HANDLES: [
    { dir: "nw", style: "left:-6px; top:-6px; cursor:nwse-resize;" },
    { dir: "n", style: "left:calc(50% - 5.5px); top:-6px; cursor:ns-resize;" },
    { dir: "ne", style: "right:-6px; top:-6px; cursor:nesw-resize;" },
    { dir: "e", style: "right:-6px; top:calc(50% - 5.5px); cursor:ew-resize;" },
    { dir: "se", style: "right:-6px; bottom:-6px; cursor:nwse-resize;" },
    { dir: "s", style: "left:calc(50% - 5.5px); bottom:-6px; cursor:ns-resize;" },
    { dir: "sw", style: "left:-6px; bottom:-6px; cursor:nesw-resize;" },
    { dir: "w", style: "left:-6px; top:calc(50% - 5.5px); cursor:ew-resize;" }
  ],

  ANCHOR_RADIUS_PX: 22,
  zoomLocked: false,
  snapEnabled: false,
  alignGuidesEnabled: true,
  rotateAlignEnabled: true, // ao girar, encaixa nos lados de um elemento vizinho
  boardAnimationsEnabled: true,
  bgStyle: "dots",
  settingsOpen: false,
  anchorPreviewHtml: "",
  alignGuidesHtml: "",
  assetCache: ImageStore.cache, // o mesmo depósito do resto do app
  pendingImageWorldPos: null,
  clipboard: null,
  clipboardPreferBoard: false,

  loadPrefs() {
    try {
      const raw = localStorage.getItem("paperdash-lousa-prefs");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      this.zoomLocked = !!parsed.zoomLocked;
      this.snapEnabled = !!parsed.snapEnabled;
      this.helpButtonEnabled = parsed.helpButtonEnabled !== false;
      this.rightHelp = parsed.rightHelp !== false;
      this.linkBadgeDefault = parsed.linkBadgeDefault !== false;
      this.writingSounds = parsed.writingSounds !== false;
      this.fingerDraws = !!parsed.fingerDraws;
      this.fingerHintShown = !!parsed.fingerHintShown;
      this.touchSeen = !!parsed.touchSeen;
      this.elementBorder = parsed.elementBorder !== false;
      this.elementEffect3d = !!parsed.elementEffect3d;
      this.loadElementColors(parsed.elementColors);
      this.loadStrokeColors(parsed.strokeColors);
      if (Array.isArray(parsed.textColors)) this.textColors = [...new Set(parsed.textColors.filter(c => this.isHexColor(c)))].slice(0, this.TEXT_COLORS_MAX);
      if (typeof parsed.rotateAlignEnabled === "boolean") this.rotateAlignEnabled = parsed.rotateAlignEnabled;
      if (typeof parsed.alignGuidesEnabled === "boolean") {
        this.alignGuidesEnabled = parsed.alignGuidesEnabled;
      }
      this.loadMeasureShow?.(parsed.measureShow);
      if (this.PERF_MODES.some(m => m.id === parsed.perfMode)) this.perfMode = parsed.perfMode;
      if (typeof parsed.boardAnimationsEnabled === "boolean") {
        this.boardAnimationsEnabled = parsed.boardAnimationsEnabled;
      }
      if (this.BACKGROUND_OPTIONS.some(o => o.id === parsed.bgStyle)) {
        this.bgStyle = parsed.bgStyle;
      }
      this.applyBackgroundSize(parsed.bgGridSize);
      if (this.PEN_STYLES?.some(p => p.id === parsed.drawPen)) this.drawPen = parsed.drawPen;
      if (this.ARROW_STYLES.includes(parsed.arrowStyle)) this.arrowStyle = parsed.arrowStyle;
      const step = Math.round(Number(parsed.snapStep));
      if (Number.isFinite(step) && step >= 1 && step <= 200) {
        this.SNAP_STEP = step;
      }
    } catch (e) { }
  },

  savePrefs() {
    try {
      localStorage.setItem("paperdash-lousa-prefs", JSON.stringify({
        zoomLocked: this.zoomLocked,
        snapEnabled: this.snapEnabled,
        helpButtonEnabled: this.helpButtonEnabled,
        rightHelp: this.rightHelp,
        linkBadgeDefault: this.linkBadgeDefault,
        writingSounds: this.writingSounds,
        fingerDraws: this.fingerDraws,
        fingerHintShown: this.fingerHintShown,
        touchSeen: this.touchSeen,
        elementBorder: this.elementBorder,
        elementEffect3d: this.elementEffect3d,
        elementColors: this.elementColors,
        strokeColors: this.strokeColors,
        textColors: this.textColors,
        bgGridSize: this.bgGridSize,
        drawPen: this.drawPen,
        arrowStyle: this.arrowStyle,
        alignGuidesEnabled: this.alignGuidesEnabled,
        measureShow: this.measureShow,
        rotateAlignEnabled: this.rotateAlignEnabled,
        boardAnimationsEnabled: this.boardAnimationsEnabled,
        perfMode: this.perfMode,
        bgStyle: this.bgStyle,
        snapStep: this.SNAP_STEP
      }));
    } catch (e) { }
  },

  // o dedo também desenha e apaga; desligado, ele move a Lousa e só a caneta risca (edicao/board-pointer.js)
  fingerDraws: false,
  fingerHintShown: false,
  touchSeen: false, // já houve toque de dedo ou caneta neste aparelho: só então a opção aparece nas configurações
  PALM_AFTER_PEN_MS: 400, // toque logo depois da caneta: é a palma da mão

  // botão "?" de atalhos no canto da Lousa (pode ser desligado nas configurações)
  helpButtonEnabled: true,

  // tutorial dos botões e do menu circular pelo botão direito (js/modulos/lousa/board-help.js)
  rightHelp: true,

  // mostra o selo de link nos novos elementos ligados a outra lousa (edicao/board-links.js)
  linkBadgeDefault: true,

  getBoardId() {
    return BoardIndex.read().current; // o arquivo aberto (board-files.js)
  },

  createEmptyBoard(boardId) {
    return {
      board_id: boardId || this.getBoardId(),
      updated_at: new Date().toISOString(),
      viewport: { panX: 120, panY: 80, zoom: 1 },
      nodes: [],
      arrows: [],
      strokes: [],
      cadShapes: [],
      animations: []
    };
  },

  async loadForCurrentContext() {
    this.stopAnimation?.();
    if (this._bulk) await this._bulk.done;
    await this.flushBoardSave();
    const boardId = this.getBoardId();
    let rec = APP.boardMemory[boardId] || null;
    let bar = null; // só para a lousa grande, que chega em grupos
    if (!rec && DB.available) {
      try {
        rec = await DB.getBoard(boardId, (read, total) => {
          if (APP.activeTab === "lousa") (bar ||= this.bulkBar("Abrindo a Lousa")).set(read / total);
        });
      } catch (e) {
        console.warn("Aviso ao carregar lousa:", e);
      }
      bar?.close();
    }
    this.board = rec
      ? {
        board_id: boardId,
        updated_at: rec.updated_at || new Date().toISOString(),
        viewport: { panX: 120, panY: 80, zoom: 1, ...(rec.viewport || {}) },
        nodes: Array.isArray(rec.nodes) ? rec.nodes : [],
        arrows: Array.isArray(rec.arrows) ? rec.arrows : [],
        strokes: Array.isArray(rec.strokes) ? rec.strokes : [],
        cadShapes: Array.isArray(rec.cadShapes) ? rec.cadShapes : [],
        animations: window.BoardAnimCore ? window.BoardAnimCore.normalizeAnimations(rec.animations) : (Array.isArray(rec.animations) ? rec.animations : []),
        ...(Array.isArray(rec.layers) && rec.layers.length && { layers: rec.layers }),
        ...(Array.isArray(rec.cadVariables) && { cadVariables: rec.cadVariables })
      }
      : this.createEmptyBoard(boardId);
    APP.boardMemory[boardId] = this.board;
    this._groupStack = [];
    document.getElementById("board-cpp-group-breadcrumb")?.remove();
    this.clearSelection();
    this.editingNodeId = null;
    this.resetHistory();
    this._unsaved = new Set();
    await this.runSteps(this.countItems(), "Abrindo a Lousa", this.indexSteps());
    this.journal(); // copia a Lousa aos poucos, para saber o que muda daqui em diante
    await this.hydrateBoardAssets();
    if (APP.activeTab === "lousa") {
      this.renderNodesAndSvg();
      this.applyViewportTransform();
      this.updateToolbarUI();
    }
    window.BoardFiles?.render();
  },

  genId(prefix) {
    this._idCount = ((this._idCount || 0) + 1) % 46656; // em uma cópia de milhares, só o sorteio repetiria alguns
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}${this._idCount.toString(36)}`;
  },

  isDarkMode() {
    return document.documentElement.classList.contains("dark") || !!this.backgroundOption().dark;
  },

  currentColorTheme() {
    return this.isDarkMode() ? "dark" : "light";
  },

  isDarkForTheme(colorTheme) {
    return colorTheme === "dark" ? true : colorTheme === "light" ? false : this.isDarkMode();
  },

  resolveStrokeHex(colorId, colorTheme) {
    if (this.isHexColor(colorId)) return colorId;
    const entry = this.STROKE_COLORS.find(c => c.id === colorId) || this.STROKE_COLORS[0];
    return this.isDarkForTheme(colorTheme) ? entry.dark : entry.light;
  },

  resolveNodePalette(colorKey, colorTheme) {
    if (this.isHexColor(colorKey)) return this.paletteFromHex(colorKey);
    const p = this.COLORS[colorKey] || this.COLORS.neutral;
    const dark = this.isDarkForTheme(colorTheme);
    return {
      bg: dark ? p.darkBg : p.bg,
      border: dark ? p.darkBorder : p.border,
      text: dark ? p.darkText : p.text
    };
  },

  screenToWorld(clientX, clientY) {
    const vp = document.getElementById("board-viewport");
    const rect = vp ? vp.getBoundingClientRect() : { left: 0, top: 0 };
    const { panX, panY, zoom } = this.board.viewport;
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom
    };
  },

  worldToScreen(wx, wy) {
    const { panX, panY, zoom } = this.board.viewport;
    return {
      x: wx * zoom + panX,
      y: wy * zoom + panY
    };
  },

  buildSmoothPath(points) {
    if (!points || points.length === 0) return "";
    if (points.length === 1) {
      const [x, y] = points[0];
      return `M ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 0.1).toFixed(1)} ${(y + 0.1).toFixed(1)}`;
    }
    let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      d += ` Q ${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    return d;
  },

  renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    if (!this.board || this.board.board_id !== this.getBoardId()) {
      const id = this.getBoardId();
      this.board = APP.boardMemory[id] || this.createEmptyBoard(id);
      APP.boardMemory[id] = this.board;
      this.resetHistory();
    }
    this.loadPrefs();
    this.closeImageCut?.({ now: true }); // a janela sairia da página com o cálculo ainda rodando
    this.applyLite();
    this.bindGlobalEventsOnce();
    const zoomPct = Math.round((this.board.viewport?.zoom || 1) * 100);

    main.innerHTML = `
      <div id="board-shell" class="w-full h-full flex relative bg-slate-50 dark:bg-slate-950 select-none overflow-hidden${this.boardFullscreen ? ' is-board-fullscreen' : ''}">
        <!-- Lousa infinita -->
        <input type="file" id="board-image-input" accept="image/*" multiple class="hidden"
          onchange="BoardEditor.handleImageFileInput(event)" />
        <div id="board-viewport" data-board-bg="${escapeHtml(this.bgStyle || 'dots')}" class="board-viewport flex-1 min-w-0 min-h-0"
          onpointerdown="BoardEditor.onViewportPointerDown(event)"
          ondblclick="BoardEditor.onViewportDoubleClick?.(event)"
          onclick="BoardEditor.onViewportClick(event)"
          onwheel="BoardEditor.onViewportWheel(event)"
          ondragover="BoardEditor.onViewportDragOver(event)"
          ondragleave="BoardEditor.onViewportDragLeave(event)"
          ondrop="BoardEditor.onViewportDrop(event)"
          oncontextmenu="event.preventDefault()">
          <div id="board-world" class="board-world">
            <div id="board-nodes"></div>
            <svg id="board-svg" overflow="visible" width="1" height="1" shape-rendering="geometricPrecision" class="relative z-10 pointer-events-none"></svg>
          </div>
          <div id="board-drop-overlay" class="hidden pointer-events-none absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-brand-500 bg-brand-500/10 backdrop-blur-[1px] flex items-center justify-center">
            <div class="px-4 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 shadow-lg text-xs font-semibold text-brand-700 dark:text-brand-300">
              Solte a imagem para adicionar à lousa
            </div>
          </div>
          <div id="board-context-bar"
            role="toolbar" aria-label="Opções da seleção" class="hidden absolute z-30 items-center">
          </div>
          <!-- Girar a seleção (js/modulos/lousa/edicao/board-rotate.js) -->
          <svg id="board-rotate-guide" hidden aria-hidden="true"></svg>
          <button type="button" id="board-rotate-handle" hidden title="Girar (Shift: ajuste fino)" aria-label="Girar"
            onpointerdown="BoardEditor.startRotateSelection(event)" onclick="event.stopPropagation()" ondblclick="event.stopPropagation()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.6M20 4v7h-7"/></svg>
          </button>
          <div id="board-rotate-label" hidden aria-live="polite"></div>
          <div id="board-color-arc" hidden role="group" aria-label="Cor do elemento" onpointerdown="event.stopPropagation()" onwheel="BoardEditor.onArcWheel(event)"
            onclick="event.stopPropagation()" ondblclick="event.stopPropagation()"></div>
          <div id="board-marquee"
            class="hidden pointer-events-none absolute z-30 rounded-sm">
          </div>

          <!-- Janela flutuante de configurações da Lousa -->
          <div id="board-settings-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
            style="bottom: 4.5rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="hidden absolute right-4 z-40 w-72 sm:w-80 overflow-hidden">
          </div>

          <!-- Painel de colaboração (js/modulos/lousa/collab.js) -->
          <div id="board-collab-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
            style="bottom: 4.75rem;"
            class="hidden absolute right-4 z-40 w-72 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl text-slate-700 dark:text-slate-200">
          </div>

          <!-- Indicador de zoom no canto inferior esquerdo, à mesma distância das duas bordas -->
          <div style="left: 1rem;" class="absolute bottom-4 z-30 flex items-center" onpointerdown="event.stopPropagation()">
            <button type="button" id="board-zoom-label" onclick="BoardEditor.resetView()" title="Centralizar os elementos"
              class="inline-flex items-center gap-1 cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 shadow-md backdrop-blur-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              ${zoomPct}%
            </button>
          </div>

          <!-- Voltar de um link entre lousas (edicao/board-links.js) -->
          <button type="button" id="board-back-fab" onclick="BoardEditor.goBackFromLink()" onpointerdown="event.stopPropagation()" ondblclick="event.stopPropagation()" title="Voltar" aria-label="Voltar">
            <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
          </button>

          <!-- Ajuda: atalhos da Lousa -->
          <button type="button" id="board-help-fab" ${this.helpButtonEnabled ? "" : "hidden"} onclick="ShortcutsHelp.toggle('board', this)" onpointerdown="event.stopPropagation()"
            title="Atalhos da Lousa" aria-label="Atalhos da Lousa" aria-haspopup="dialog" aria-expanded="false"
            class="absolute z-30 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9a3.5 3.5 0 1 1 5.2 3.1c-1.1.6-1.7 1.3-1.7 2.4v.5M12 19h.01"/></svg>
          </button>

          <!-- Botões flutuantes da Lousa (arquivos + Tela cheia + Configurações) -->
          <div class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5" onpointerdown="event.stopPropagation()">
            <button type="button" id="board-collab-fab" onclick="Collab.toggle()"
              title="Colaborar em tempo real" aria-label="Colaborar em tempo real"
              class="w-11 h-11 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.3A6.5 6.5 0 0 1 21.5 20" />
              </svg>
            </button>
            <span class="board-layers-spot">
              <i id="board-layers-count" aria-hidden="true">1</i>
              <button type="button" id="board-layers-fab" onclick="BoardLayers.toggle()"
                title="Camadas" aria-label="Camadas" aria-haspopup="dialog" aria-expanded="false"
                class="text-slate-700 dark:text-slate-200 border">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5" />
                </svg>
              </button>
            </span>
            <button type="button" id="board-files-fab" onclick="BoardFiles.toggle()"
              title="Lousas" aria-label="Lousas" aria-haspopup="dialog" aria-expanded="false"
              class="w-11 h-11 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </button>
            <div class="flex flex-col items-center gap-2">
              <button type="button" id="board-fullscreen-btn" onclick="BoardEditor.toggleBoardFullscreen()"
                title="${this.boardFullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia da lousa'}"
                aria-label="${this.boardFullscreen ? 'Sair da tela cheia' : 'Tela cheia da lousa'}"
                aria-pressed="${this.boardFullscreen ? 'true' : 'false'}"
                class="board-fullscreen-btn">
                ${this.getFullscreenIconHtml()}
              </button>
              <button type="button" id="board-settings-fab" onclick="BoardEditor.toggleSettingsPopover()"
                title="Configurações da lousa"
                aria-label="Configurações da lousa"
                class="relative w-12 h-12 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-xl border-2 border-white/80 dark:border-slate-800 flex items-center justify-center transition-transform active:scale-95">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round"
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    window.BoardFiles?.mount(document.getElementById("board-shell"));
    window.BoardLayers?.mount(document.getElementById("board-shell"));
    this.placeFullscreenButton();
    this.renderNodesAndSvg();
    this.applyViewportTransform();
    this.updateToolbarUI();
    this.hydrateBoardAssets();
  },

  bindGlobalEventsOnce() {
    if (this.eventsBound) return;
    this.eventsBound = true;
    this.bindPenTaps();
    this.bindBoardSplitResizerOnce();
    window.addEventListener("pointerdown", (e) => this.noteTouch(e), true);

    window.addEventListener("pointerdown", (e) => {
      if (!this.canRadialPinch() || e.pointerType === "mouse") return;
      this.radialPinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.radialPinchPointers.size >= 2) {
        this._pendingTapCandidate = null;
        this.lastTouchTap = null;
        this.pinchState = null;
        if (this.interaction?.mode === "draw") {
          this.cleanupLiveDraw(this.interaction);
        }
        this.interaction = null;
        const pts = Array.from(this.radialPinchPointers.values());
        const isNodeSize = this.canRadialPinchNodeSize();
        const textNodes = isNodeSize ? this.getContextTextNodes() : [];
        const node = isNodeSize ? (this.nodeById(this.contextNodeId) || textNodes[0]) : null;
        const arrows = this.contextMenuPage === "arrow-edit" ? this.getContextArrows() : [];
        const arrow = this.contextMenuPage === "arrow-edit" ? (this.arrowById(this.contextArrowId) || arrows[0]) : null;
        this.radialPinchState = {
          mode: isNodeSize ? "node-size" : arrow ? "arrow-width" : "draw-width",
          startDist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startValue: isNodeSize ? (node?.fontSize || 13) : arrow ? this.arrowWidth(arrow) : this.drawWidth,
          historyPushed: false
        };
        this._suppressRadialOutsideCloseUntil = Date.now() + 500;
      }
    }, true);

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "pen") this._penSeenAt = Date.now(); // também com a ponta só perto da tela
      if (this.interaction) this.paceOn();
      if (this.radialPinchPointers.has(e.pointerId)) {
        this.radialPinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.radialPinchState && this.radialPinchPointers.size >= 2) {
          if (!this.canRadialPinch()) {
            this.radialPinchState = null;
          } else {
            const pts = Array.from(this.radialPinchPointers.values());
            const newDist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
            const deltaPx = newDist - this.radialPinchState.startDist;
            if (this.radialPinchState.mode === "node-size") {
              const nodes = this.getContextTextNodes();
              if (nodes.length) {
                const next = Math.min(72, Math.max(8, Math.round(this.radialPinchState.startValue + deltaPx / 8)));
                if (nodes.some(n => (n.fontSize || 13) !== next)) {
                  if (!this.radialPinchState.historyPushed) {
                    this.pushHistory();
                    this.radialPinchState.historyPushed = true;
                  }
                  this.applyNodeFontSizeUI(nodes, next, "gesto de pinça");
                }
              }
            } else if (this.radialPinchState.mode === "arrow-width") {
              const arrows = this.getContextArrows();
              const next = Math.min(24, Math.max(0.5, Math.round((this.radialPinchState.startValue + deltaPx / 14) * 2) / 2));
              if (arrows.length && arrows.some(a => this.arrowWidth(a) !== next)) {
                if (!this.radialPinchState.historyPushed) {
                  this.pushHistory();
                  this.radialPinchState.historyPushed = true;
                }
                this.applyArrowWidthUI(arrows, next, "gesto de pinça");
              }
            } else {
              const rawNext = this.radialPinchState.startValue + deltaPx / 44; // 11 px entre os dedos para cada 0,25
              const next = Math.min(24, Math.max(0.25, Math.round(rawNext * 4) / 4));
              if (next !== this.drawWidth) {
                this.applyDrawWidthUI(next, "gesto de pinça");
              }
            }
            this._suppressRadialOutsideCloseUntil = Date.now() + 350;
            return;
          }
        }
      }
      if (this.paletteDrag) this.onPaletteDragMove(e);
      this.hoverSelectArrow(e);
      if (this.interaction || this.pinchState || (APP.activeTab === "lousa" && !this.radialOpened && this.isCadTool?.(this.activeTool))) this.onViewportPointerMove(e);
      if (APP.activeTab === "lousa" && e.pointerType === "mouse" && !this.paletteDrag) {
        const radial = document.getElementById("board-context-menu");
        if (radial && !radial.classList.contains("hidden") && radial.getAttribute("data-open") === "true") {
          const rect = radial.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (Math.hypot(e.clientX - cx, e.clientY - cy) > 145) {
            this.closeRadialMenu();
          }
        }
      }
    });

    window.addEventListener("pointerup", (e) => {
      const wasRadialPinch = !!this.radialPinchState;
      this.radialPinchPointers.delete(e.pointerId);
      if (this.radialPinchPointers.size < 2) {
        this.radialPinchState = null;
        if (wasRadialPinch) {
          this._suppressRadialOutsideCloseUntil = Date.now() + 350;
          this.activePointers.clear();
          this.pinchState = null;
          return;
        }
      }
      if (APP.activeTab === "lousa" && this.radialOpened && e.pointerType !== "mouse" &&
        this._radialOutsideTapId === e.pointerId &&
        Date.now() > (this._suppressRadialOutsideCloseUntil || 0) &&
        this.radialPinchPointers.size === 0 && !e.target.closest("#board-context-menu") && !e.target.closest("#board-saved-subflow-ctx-menu") && !e.target.closest("#board-custom-shape-ctx-menu")) {
        this._radialOutsideTapId = null;
        this.closeRadialMenu();
      } else if (this._radialOutsideTapId === e.pointerId) {
        this._radialOutsideTapId = null;
      }
      if (this.paletteDrag) this.onPaletteDragEnd(e);
      this.onViewportPointerUp(e);
    });

    window.addEventListener("pointercancel", (e) => {
      const wasRadialPinch = !!this.radialPinchState;
      this.radialPinchPointers.delete(e.pointerId);
      if (this.radialPinchPointers.size < 2) {
        this.radialPinchState = null;
        if (wasRadialPinch) {
          this._suppressRadialOutsideCloseUntil = Date.now() + 350;
          this.activePointers.clear();
          this.pinchState = null;
        }
      }
      if (this.paletteDrag) this.clearPaletteGhost();
      this.onViewportPointerUp(e);
    });

    // Clicar em qualquer lugar fora do elemento (na Lousa, nos botões, na barra lateral) conclui o texto
    window.addEventListener("pointerdown", (e) => {
      if (!this.editingNodeId || this.editingFullscreen || !document.getElementById(`board-node-textarea-${this.editingNodeId}`)) return;
      // A roda de estilos do texto e o seletor de cores dela fazem parte da edição
      if (this._textSel && e.target.closest?.("#board-context-menu, .kb-color-popover")) return;
      if (!e.target.closest?.(`[data-node-id="${this.editingNodeId}"]`)) this.commitNodeEdit(this.editingNodeId);
    }, true);

    window.addEventListener("pointerdown", (e) => {
      if (APP.activeTab === "lousa") {
        if (this.radialOpened && !e.target.closest("#board-context-menu, .kb-color-popover") && !e.target.closest("#board-saved-subflow-ctx-menu") && !e.target.closest("#board-custom-shape-ctx-menu")) {
          if (this.canRadialPinch() && e.pointerType !== "mouse") {
            this._radialOutsideTapId = this.radialPinchPointers.size <= 1 ? e.pointerId : null;
          } else {
            this._radialOutsideTapId = null;
            this.closeRadialMenu();
          }
        }
        if (!e.target.closest("#board-settings-popover, .pd-font-pop") && !e.target.closest("#board-settings-fab")) {
          this.closeSettingsPopover();
        }
      }
    });

    window.addEventListener("keydown", (e) => {
      if (APP.activeTab !== "lousa") return;
      if (e.key === "Escape") {
        if (this.tempPanFromDoubleClick) {
          this.tempPanFromDoubleClick = false;
          this.updateViewportCursor();
        }
        const radial = document.getElementById("board-context-menu");
        if (radial && !radial.classList.contains("hidden")) {
          this.closeRadialMenu();
          return;
        }
        if (this.settingsOpen) {
          this.closeSettingsPopover();
          return;
        }
        if (window.BoardFiles?.open) {
          window.BoardFiles.toggle(false);
          return;
        }
        if (window.BoardLayers?.open) {
          window.BoardLayers.toggle(false);
          return;
        }
        // Sem menu nem janela aberta, o Esc tira a seleção (escrevendo, ele é do texto; no meio de um arraste, espera)
        const writing = this.editingNodeId || document.activeElement?.closest?.("input, textarea, select, [contenteditable='true']");
        if (this.selectedItems.length && !writing && !this.interaction) {
          e.preventDefault();
          this.clearSelection();
          this.syncSelectionDOMClasses();
          this.updateToolbarUI();
          return;
        }
        if (this.boardFullscreen && !this.editingFullscreen) {
          this.toggleBoardFullscreen(false);
          return;
        }
        if (this._customShapeDraft) {
          if (this._customShapeDraft.portMode) {
            this.setCustomShapePortMode(null);
          } else {
            this.cancelCustomShapeCreation();
          }
          return;
        }
        if (this._groupStack?.length && !this.editingNodeId) {
          this.exitCppGroupLevel();
          return;
        }
      }
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;

      // Shift segurado: a ferramenta atual vira Selecionar até a tecla ser solta (no CAD o Shift trava o ângulo)
      if (e.key === "Shift" && !e.repeat && !this.interaction && !this.radialOpened &&
        this.activeTool !== "select" && !this.isCadTool?.(this.activeTool)) {
        this._shiftPrevTool = this.activeTool;
        this.activeTool = "select";
        this.updateViewportCursor();
        this.updateToolbarUI();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && this.hasActiveStdinSession?.()) {
        e.preventDefault();
        this.sendCppInteractiveStdinChunk("", true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        this.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        this.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const selText = window.getSelection?.()?.toString();
        if (!selText && this.selectedItems.length) {
          e.preventDefault();
          this.copySelected();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        if (this.clipboardPreferBoard && this.clipboard?.totalCount > 0) {
          e.preventDefault();
          this.pasteFromClipboard();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (e.shiftKey) this.ungroupSelected();
        else this.groupSelected();
        return;
      }
      if (this.linkKey?.(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && this.selectedItems.length > 1) {
        const selNodes = this.selectedItems
          .filter(s => s.kind === "node")
          .map(s => this.nodeById(s.id))
          .filter(Boolean);
        const hasOut = selNodes.some(n => n.type === "cpp-output" || n.type === "cpp-plot" || this.isCppCsvSinkNode?.(n));
        const hasSrc = selNodes.some(n => n.type === "cpp-input" || n.type === "cpp-func" || n.type === "cpp-op" || n.type === "cpp-matrix" || n.type === "cpp-if" || n.type === "cpp-switch" || n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while" || n.type === "cpp-random" || n.type === "cpp-cast" || n.type === "cpp-delay" || n.type === "cpp-string" || n.type === "cpp-math" || n.type === "cpp-ternary" || n.type === "cpp-map" || n.type === "cpp-set" || n.type === "cpp-adapter" || n.type === "cpp-vector" || n.type === "cpp-csv" || n.type === "cpp-group" || (n.type === "custom-shape" && Array.isArray(n.innerNodes) && n.innerNodes.length > 0));
        if (hasOut && hasSrc) {
          e.preventDefault();
          this.runSelectedCppFlow();
          return;
        }
      }
      if (e.key === " " && !this.spaceHeld) {
        e.preventDefault();
        this.spaceHeld = true;
        this.updateViewportCursor();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && this.selectedItems.length) {
        e.preventDefault();
        this.deleteSelected();
        return;
      }
      // Ordem das camadas: Ctrl+] sobe um passo, Ctrl+[ desce; com Shift, até o fim
      const arrange = (e.ctrlKey || e.metaKey) && !e.altKey && { "]": "forward", "}": "front", "[": "backward", "{": "back" }[e.key];
      if (arrange && this.selectedItems.length) {
        e.preventDefault();
        this.arrangeSelected(e.shiftKey ? (arrange === "forward" || arrange === "front" ? "front" : "back") : arrange);
        return;
      }
      if (e.key.toLowerCase() === "v") this.setTool("select");
      if (e.key.toLowerCase() === "a") this.setTool("arrow");
      if (e.key.toLowerCase() === "p") this.setTool("draw");
    });

    window.addEventListener("keyup", (e) => {
      if (e.key === "Shift") this.endShiftSelect();
      if (e.key === " ") {
        this.spaceHeld = false;
        this.updateViewportCursor();
      }
    });

    window.addEventListener("blur", () => {
      this.endShiftSelect();
      this.clipboardPreferBoard = false;
    });

    window.addEventListener("paste", async (e) => {
      if (APP.activeTab !== "lousa") return;
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItems = items.filter(it => it.type?.startsWith("image/"));
      if (imgItems.length) {
        e.preventDefault();
        // Os arquivos são pegos já: depois de uma espera, o navegador esvazia a área de transferência
        await this.insertImages(imgItems.map(it => it.getAsFile()).filter(Boolean), null, f => f.name || "Imagem colada");
        return;
      }
      if (this.clipboard && this.clipboard.totalCount > 0) {
        e.preventDefault();
        this.pasteFromClipboard();
      }
    });
  },

  setTool(tool) {
    this.tempPanFromDoubleClick = false;
    this.activeTool = tool;
    if (tool === "draw") this.warmChalk();
    if (tool !== "select") {
      this.editingNodeId = null;
    }
    this.updateToolbarUI();
    this.renderSvgLayer?.();
  },

  setDrawColor(colorId) {
    this.drawColorId = colorId;
    this.activeTool = "draw";
    this.updateToolbarUI();
  },

  cycleDrawWidth() {
    const widths = [2, 4, 7];
    const idx = widths.indexOf(this.drawWidth);
    this.drawWidth = widths[(idx + 1) % widths.length];
    this.updateToolbarUI();
  },

  getToolIconSvg(tool) {
    if (tool === "pan") return `<path stroke-linecap="round" stroke-linejoin="round" d="M7 11.5V6a1.5 1.5 0 013 0v5.5m0-6.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V12m0-2.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.5a5.5 5.5 0 01-4.88-2.96L4.6 14.2a1.5 1.5 0 012.66-1.38L8.5 15"/>`;
    if (tool === "arrow") return `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>`;
    if (tool === "erase") return `<path stroke-linecap="round" stroke-linejoin="round" d="M16.5 3.5l4 4-10.8 10.8a2 2 0 01-2.83 0L3.7 15.1a2 2 0 010-2.83L14.5 1.5M9 19.5h11M6.5 12.5l5 5"/>`;
    if (tool === "draw") return this.penOf({ pen: this.drawPen }).icon;
    return `<path stroke-linecap="round" stroke-linejoin="round" d="M4 4l7 16 2.5-6.5L20 11 4 4z"/>`;
  },

  updateToolbarUI() {
    window.CadSketch?.sync();
    this.renderZoomLabel();
    const fab = document.getElementById("board-settings-fab");
    if (fab) {
      const hasActiveOption = this.zoomLocked || this.snapEnabled;
      fab.classList.toggle("ring-2", hasActiveOption);
      fab.classList.toggle("ring-amber-400", hasActiveOption);
    }
    if (this.settingsOpen) {
      this.renderSettingsPopover();
    }
    const menu = document.getElementById("board-context-menu");
    if (menu && !menu.classList.contains("hidden")) {
      this.renderRadialMenu();
    }
    this.updateViewportCursor();
  },

  getFullscreenIconHtml() {
    return this.boardFullscreen
      ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
      : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
  },

  // Na tela cheia os outros botões somem e este desliza até o lugar do de configurações (a animação é do CSS)
  placeFullscreenButton() {
    const btn = document.getElementById("board-fullscreen-btn"), gear = document.getElementById("board-settings-fab");
    if (!btn || !gear) return;
    const middle = el => [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2];
    const [x1, y1] = middle(btn), [x2, y2] = middle(gear);
    btn.style.translate = this.boardFullscreen ? `${x2 - x1}px ${y2 - y1}px` : "";
    btn.style.scale = this.boardFullscreen ? String(gear.offsetWidth / (btn.offsetWidth || 1)) : "";
  },

  toggleBoardFullscreen(forceState) {
    this.boardFullscreen = typeof forceState === "boolean" ? forceState : !this.boardFullscreen;
    const shell = document.getElementById("board-shell");
    const btn = document.getElementById("board-fullscreen-btn");
    if (shell) shell.classList.toggle("is-board-fullscreen", this.boardFullscreen);
    if (this.boardFullscreen) {
      this.closeSettingsPopover();
      window.ShortcutsHelp?.close();
    }
    this.placeFullscreenButton();
    if (btn) {
      btn.innerHTML = this.getFullscreenIconHtml();
      const lbl = this.boardFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia da lousa";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.boardFullscreen ? "Sair da tela cheia" : "Tela cheia da lousa");
      btn.setAttribute("aria-pressed", this.boardFullscreen ? "true" : "false");
    }
  }
};
if (typeof window !== "undefined") window.BoardEditor = BoardEditor;
