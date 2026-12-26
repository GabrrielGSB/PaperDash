/* =========================================================================
   9B. LOUSA INFINITA (MIRÓ/FIGMA LITE: PAN/ZOOM, BLOCOS LATEX, SETAS, DESENHO)
========================================================================= */
const BoardEditor = {
  SHAPE_DEFS: {
    postit: {
      label: "Post-it",
      defaultW: 220,
      defaultH: 170,
      defaultColor: "yellow",
      defaultText: "",
      placeholder: "Post-it... ($E = mc^2$)"
    },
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

  splitOrientation: localStorage.getItem("paperdash-board-split-orientation") || "horizontal",

  splitRatio: Math.min(80, Math.max(20, Number(localStorage.getItem("paperdash-board-split-ratio")) || 50)),

  splitScrollSync: localStorage.getItem("paperdash-board-split-scroll-sync") === "1",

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

  // Fundos: quatro tipos, cada um com as suas variações. `unit`: o que a roda do mouse afasta ou aproxima
  BACKGROUND_TYPES: [
    { id: "solid", label: "Liso" },
    { id: "dots", label: "Pontilhado", unit: "Pontos" },
    { id: "grid", label: "Quadriculado", unit: "Quadros" },
    { id: "lines", label: "Pautado", unit: "Linhas" }
  ],
  // `tiles`: tamanho de cada camada do desenho (styles.css), em passos do fundo
  BACKGROUND_OPTIONS: [
    { id: "solid", type: "solid", label: "Clássico" },
    { id: "solid-contrast", type: "solid", label: "Contraste" },
    { id: "solid-cream", type: "solid", label: "Creme" },
    { id: "solid-blue", type: "solid", label: "Azul" },
    { id: "solid-green", type: "solid", label: "Menta" },
    { id: "solid-rose", type: "solid", label: "Rosado" },
    // `dark`: superfície escura nos dois temas; o que está na Lousa passa às cores claras, como giz
    { id: "solid-chalk", type: "solid", label: "Quadro negro", dark: true, tiles: [38, 27, 45, 8] },
    { id: "dots", type: "dots", label: "Clássico" },
    { id: "warm", type: "dots", label: "Creme" },
    { id: "dots-blue", type: "dots", label: "Azul" },
    { id: "dots-green", type: "dots", label: "Menta" },
    { id: "dots-big", type: "dots", label: "Pontos grandes" },
    { id: "dots-mix", type: "dots", label: "Intercalado", tiles: [1.5] },
    { id: "grid", type: "grid", label: "Clássico" },
    { id: "blueprint", type: "grid", label: "Blueprint" },
    { id: "grid-cream", type: "grid", label: "Creme" },
    { id: "grid-major", type: "grid", label: "Milimetrado", tiles: [5, 5, 1, 1] },
    { id: "grid-diamond", type: "grid", label: "Losangos", tiles: [1.5, 1.5] },
    { id: "grid-check", type: "grid", label: "Xadrez", tiles: [2, 2] },
    { id: "lines", type: "lines", label: "Clássico" },
    { id: "lines-cream", type: "lines", label: "Creme" },
    { id: "lines-note", type: "lines", label: "Caderno" },
    { id: "lines-hand", type: "lines", label: "Caligrafia", tiles: [3, 1] },
    { id: "lines-vertical", type: "lines", label: "Vertical" },
    { id: "lines-diagonal", type: "lines", label: "Diagonal", tiles: [1.5] }
  ],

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

  bgStyle: "dots",

  settingsOpen: false,

  jsonMenuOpen: false,

  anchorPreviewHtml: "",

  alignGuidesHtml: "",

  assetCache: new Map(),

  pendingImageWorldPos: null,

  clipboard: null,

  clipboardPreferBoard: false,

  loadPrefs() {
    try {
      const raw = localStorage.getItem("paperdash-board-prefs");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      this.zoomLocked = !!parsed.zoomLocked;
      this.snapEnabled = !!parsed.snapEnabled;
      this.helpButtonEnabled = parsed.helpButtonEnabled !== false;
      this.writingSounds = parsed.writingSounds !== false;
      if (typeof parsed.alignGuidesEnabled === "boolean") {
        this.alignGuidesEnabled = parsed.alignGuidesEnabled;
      }
      if (this.BACKGROUND_OPTIONS.some(o => o.id === parsed.bgStyle)) {
        this.bgStyle = parsed.bgStyle;
      }
      this.applyBackgroundSize(parsed.bgGridSize);
      if (this.PEN_STYLES?.some(p => p.id === parsed.drawPen)) this.drawPen = parsed.drawPen;
      const step = Math.round(Number(parsed.snapStep));
      if (Number.isFinite(step) && step >= 1 && step <= 200) {
        this.SNAP_STEP = step;
      }
    } catch (e) { }
  },

  savePrefs() {
    try {
      localStorage.setItem("paperdash-board-prefs", JSON.stringify({
        zoomLocked: this.zoomLocked,
        snapEnabled: this.snapEnabled,
        helpButtonEnabled: this.helpButtonEnabled,
        writingSounds: this.writingSounds,
        bgGridSize: this.bgGridSize,
        drawPen: this.drawPen,
        alignGuidesEnabled: this.alignGuidesEnabled,
        bgStyle: this.bgStyle,
        snapStep: this.SNAP_STEP
      }));
    } catch (e) { }
  },

  // botão "?" de atalhos no canto da Lousa (pode ser desligado nas configurações)
  helpButtonEnabled: true,

  toggleHelpButton() {
    this.helpButtonEnabled = !this.helpButtonEnabled;
    this.savePrefs();
    const fab = document.getElementById("board-help-fab");
    if (fab) fab.hidden = !this.helpButtonEnabled;
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  setBackgroundStyle(bgId) {
    if (!this.BACKGROUND_OPTIONS.some(o => o.id === bgId)) return;
    const wasDark = this.isDarkMode();
    this.bgStyle = bgId;
    this.savePrefs();
    const vp = document.getElementById("board-viewport");
    if (vp) vp.setAttribute("data-board-bg", bgId);
    this.applyViewportTransform();
    if (this.isDarkMode() !== wasDark) this.renderNodesAndSvg();
    else this.renderSmudges(document.getElementById("board-svg"));
    this.markBackgroundRing();
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  // Distância entre os pontos ou as linhas do fundo, em px com o zoom em 100%: a mesma para todos os fundos
  BG_STEP: 24,
  bgGridSize: 24,

  applyBackgroundSize(size) {
    const n = Number(size);
    this.bgGridSize = Number.isFinite(n) && n > 0 ? Math.min(120, Math.max(8, Math.round(n * 100) / 100)) : this.BG_STEP;
  },

  backgroundOption(id = this.bgStyle) {
    return this.BACKGROUND_OPTIONS.find(o => o.id === id) || this.BACKGROUND_OPTIONS.find(o => o.id === "dots");
  },

  backgroundType(id = this.bgStyle) {
    return this.BACKGROUND_TYPES.find(t => t.id === this.backgroundOption(id).type);
  },

  // Tamanho das camadas do desenho (background-size) para o zoom dado
  backgroundSizeCss(id = this.bgStyle, zoom = 1) {
    const step = this.backgroundType(id).unit ? this.bgGridSize : this.BG_STEP; // os lisos não seguem a distância escolhida
    return (this.backgroundOption(id).tiles || [1]).map(n => { const px = `${Number((n * step * zoom).toFixed(2))}px`; return `${px} ${px}`; }).join(", ");
  },

  // Roda do mouse (ou pinça) sobre uma amostra: para cima afasta os pontos ou as linhas, para baixo aproxima
  onBackgroundRingWheel(e) {
    const id = e.target.closest("[data-bg-id]")?.dataset.bgId;
    if (!id || !this.backgroundType(id).unit) return; // o liso não tem desenho
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const before = this.bgGridSize;
    // Soma os passos miúdos do touchpad, que sozinhos se perderiam no arredondamento
    this._bgWheel = (this._bgWheel || 0) - delta * (e.ctrlKey ? 0.008 : 0.0015);
    if (Math.abs(this._bgWheel) >= 0.02) {
      this.applyBackgroundSize(before * Math.exp(Math.max(-0.2, Math.min(0.2, this._bgWheel))));
      this._bgWheel = 0;
    }
    if (this.bgStyle !== id) this.setBackgroundStyle(id);
    else if (this.bgGridSize !== before) {
      this.applyViewportTransform();
      this.markBackgroundRing();
      this.savePrefs();
    }
  },

  // Janela circular dos fundos: um anel com uma amostra de cada um e o meio vazio. Nada escurece a Lousa,
  // então a troca é vista na hora, por trás e por dentro do anel
  openBackgroundRing({ origin, onClosed } = {}) {
    const vp = document.getElementById("board-viewport");
    if (!vp || document.getElementById("board-bg-ring")) return;
    const SIZE = 460, OUTER = 214;
    const layer = document.createElement("div");
    layer.id = "board-bg-ring";
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-label", "Fundo da lousa");
    layer.innerHTML = `
      <div class="bg-ring-fit" style="--fit:${Math.min(1, (Math.min(vp.clientWidth, vp.clientHeight) - 16) / SIZE).toFixed(3)}">
        <div class="bg-ring">
          <div class="bg-ring-hub">
            <small>Fundo da lousa</small>
            <strong></strong>
            <em></em>
            <div>
              <button type="button" data-bg-back title="Voltar aos tipos" aria-label="Voltar aos tipos" hidden>
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7l-7 7 7 7"/></svg>
              </button>
              <button type="button" data-bg-close title="Fechar" aria-label="Fechar">
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>`;
    vp.appendChild(layer);
    this.fillBackgroundRing(null);

    const ring = layer.querySelector(".bg-ring");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A janela sai da opção que a abriu e, ao fechar, volta para ela
    const box = ring.getBoundingClientRect();
    const away = origin
      ? { transform: `translate(${origin.x + origin.width / 2 - box.x - box.width / 2}px, ${origin.y + origin.height / 2 - box.y - box.height / 2}px) scale(0.12) rotate(-40deg)`, opacity: 0 }
      : { transform: "scale(0.6) rotate(-40deg)", opacity: 0 };
    const rest = { transform: "none", opacity: 1 };
    if (!calm) ring.animate([away, rest], { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });

    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      window.removeEventListener("keydown", onKey, true);
      const done = () => {
        const shown = layer.isConnected;
        layer.remove();
        if (shown) onClosed?.();
      };
      if (calm || !layer.isConnected) return done();
      layer.style.pointerEvents = "none";
      ring.animate([rest, away], { duration: 300, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }).onfinish = done;
    };
    const onKey = (e) => {
      if (!layer.isConnected) return close(); // a Lousa saiu da tela com a janela aberta
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (layer.dataset.type) this.fillBackgroundRing(null, -1); // do submenu, volta aos tipos
      else close();
    };
    window.addEventListener("keydown", onKey, true);
    // Nada daqui chega à Lousa; clicar fora do anel fecha
    for (const type of ["pointerdown", "pointerup", "pointermove", "click", "dblclick", "contextmenu"]) layer.addEventListener(type, (e) => e.stopPropagation());
    layer.addEventListener("wheel", (e) => { e.preventDefault(); e.stopPropagation(); this.onBackgroundRingWheel(e); }, { passive: false });
    layer.addEventListener("click", (e) => {
      const now = ring.getBoundingClientRect();
      const far = Math.hypot(e.clientX - now.x - now.width / 2, e.clientY - now.y - now.height / 2) > (now.width / SIZE) * (OUTER + 12);
      const pick = e.target.closest("[data-bg-id]");
      if (e.target.closest("[data-bg-close]") || (far && e.detail)) close();
      else if (e.target.closest("[data-bg-back]")) this.fillBackgroundRing(null, -1);
      else if (pick?.dataset.bgType) this.fillBackgroundRing(pick.dataset.bgType, 1);
      else if (pick) this.setBackgroundStyle(pick.dataset.bgId);
    });
    layer.querySelector(".is-active")?.focus({ preventScroll: true });
  },

  // Desenha as fatias do anel: os quatro tipos (`type` null) ou as variações de um deles. `turn`: 1 entra, -1 volta
  fillBackgroundRing(type, turn = 0) {
    const layer = document.getElementById("board-bg-ring");
    if (!layer) return;
    const HALF = 230, INNER = 116, OUTER = 214, GAP = 3;
    const at = (radius, angle) => [HALF + Math.cos(angle) * radius, HALF + Math.sin(angle) * radius].map(v => v.toFixed(1)).join(" ");
    const now = this.backgroundOption();
    // Cada tipo mostra a variação em uso ou, se não for o tipo em uso, a clássica
    const items = type
      ? this.BACKGROUND_OPTIONS.filter(o => o.type === type).map(o => ({ id: o.id, label: o.label }))
      : this.BACKGROUND_TYPES.map(t => ({ id: now.type === t.id ? now.id : t.id, label: t.label, type: t.id }));
    const unit = (id) => this.backgroundType(id).unit;
    const hint = { Pontos: "do espaço entre os pontos", Quadros: "dos quadros", Linhas: "do espaço entre as linhas" };
    const step = (Math.PI * 2) / items.length;
    layer.dataset.type = type || "";
    layer.querySelector("[data-bg-back]").hidden = !type;
    layer.querySelectorAll("[data-bg-id]").forEach(b => b.remove());
    layer.querySelector(".bg-ring-hub").insertAdjacentHTML("beforebegin", items.map((item, i) => {
      const mid = -Math.PI / 2 + i * step;
      const edge = (radius, side) => mid + side * (step / 2 - GAP / radius); // vão com a mesma largura por dentro e por fora
      const d = `M${at(INNER, edge(INNER, -1))}L${at(OUTER, edge(OUTER, -1))}A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, edge(OUTER, 1))}L${at(INNER, edge(INNER, 1))}A${INNER} ${INNER} 0 0 0 ${at(INNER, edge(INNER, -1))}Z`;
      const [x, y] = at((INNER + OUTER) / 2, mid).split(" ");
      return `
        <button type="button" data-bg-id="${item.id}" ${item.type ? `data-bg-type="${item.type}"` : ""} aria-label="${item.label}" ${unit(item.id) ? `title="Gire a roda do mouse aqui para mudar o tamanho ${hint[unit(item.id)]}"` : ""}
          style="clip-path:path('${d}'); --lx:${(Math.cos(mid) * 10).toFixed(1)}px; --ly:${(Math.sin(mid) * 10).toFixed(1)}px;">
          <span data-board-bg="${item.id}" class="board-bg-preview"></span>
          <svg viewBox="0 0 460 460" aria-hidden="true"><path d="${d}"/></svg>
          <b style="left:${x}px; top:${y}px;">${item.label}${item.type ? " ›" : ""}</b>
        </button>`;
    }).join(""));
    this.markBackgroundRing();
    (layer.querySelector("[data-bg-id].is-active") || layer.querySelector("[data-bg-id]"))?.focus({ preventScroll: true });
    if (!turn || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    layer.querySelectorAll("[data-bg-id]").forEach(b => b.animate([
      { transform: `rotate(${turn * -50}deg) scale(${turn > 0 ? 0.75 : 1.2})`, opacity: 0 }, { transform: "none", opacity: 1 }
    ], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
  },

  // Acende no anel o fundo em uso, escreve o nome dele no meio e acerta o tamanho das amostras
  markBackgroundRing() {
    const layer = document.getElementById("board-bg-ring");
    if (!layer) return;
    const now = this.backgroundOption(), current = this.backgroundType();
    layer.querySelectorAll("[data-bg-id]").forEach(b => {
      const on = b.dataset.bgType ? b.dataset.bgType === current.id : b.dataset.bgId === now.id;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector(".board-bg-preview").style.backgroundSize = this.backgroundSizeCss(b.dataset.bgId, 0.75);
    });
    const open = this.BACKGROUND_TYPES.find(t => t.id === layer.dataset.type);
    layer.querySelector(".bg-ring-hub small").textContent = open?.label || "Fundo da lousa";
    layer.querySelector(".bg-ring-hub strong").textContent = open && open === current ? now.label : `${current.label} · ${now.label}`;
    layer.querySelector(".bg-ring-hub em").textContent = current.unit ? `${current.unit}: ${Math.round(this.bgGridSize / this.BG_STEP * 100)}%` : "";
  },

  setSnapStep(px) {
    const clamped = Math.max(1, Math.min(200, Math.round(Number(px) || 24)));
    this.SNAP_STEP = clamped;
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
    return clamped;
  },

  snap(val) {
    return this.snapEnabled
      ? Math.round(val / this.SNAP_STEP) * this.SNAP_STEP
      : Math.round(val);
  },

  getElementBox(kind, item) {
    if (kind === "node") {
      return { minX: item.x, minY: item.y, maxX: item.x + item.w, maxY: item.y + item.h };
    }
    if (kind === "arrow") {
      let box;
      if (item.style === "elbow") {
        const pts = this.getElbowPoints(item);
        const xs = pts.map(p => p[0]);
        const ys = pts.map(p => p[1]);
        box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      } else if (item.style === "curved") {
        const pts = this.getCurveGeometry(item).samples;
        const xs = pts.map(p => p[0]);
        const ys = pts.map(p => p[1]);
        box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      } else {
        box = {
          minX: Math.min(item.x1, item.x2),
          minY: Math.min(item.y1, item.y2),
          maxX: Math.max(item.x1, item.x2),
          maxY: Math.max(item.y1, item.y2)
        };
      }
      const tailG = this.getArrowTailLabelGeometry(item);
      if (tailG) {
        box.minX = Math.min(box.minX, tailG.minX);
        box.minY = Math.min(box.minY, tailG.minY);
        box.maxX = Math.max(box.maxX, tailG.maxX);
        box.maxY = Math.max(box.maxY, tailG.maxY);
      }
      return box;
    }
    if (kind === "stroke" && item.points?.length && !this.isSmudge(item)) {
      const xs = item.points.map(p => p[0]);
      const ys = item.points.map(p => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    if (kind === "cad") {
      return this.getCadShapeBox?.(item) || null;
    }
    return null;
  },

  isPointNearStroke(wp, stroke, tolWorld) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || !pts.length || this.isSmudge(stroke)) return false;
    const tol = tolWorld + this.strokeReach(stroke) / 2;
    if (pts.length === 1) return Math.hypot(wp.x - pts[0][0], wp.y - pts[0][1]) <= tol;
    for (let i = 1; i < pts.length; i++) {
      if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tol) return true;
    }
    return false;
  },

  // Deixa uma cópia do que vai ser apagado sumindo por cima da Lousa. Chamar antes de redesenhar.
  fadeOutElements(items) {
    const world = document.getElementById("board-world");
    if (!world || !items.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const attrs = { node: "data-node-id", arrow: "data-arrow-id", stroke: "data-stroke-id", cad: "data-cad-id" };
    const ns = "http://www.w3.org/2000/svg";
    let svg = null;
    const ghosts = [];
    const strip = el => [el, ...el.querySelectorAll("*")].forEach(n => {
      ["id", "data-node-id", "data-arrow-id", "data-stroke-id", "data-cad-id"].forEach(a => n.removeAttribute(a));
      n.style.pointerEvents = "none";
    });
    items.slice(0, 200).forEach(({ kind, id }) => {
      const sel = `[${attrs[kind]}="${id}"]`;
      if (kind === "node") {
        const el = document.querySelector(`#board-nodes .board-node${sel}`);
        if (el) ghosts.push({ el: el.cloneNode(true), host: world });
        return;
      }
      document.querySelectorAll(`#board-svg ${sel}`).forEach(el => {
        // Alças de edição e áreas invisíveis de clique ficam de fora
        if (el.parentElement.closest(sel) || el.tagName === "circle" || el.getAttribute("stroke") === "transparent") return;
        if (!svg) {
          svg = document.createElementNS(ns, "svg");
          svg.setAttribute("width", "1");
          svg.setAttribute("height", "1");
          svg.setAttribute("overflow", "visible");
          svg.setAttribute("class", "board-fade-layer");
          world.appendChild(svg);
        }
        ghosts.push({ el: el.cloneNode(true), host: svg });
      });
    });
    ghosts.forEach(({ el, host }) => {
      strip(el);
      el.classList.remove("is-selected");
      el.classList.add("board-fade-out");
      host.appendChild(el);
    });
    const added = [...ghosts.map(g => g.el), ...(svg ? [svg] : [])];
    setTimeout(() => added.forEach(el => el.remove()), 320);
  },

  // Faz surgir o que acabou de ser colocado (tudo que não existia antes). Chamar depois de redesenhar.
  popInNewElements(idsBefore) {
    if (!this.board) return;
    const added = [
      ...this.board.nodes.filter(n => !idsBefore.has(n.id)).map(n => `#board-nodes .board-node[data-node-id="${n.id}"]`),
      ...this.board.arrows.filter(a => !idsBefore.has(a.id)).map(a => `#board-svg [data-arrow-id="${a.id}"]`)
    ];
    if (!added.length) return;
    const els = [...document.querySelectorAll(added.join(","))].filter(el => el.tagName !== "circle");
    els.forEach(el => el.classList.add("board-pop-in"));
    setTimeout(() => els.forEach(el => el.classList.remove("board-pop-in")), 550);
  },

  // Com a ferramenta de seta, passar o mouse sobre uma seta já mostra as alças dela
  hoverSelectArrow(e) {
    if (APP.activeTab !== "board" || !this.board || this.activeTool !== "arrow") return;
    if (e.pointerType !== "mouse" || e.buttons || this.interaction || this.radialOpened) return;
    if (document.getElementById("board-arrow-tail-editor")) return;
    const el = e.target.closest?.("#board-svg [data-arrow-id], #board-svg [data-arrow-curve], #board-svg [data-arrow-elbow]");
    const id = el ? (el.dataset.arrowId || el.dataset.arrowCurve || el.dataset.arrowElbow) : null;
    if (id) {
      if (this.isItemSelected("arrow", id)) return;
      this.setSingleSelected("arrow", id);
      this._hoverArrowId = id;
    } else {
      if (!this._hoverArrowId) return;
      if (this.isItemSelected("arrow", this._hoverArrowId)) this.clearSelection();
      this._hoverArrowId = null;
    }
    this.renderSvgLayer();
  },

  endShiftSelect() {
    const prev = this._shiftPrevTool;
    if (!prev) return;
    this._shiftPrevTool = null;
    // Se outra ferramenta foi escolhida enquanto o Shift estava apertado, ela fica
    if (this.activeTool !== "select") return;
    this.activeTool = prev;
    this.updateViewportCursor();
    this.updateToolbarUI();
  },

  eraseAtClient(clientX, clientY, it) {
    if (!this.board) return;
    const wp = this.screenToWorld(clientX, clientY);
    const zoom = this.board.viewport?.zoom || 1;
    const tol = 9 / zoom;
    const hitNodes = this.board.nodes.filter(n => this.isPointInNodeBox(wp, n));
    const hitArrows = this.board.arrows.filter(a => this.isPointNearArrow(wp, a, tol + (a.width || 2.5) / 2));
    const hitStrokes = this.board.strokes.filter(s => this.isPointNearStroke(wp, s, tol));
    const hitCad = (this.board.cadShapes || []).filter(c => this.isPointNearCadShape?.(wp, c, tol));
    this.wipeChalk(wp, hitStrokes, it);
    if (!hitNodes.length && !hitArrows.length && !hitStrokes.length && !hitCad.length) return;
    if (it && !it.pushed) {
      this.pushHistory();
      it.pushed = true;
    }
    this.fadeOutElements([
      ...hitNodes.slice(-1).map(n => ({ kind: "node", id: n.id })),
      ...hitArrows.map(a => ({ kind: "arrow", id: a.id })),
      ...hitStrokes.map(s => ({ kind: "stroke", id: s.id })),
      ...hitCad.map(c => ({ kind: "cad", id: c.id }))
    ]);
    // Em cada passada apaga apenas o elemento mais ao topo sob a borracha: nós têm prioridade sobre traços/setas
    if (hitNodes.length) {
      const top = hitNodes[hitNodes.length - 1];
      this.board.nodes = this.board.nodes.filter(n => n.id !== top.id);
      if (this.editingNodeId === top.id) this.editingNodeId = null;
    }
    if (hitArrows.length) {
      const ids = new Set(hitArrows.map(a => a.id));
      this.board.arrows = this.board.arrows.filter(a => !ids.has(a.id));
    }
    if (hitStrokes.length) {
      const ids = new Set(hitStrokes.map(s => s.id));
      this.board.strokes = this.board.strokes.filter(s => !ids.has(s.id));
    }
    if (hitCad.length) {
      const ids = new Set(hitCad.map(c => c.id));
      this.board.cadShapes = (this.board.cadShapes || []).filter(c => !ids.has(c.id));
    }
    this.clearSelection();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  cleanupLiveDraw(it) {
    if (!it) return;
    if (it.sound) this.stopWritingSound();
    if (it.rafId) {
      cancelAnimationFrame(it.rafId);
      it.rafId = 0;
    }
    it.liveCanvas?.remove();
    it.livePath?.remove();
  },

  flushLiveDraw(it) {
    if (!it || it.mode !== "draw") return;
    const ctx = it.ctx;
    const pts = it.points;
    if (!ctx || !pts || pts.length < 2) return;
    if (it.pen) return this.drawLivePen(it);
    const { panX, panY, zoom } = it;
    let i = Math.max(1, it.drawnCount || 1);
    ctx.beginPath();
    if (i === 1) {
      const p0x = pts[0][0] * zoom + panX;
      const p0y = pts[0][1] * zoom + panY;
      const p1x = pts[1][0] * zoom + panX;
      const p1y = pts[1][1] * zoom + panY;
      ctx.moveTo(p0x, p0y);
      if (pts.length === 2) {
        ctx.lineTo(p1x, p1y);
      } else {
        ctx.lineTo((p0x + p1x) / 2, (p0y + p1y) / 2);
      }
      i = 2;
    } else {
      const prev = pts[i - 2];
      const curr = pts[i - 1];
      ctx.moveTo(((prev[0] + curr[0]) / 2) * zoom + panX, ((prev[1] + curr[1]) / 2) * zoom + panY);
    }
    for (; i < pts.length; i++) {
      const c = pts[i - 1];
      const n = pts[i];
      ctx.quadraticCurveTo(
        c[0] * zoom + panX,
        c[1] * zoom + panY,
        ((c[0] + n[0]) / 2) * zoom + panX,
        ((c[1] + n[1]) / 2) * zoom + panY
      );
    }
    ctx.stroke();
    it.drawnCount = pts.length;
  },

  simplifyStrokePoints(points, tolerance = 0.8) {
    if (!Array.isArray(points) || points.length <= 4) return points;
    const sqTol = tolerance * tolerance;
    const sqSegDist = (p, a, b) => {
      let x = a[0], y = a[1];
      let dx = b[0] - x, dy = b[1] - y;
      if (dx !== 0 || dy !== 0) {
        const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
        if (t > 1) { x = b[0]; y = b[1]; }
        else if (t > 0) { x += dx * t; y += dy * t; }
      }
      dx = p[0] - x; dy = p[1] - y;
      return dx * dx + dy * dy;
    };
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [first, last] = stack.pop();
      let maxSq = sqTol, idx = -1;
      for (let i = first + 1; i < last; i++) {
        const d = sqSegDist(points[i], points[first], points[last]);
        if (d > maxSq) { maxSq = d; idx = i; }
      }
      if (idx !== -1) {
        keep[idx] = 1;
        stack.push([first, idx], [idx, last]);
      }
    }
    const out = [];
    for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
    return out;
  },

  startToolHold(e) {
    this.cancelToolHold();
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const hold = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, timer: null };
    hold.timer = setTimeout(() => {
      if (this._toolHold !== hold) return;
      this._toolHold = null;
      if (!this.activePointers.has(hold.pointerId) || this.activePointers.size !== 1) return;
      const it = this.interaction;
      if (it && it.pointerId === hold.pointerId) {
        if (it.mode === "draw") this.cleanupLiveDraw(it);
        this.interaction = null;
      }
      const toErase = this.activeTool === "draw";
      this.setTool(toErase ? "erase" : "draw");
      this.updateViewportCursor();
      if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) { } }
      showToast(toErase ? "Borracha ativada (segure novamente para voltar ao desenho)." : "Desenho livre ativado.", "info");
    }, 1000);
    this._toolHold = hold;
  },

  cancelToolHold() {
    if (this._toolHold) {
      clearTimeout(this._toolHold.timer);
      this._toolHold = null;
    }
  },

  segmentIntersectsBox(x1, y1, x2, y2, box) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - box.minX],
      [dx, box.maxX - x1],
      [-dy, y1 - box.minY],
      [dy, box.maxY - y1]
    ];
    for (const [p, q] of checks) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  },

  getBoardId() {
    return APP.currentPaper?.paper_id ? `paper:${APP.currentPaper.paper_id}` : "global-board";
  },

  createEmptyBoard(boardId) {
    return {
      board_id: boardId || this.getBoardId(),
      updated_at: new Date().toISOString(),
      viewport: { panX: 120, panY: 80, zoom: 1 },
      nodes: [],
      arrows: [],
      strokes: [],
      cadShapes: []
    };
  },

  async loadForCurrentContext() {
    const boardId = this.getBoardId();
    let rec = APP.boardMemory[boardId] || null;
    if (!rec && DB.available) {
      try {
        rec = await DB.getBoard(boardId);
      } catch (e) {
        console.warn("Aviso ao carregar lousa:", e);
      }
    }
    this.board = rec
      ? {
        board_id: boardId,
        updated_at: rec.updated_at || new Date().toISOString(),
        viewport: { panX: 120, panY: 80, zoom: 1, ...(rec.viewport || {}) },
        nodes: Array.isArray(rec.nodes) ? rec.nodes : [],
        arrows: Array.isArray(rec.arrows) ? rec.arrows : [],
        strokes: Array.isArray(rec.strokes) ? rec.strokes : [],
        cadShapes: Array.isArray(rec.cadShapes) ? rec.cadShapes : []
      }
      : this.createEmptyBoard(boardId);
    APP.boardMemory[boardId] = this.board;
    this._groupStack = [];
    document.getElementById("board-cpp-group-breadcrumb")?.remove();
    this.clearSelection();
    this.editingNodeId = null;
    this.history = [];
    this.redoStack = [];
    await this.hydrateBoardAssets();
    if (APP.activeTab === "board") {
      this.renderNodesAndSvg();
      this.applyViewportTransform();
      this.updateToolbarUI();
    }
  },

  async hydrateBoardAssets() {
    if (!this.board || !DB.available) return;
    const missingIds = [...new Set(
      this.board.nodes
        .filter(n => (n.type === "image" || n.type === "model3d") && n.assetId && !this.assetCache.has(n.assetId))
        .map(n => n.assetId)
    )];
    if (!missingIds.length) return;
    await Promise.all(missingIds.map(async (assetId) => {
      try {
        const rec = await DB.getBoardAsset(assetId);
        if (rec?.data_url) this.assetCache.set(assetId, rec.data_url);
      } catch (e) {
        console.warn("Aviso ao carregar imagem da lousa:", e);
      }
    }));
    if (APP.activeTab === "board") {
      this.renderNodesAndSvg();
    }
  },

  readAndNormalizeImage(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Falha ao ler arquivo de imagem."));
      reader.onload = () => {
        const rawUrl = reader.result;
        const img = new Image();
        img.onerror = () => reject(new Error("Imagem inválida ou corrompida."));
        img.onload = () => {
          const nw = img.naturalWidth || 320;
          const nh = img.naturalHeight || 240;
          const maxSide = 1800;
          const skipReencode = blob.type === "image/gif" || blob.type === "image/svg+xml";
          if (!skipReencode && (nw > maxSide || nh > maxSide)) {
            const scale = Math.min(maxSide / nw, maxSide / nh);
            const cw = Math.max(1, Math.round(nw * scale));
            const ch = Math.max(1, Math.round(nh * scale));
            const canvas = document.createElement("canvas");
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0, cw, ch);
              const outMime = blob.type === "image/png" ? "image/png" : "image/webp";
              const outUrl = canvas.toDataURL(outMime, 0.88);
              resolve({ dataUrl: outUrl, width: cw, height: ch });
              return;
            }
          }
          resolve({ dataUrl: rawUrl, width: nw, height: nh });
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(blob);
    });
  },

  triggerImageUpload(worldPos = null) {
    this.pendingImageWorldPos = worldPos;
    document.getElementById("board-image-input")?.click();
  },

  async handleImageFileInput(e) {
    const files = Array.from(e.target?.files || []).filter(f => f.type?.startsWith("image/"));
    const pos = this.pendingImageWorldPos;
    this.pendingImageWorldPos = null;
    if (e.target) e.target.value = "";
    if (!files.length) return;
    for (let i = 0; i < files.length; i++) {
      const offsetPos = pos ? { x: pos.x + i * 24, y: pos.y + i * 24 } : null;
      await this.insertImageFromBlob(files[i], offsetPos, files[i].name);
    }
  },

  async insertImageFromBlob(blob, worldPos = null, fileName = "Imagem") {
    if (!this.board || !blob) return;
    try {
      const { dataUrl, width, height } = await this.readAndNormalizeImage(blob);
      const assetId = this.genId("img");
      this.assetCache.set(assetId, dataUrl);
      if (DB.available) {
        DB.saveBoardAsset({
          asset_id: assetId,
          data_url: dataUrl,
          mime: blob.type || "image/png",
          created_at: new Date().toISOString()
        }).catch(err => console.warn("Aviso ao salvar imagem no IndexedDB:", err));
      }

      let target = worldPos;
      if (!target) {
        const vp = document.getElementById("board-viewport");
        if (vp) {
          const r = vp.getBoundingClientRect();
          target = this.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
        } else {
          target = { x: 200, y: 160 };
        }
      }

      const aspectRatio = width / Math.max(1, height);
      const w = Math.round(Math.min(360, Math.max(140, width)));
      const h = Math.max(48, Math.round(w / aspectRatio));

      this.pushHistory();
      const node = {
        id: this.genId("node"),
        type: "image",
        assetId,
        alt: fileName || "Imagem",
        aspectRatio,
        x: this.snap(target.x - w / 2),
        y: this.snap(target.y - h / 2),
        w,
        h,
        color: "neutral"
      };
      this.board.nodes.push(node);
      this.setSingleSelected("node", node.id);
      this.activeTool = "select";
      this.scheduleSave();
      this.renderNodesAndSvg();
      this.updateToolbarUI();
    } catch (err) {
      console.error(err);
      showToast("Não foi possível inserir a imagem.", "error");
    }
  },

  onViewportDragOver(e) {
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.remove("hidden");
  },

  onViewportDragLeave(e) {
    if (e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.add("hidden");
  },

  async onViewportDrop(e) {
    e.preventDefault();
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.add("hidden");
    const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type?.startsWith("image/"));
    if (!files.length) {
      showToast("Solte apenas arquivos de imagem na lousa.", "info");
      return;
    }
    const wp = this.screenToWorld(e.clientX, e.clientY);
    for (let i = 0; i < files.length; i++) {
      await this.insertImageFromBlob(files[i], { x: wp.x + i * 24, y: wp.y + i * 24 }, files[i].name);
    }
  },

  scheduleSave() {
    if (!this.board || this._customShapeDraft) return;
    const nowIso = new Date().toISOString();
    this.board.updated_at = nowIso;
    let boardToPersist = this.board;
    if (this._groupStack?.length) {
      const rootFrame = this._groupStack[0];
      boardToPersist = {
        ...this.board,
        updated_at: nowIso,
        viewport: rootFrame.parentViewport || this.board.viewport,
        nodes: rootFrame.parentNodes || this.board.nodes,
        arrows: rootFrame.parentArrows || this.board.arrows,
        strokes: rootFrame.parentStrokes || this.board.strokes,
        cadShapes: rootFrame.parentCadShapes || this.board.cadShapes || []
      };
    }
    APP.boardMemory[this.board.board_id] = boardToPersist;
    if (!DB.available) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      try {
        await DB.saveBoard(boardToPersist);
      } catch (e) {
        console.warn("Erro ao salvar lousa:", e);
      }
    }, 300);
  },

  genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  },

  isDarkMode() {
    return document.documentElement.classList.contains("dark") || !!this.backgroundOption().dark;
  },

  resolveStrokeHex(colorId) {
    const entry = this.STROKE_COLORS.find(c => c.id === colorId) || this.STROKE_COLORS[0];
    return this.isDarkMode() ? entry.dark : entry.light;
  },

  resolveNodePalette(colorKey) {
    const p = this.COLORS[colorKey] || this.COLORS.neutral;
    const dark = this.isDarkMode();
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
    }
    this.loadPrefs();
    this.bindGlobalEventsOnce();
    const zoomPct = Math.round((this.board.viewport?.zoom || 1) * 100);

    main.innerHTML = `
      <div id="board-shell" class="w-full h-full flex relative bg-slate-50 dark:bg-slate-950 select-none overflow-hidden${this.boardFullscreen ? ' is-board-fullscreen' : ''}">
        <!-- Lousa infinita -->
        <input type="file" id="board-image-input" accept="image/*" multiple class="hidden"
          onchange="BoardEditor.handleImageFileInput(event)" />
        <input type="file" id="board-json-input" accept=".json,application/json" class="hidden"
          onchange="BoardEditor.handleBoardJsonInput(event)" />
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
            class="hidden absolute z-30 items-center gap-1 px-2 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-lg">
          </div>
          <div id="board-marquee"
            class="hidden pointer-events-none absolute z-30 rounded-sm">
          </div>

          <!-- Janela flutuante de configurações da Lousa -->
          <div id="board-settings-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
            style="bottom: 7.25rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="hidden absolute right-4 z-40 w-72 sm:w-80 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          </div>

          <!-- Janela flutuante de JSON exclusivo da Lousa -->
          <div id="board-json-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
            style="bottom: 4.75rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="hidden absolute right-4 z-40 w-72 sm:w-80 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          </div>

          <!-- Painel de colaboração (js/collab.js) -->
          <div id="board-collab-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
            style="bottom: 4.75rem;"
            class="hidden absolute right-4 z-40 w-72 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl text-slate-700 dark:text-slate-200">
          </div>

          <!-- Indicador de zoom no canto inferior esquerdo, à mesma distância das duas bordas -->
          <div style="left: 1rem;" class="absolute bottom-4 z-30 flex items-center" onpointerdown="event.stopPropagation()">
            <button type="button" id="board-zoom-label" onclick="BoardEditor.resetView()" title="Resetar zoom e centralizar"
              class="inline-flex items-center gap-1 cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 shadow-md backdrop-blur-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              ${zoomPct}%
            </button>
          </div>

          <!-- Ajuda: atalhos da Lousa -->
          <button type="button" id="board-help-fab" ${this.helpButtonEnabled ? "" : "hidden"} onclick="ShortcutsHelp.toggle('board', this)" onpointerdown="event.stopPropagation()"
            title="Atalhos da Lousa" aria-label="Atalhos da Lousa" aria-haspopup="dialog" aria-expanded="false"
            class="absolute z-30 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9a3.5 3.5 0 1 1 5.2 3.1c-1.1.6-1.7 1.3-1.7 2.4v.5M12 19h.01"/></svg>
          </button>

          <!-- Botões flutuantes da Lousa (JSON da lousa + Tela cheia + Configurações) -->
          <div class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5" onpointerdown="event.stopPropagation()">
            <button type="button" id="board-collab-fab" onclick="Collab.toggle()"
              title="Colaborar em tempo real" aria-label="Colaborar em tempo real"
              class="w-11 h-11 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.3A6.5 6.5 0 0 1 21.5 20" />
              </svg>
            </button>
            <button type="button" id="board-json-fab" onclick="BoardEditor.toggleBoardJsonPopover()"
              title="JSON da lousa (salvar / carregar)"
              aria-label="JSON da lousa"
              aria-expanded="${this.jsonMenuOpen ? 'true' : 'false'}"
              class="w-11 h-11 rounded-full bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8 5a2 2 0 00-2 2v3a2 2 0 01-2 2 2 2 0 012 2v3a2 2 0 002 2m8-14a2 2 0 012 2v3a2 2 0 002 2 2 2 0 00-2 2v3a2 2 0 01-2 2" />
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

    this.renderNodesAndSvg();
    this.applyViewportTransform();
    this.updateToolbarUI();
    this.hydrateBoardAssets();
  },

  bindGlobalEventsOnce() {
    if (this.eventsBound) return;
    this.eventsBound = true;
    this.bindBoardSplitResizerOnce();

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
        const node = isNodeSize ? this.board?.nodes.find(n => n.id === this.contextNodeId) : null;
        this.radialPinchState = {
          mode: isNodeSize ? "node-size" : "draw-width",
          startDist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startValue: isNodeSize ? (node?.fontSize || 13) : this.drawWidth,
          historyPushed: false
        };
        this._suppressRadialOutsideCloseUntil = Date.now() + 500;
      }
    }, true);

    window.addEventListener("pointermove", (e) => {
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
              const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
              if (node) {
                const next = Math.min(72, Math.max(8, Math.round(this.radialPinchState.startValue + deltaPx / 8)));
                if (next !== (node.fontSize || 13)) {
                  if (!this.radialPinchState.historyPushed) {
                    this.pushHistory();
                    this.radialPinchState.historyPushed = true;
                  }
                  this.applyNodeFontSizeUI(node, next, "gesto de pinça");
                }
              }
            } else {
              const rawNext = this.radialPinchState.startValue + deltaPx / 14;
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
      if (this.interaction || this.pinchState || (APP.activeTab === "board" && !this.radialOpened && this.isCadTool?.(this.activeTool))) this.onViewportPointerMove(e);
      if (APP.activeTab === "board" && e.pointerType === "mouse" && !this.paletteDrag) {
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
      if (APP.activeTab === "board" && this.radialOpened && e.pointerType !== "mouse" &&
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

    window.addEventListener("pointerdown", (e) => {
      if (APP.activeTab === "board") {
        if (this.radialOpened && !e.target.closest("#board-context-menu") && !e.target.closest("#board-saved-subflow-ctx-menu") && !e.target.closest("#board-custom-shape-ctx-menu")) {
          if (this.canRadialPinch() && e.pointerType !== "mouse") {
            this._radialOutsideTapId = this.radialPinchPointers.size <= 1 ? e.pointerId : null;
          } else {
            this._radialOutsideTapId = null;
            this.closeRadialMenu();
          }
        }
        if (!e.target.closest("#board-settings-popover") && !e.target.closest("#board-settings-fab")) {
          this.closeSettingsPopover();
        }
        if (!e.target.closest("#board-json-popover") && !e.target.closest("#board-json-fab")) {
          this.closeBoardJsonPopover();
        }
      }
    });

    window.addEventListener("keydown", (e) => {
      if (APP.activeTab !== "board") return;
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
        if (this.jsonMenuOpen) {
          this.closeBoardJsonPopover();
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

      if ((this.isCadTool?.(this.activeTool) || this.cadDraft || e.key === "F8") && this.onCadKeyDown?.(e)) {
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
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && this.selectedItems.length > 1) {
        const selNodes = this.selectedItems
          .filter(s => s.kind === "node")
          .map(s => this.board?.nodes.find(n => n.id === s.id))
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
      if (APP.activeTab !== "board") return;
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItems = items.filter(it => it.type?.startsWith("image/"));
      if (imgItems.length) {
        e.preventDefault();
        for (let i = 0; i < imgItems.length; i++) {
          const file = imgItems[i].getAsFile();
          if (file) await this.insertImageFromBlob(file, null, file.name || "Imagem colada");
        }
        return;
      }
      if (this.clipboard && this.clipboard.totalCount > 0) {
        e.preventDefault();
        this.pasteFromClipboard();
      }
    });
  },

  togglePalette() {
    this.paletteOpen = !this.paletteOpen;
    const pal = document.getElementById("board-palette");
    if (pal) {
      pal.classList.toggle("hidden", !this.paletteOpen);
      pal.classList.toggle("flex", this.paletteOpen);
    }
  },

  setTool(tool) {
    this.tempPanFromDoubleClick = false;
    if (!this.isCadTool?.(tool)) {
      this.cadDraft = null;
      this.cadHoverSnap = null;
      this.hideCadHud?.();
    } else if (this.cadDraft && this.cadDraft.tool !== tool) {
      this.cadDraft = null;
      this.hideCadHud?.();
    }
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
    const zoomLbl = document.getElementById("board-zoom-label");
    if (zoomLbl && this.board) {
      const pct = `${Math.round(this.board.viewport.zoom * 100)}%`;
      zoomLbl.innerHTML = this.zoomLocked
        ? `<svg class="w-3 h-3 text-amber-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg><span>${pct}</span>`
        : pct;
      zoomLbl.title = this.zoomLocked ? "Zoom travado (clique para centralizar posição)" : "Resetar zoom e centralizar";
    }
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

  toggleSettingsPopover() {
    if (this.settingsOpen) this.closeSettingsPopover();
    else this.openSettingsPopover();
  },

  getFullscreenIconHtml() {
    return this.boardFullscreen
      ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
      : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
  },

  toggleBoardFullscreen(forceState) {
    this.boardFullscreen = typeof forceState === "boolean" ? forceState : !this.boardFullscreen;
    const shell = document.getElementById("board-shell");
    const btn = document.getElementById("board-fullscreen-btn");
    if (shell) shell.classList.toggle("is-board-fullscreen", this.boardFullscreen);
    if (btn) {
      btn.innerHTML = this.getFullscreenIconHtml();
      const lbl = this.boardFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia da lousa";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.boardFullscreen ? "Sair da tela cheia" : "Tela cheia da lousa");
      btn.setAttribute("aria-pressed", this.boardFullscreen ? "true" : "false");
    }
  },

  openSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return;
    this.closeRadialMenu();
    this.closeBoardJsonPopover();
    this.settingsOpen = true;
    pop.classList.remove("hidden");
    this.renderSettingsPopover();
    this.animateSettingsPopover(pop, false);
  },

  // O menu cresce a partir do botão de configurações, logo abaixo dele, e ao fechar volta para lá
  animateSettingsPopover(pop, closing) {
    this._settingsAnim?.cancel();
    this._settingsAnim = null;
    pop.style.pointerEvents = closing ? "none" : "";
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (closing) pop.classList.add("hidden");
      return;
    }
    const small = { opacity: 0, transform: "perspective(900px) translateY(26px) rotateX(-14deg) scale(0.3)" };
    const full = { opacity: 1, transform: "perspective(900px)" };
    const anim = this._settingsAnim = pop.animate(closing ? [full, small] : [small, full], {
      duration: closing ? 240 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: closing ? "forwards" : "none"
    });
    anim.onfinish = () => {
      if (closing) pop.classList.add("hidden");
      anim.cancel();
      if (this._settingsAnim === anim) this._settingsAnim = null;
    };
  },

  // O menu de configurações se recolhe enquanto o editor cresce a partir da opção; ao fechar, o caminho volta
  openRadialEditorFromSettings(button) {
    this.openFromSettings(button, (from) => this.openRadialMenuEditor(from));
  },

  // `open` recebe { origin, onClosed }: de onde a janela surge e o que fazer quando ela fecha
  openFromSettings(button, open) {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return open({});
    const origin = button.getBoundingClientRect();
    this.closeSettingsPopover();
    open({
      origin,
      onClosed: () => {
        if (!document.getElementById("board-settings-fab")?.offsetParent) return;
        this.openSettingsPopover();
      }
    });
  },

  closeSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (pop && this.settingsOpen) this.animateSettingsPopover(pop, true);
    this.settingsOpen = false;
  },

  toggleBoardJsonPopover() {
    if (this.jsonMenuOpen) this.closeBoardJsonPopover();
    else this.openBoardJsonPopover();
  },

  openBoardJsonPopover() {
    const pop = document.getElementById("board-json-popover");
    if (!pop) return;
    this.closeRadialMenu();
    this.closeSettingsPopover();
    this.jsonMenuOpen = true;
    pop.classList.remove("hidden");
    const fab = document.getElementById("board-json-fab");
    if (fab) {
      fab.setAttribute("aria-expanded", "true");
      fab.classList.add("ring-2", "ring-brand-500/30", "border-brand-500", "text-brand-600", "dark:text-brand-300");
    }
    this.renderBoardJsonPopover();
  },

  closeBoardJsonPopover() {
    const pop = document.getElementById("board-json-popover");
    this.jsonMenuOpen = false;
    if (pop) pop.classList.add("hidden");
    const fab = document.getElementById("board-json-fab");
    if (fab) {
      fab.setAttribute("aria-expanded", "false");
      fab.classList.remove("ring-2", "ring-brand-500/30", "border-brand-500", "text-brand-600", "dark:text-brand-300");
    }
  },

  renderBoardJsonPopover() {
    const pop = document.getElementById("board-json-popover");
    if (!pop) return;
    const nodesCount = this.board?.nodes?.length || 0;
    const arrowsCount = this.board?.arrows?.length || 0;
    const strokesCount = this.board?.strokes?.length || 0;

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-900 dark:text-white">JSON da Lousa</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Exportar ou substituir apenas esta lousa</div>
        </div>
        <button type="button" onclick="BoardEditor.closeBoardJsonPopover()" aria-label="Fechar"
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="p-3.5 space-y-2.5">
        <div class="px-3 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
          <span>Conteúdo atual</span>
          <span class="font-semibold tabular-nums text-slate-800 dark:text-slate-100">${nodesCount} formas • ${arrowsCount} setas • ${strokesCount} traços</span>
        </div>

        <button type="button" onclick="BoardEditor.exportBoardJson()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Baixar JSON da lousa</span>
        </button>

        <button type="button" onclick="BoardEditor.triggerBoardJsonImport()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm transition">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Carregar JSON na lousa</span>
        </button>

        <p class="text-[10.5px] leading-snug text-slate-500 dark:text-slate-400 px-0.5">
          Ao carregar, apenas os elementos da lousa serão substituídos — o documento, anotações e quadro permanecem intactos.
        </p>
      </div>
    `;
  },

  buildBoardJsonFilename() {
    let base = "lousa";
    if (typeof buildPaperJsonFilename === "function" && APP.currentPaper) {
      base = buildPaperJsonFilename(APP.currentPaper).replace(/\.json$/i, "");
    } else if (APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id) {
      base = (APP.currentPaper.meta?.title || APP.currentPaper.paper_id)
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " - ")
        .replace(/\s+/g, " ")
        .replace(/^[.\s]+|[.\s]+$/g, "")
        .trim() || "lousa";
    }
    return `${base.slice(0, 108).trim()} - lousa.json`;
  },

  async exportBoardJson() {
    if (!this.board) return;
    if (this.editingNodeId) {
      this.commitNodeEdit(this.editingNodeId);
    }
    const nodes = this.board.nodes || [];
    const arrows = this.board.arrows || [];
    const strokes = this.board.strokes || [];
    if (!nodes.length && !arrows.length && !strokes.length) {
      showToast("A lousa está vazia. Adicione elementos antes de exportar.", "info");
      return;
    }

    const payload = {
      schema_version: "paperdash_board_v1",
      exported_at: new Date().toISOString(),
      paper_title: APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id || "",
      board: JSON.parse(JSON.stringify(this.board))
    };

    const assetIds = [...new Set(
      nodes.filter(n => (n.type === "image" || n.type === "model3d") && n.assetId).map(n => n.assetId)
    )];
    if (assetIds.length) {
      const boardAssets = [];
      for (const assetId of assetIds) {
        let assetRec = null;
        if (typeof DB !== "undefined" && DB.available) {
          try {
            assetRec = await DB.getBoardAsset(assetId);
          } catch (err) {
            console.warn("Aviso ao ler imagem da lousa para exportação:", err);
          }
        }
        const cachedUrl = this.assetCache.get(assetId);
        if (assetRec?.data_url) {
          boardAssets.push(assetRec);
        } else if (cachedUrl) {
          boardAssets.push({
            asset_id: assetId,
            data_url: cachedUrl,
            mime: "image/png",
            created_at: new Date().toISOString()
          });
        }
      }
      if (boardAssets.length) payload.board_assets = boardAssets;
    }

    const fileName = this.buildBoardJsonFilename();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    this.closeBoardJsonPopover();
    showToast(`JSON da lousa "${fileName}" salvo.`, "success");
  },

  triggerBoardJsonImport() {
    const input = document.getElementById("board-json-input");
    if (!input) return;
    input.value = "";
    input.click();
  },

  async handleBoardJsonInput(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await this.applyImportedBoardPayload(parsed);
    } catch (err) {
      console.error("Erro ao carregar JSON da lousa:", err);
      showToast("Arquivo JSON inválido ou corrompido.", "error");
    } finally {
      if (event?.target) event.target.value = "";
    }
  },

  async applyImportedBoardPayload(parsed) {
    if (!parsed || typeof parsed !== "object") {
      showToast("JSON inválido: estrutura não reconhecida.", "error");
      return;
    }

    let rawBoard = null;
    if (parsed.board && typeof parsed.board === "object") {
      rawBoard = parsed.board;
    } else if (Array.isArray(parsed.nodes) || Array.isArray(parsed.arrows) || Array.isArray(parsed.strokes) || Array.isArray(parsed.cadShapes)) {
      rawBoard = parsed;
    }

    if (!rawBoard || (!Array.isArray(rawBoard.nodes) && !Array.isArray(rawBoard.arrows) && !Array.isArray(rawBoard.strokes) && !Array.isArray(rawBoard.cadShapes))) {
      showToast("JSON inválido: nenhum conteúdo de lousa encontrado.", "error");
      return;
    }

    if (Array.isArray(parsed.board_assets) && parsed.board_assets.length) {
      for (const asset of parsed.board_assets) {
        if (!asset?.asset_id || !asset?.data_url) continue;
        this.assetCache.set(asset.asset_id, asset.data_url);
        if (typeof DB !== "undefined" && DB.available) {
          try {
            await DB.saveBoardAsset({
              asset_id: asset.asset_id,
              data_url: asset.data_url,
              mime: asset.mime || "image/png",
              created_at: asset.created_at || new Date().toISOString()
            });
          } catch (err) {
            console.warn("Aviso ao salvar imagem importada da lousa:", err);
          }
        }
      }
    }

    if (this.editingNodeId) {
      this.commitNodeEdit(this.editingNodeId);
    }
    this.pushHistory();

    const boardId = this.getBoardId();
    const nextBoard = {
      board_id: boardId,
      updated_at: new Date().toISOString(),
      viewport: {
        panX: 120,
        panY: 80,
        zoom: 1,
        ...(rawBoard.viewport && typeof rawBoard.viewport === "object" ? rawBoard.viewport : {})
      },
      nodes: Array.isArray(rawBoard.nodes) ? JSON.parse(JSON.stringify(rawBoard.nodes)) : [],
      arrows: Array.isArray(rawBoard.arrows) ? JSON.parse(JSON.stringify(rawBoard.arrows)) : [],
      strokes: Array.isArray(rawBoard.strokes) ? JSON.parse(JSON.stringify(rawBoard.strokes)) : [],
      cadShapes: Array.isArray(rawBoard.cadShapes) ? JSON.parse(JSON.stringify(rawBoard.cadShapes)) : []
    };

    this.board = nextBoard;
    APP.boardMemory[boardId] = nextBoard;
    this._groupStack = [];
    document.getElementById("board-cpp-group-breadcrumb")?.remove();
    this.clearSelection();
    this.editingNodeId = null;

    if (typeof DB !== "undefined" && DB.available) {
      try {
        await DB.saveBoard(nextBoard);
      } catch (err) {
        console.warn("Erro ao persistir lousa importada:", err);
        this.scheduleSave();
      }
    }

    this.renderNodesAndSvg();
    this.applyViewportTransform();
    this.updateToolbarUI();
    await this.hydrateBoardAssets();
    this.closeBoardJsonPopover();

    showToast(
      `Lousa carregada (${nextBoard.nodes.length} formas, ${nextBoard.arrows.length} setas, ${nextBoard.strokes.length} traços).`,
      "success"
    );
  },

  toggleZoomLock() {
    this.zoomLocked = !this.zoomLocked;
    this.savePrefs();
    this.updateToolbarUI();
    showToast(this.zoomLocked ? "Trava de zoom ativada." : "Trava de zoom desativada.", "info");
  },

  toggleSnapMode() {
    this.snapEnabled = !this.snapEnabled;
    this.savePrefs();
    this.updateToolbarUI();
    showToast(this.snapEnabled ? `Modo snap (${this.SNAP_STEP}px) ativado.` : "Modo snap desativado.", "info");
  },

  toggleAlignGuides() {
    this.alignGuidesEnabled = !this.alignGuidesEnabled;
    this.savePrefs();
    if (!this.alignGuidesEnabled) this.setAlignGuidesHtml("");
    this.updateToolbarUI();
    showToast(this.alignGuidesEnabled ? "Linhas de alinhamento ativadas." : "Linhas de alinhamento desativadas.", "info");
  },

  setAlignGuidesHtml(html) {
    this.alignGuidesHtml = html || "";
    const overlay = document.getElementById("board-guides-overlay");
    if (overlay) overlay.innerHTML = this.alignGuidesHtml;
  },

  computeMoveAlignment(it, rawDx, rawDy, zoom, shiftKey) {
    let sdx = this.snap(it.anchor.x + rawDx) - it.anchor.x;
    let sdy = this.snap(it.anchor.y + rawDy) - it.anchor.y;

    if (!this.alignGuidesEnabled || !it.origBox || !it.otherBoxes?.length) {
      if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
      return { sdx, sdy };
    }

    if (!shiftKey && !this.snapEnabled) {
      const tol = Math.max(3, Math.min(8, 6 / (zoom || 1)));
      const portTol = Math.max(5, Math.min(12, 9 / (zoom || 1)));
      let snappedPortY = false;
      let snappedPortX = false;

      // Prioridade 1: alinhamento reto entre portas conectadas por setas/linhas
      if (it.origNodes?.length && this.board?.arrows?.length) {
        const origNodeMap = new Map(it.origNodes.map(on => [on.id, on]));
        let bestPortDistY = portTol + 0.001;
        let bestPortDeltaY = 0;
        let bestPortDistX = portTol + 0.001;
        let bestPortDeltaX = 0;

        const getOrigBindPos = (bind) => {
          if (!bind?.nodeId) return null;
          const nd = this.board.nodes.find(n => n.id === bind.nodeId);
          if (!nd) return null;
          const on = origNodeMap.get(bind.nodeId);
          const nx = on ? on.x : nd.x;
          const ny = on ? on.y : nd.y;
          return {
            x: nx + (nd.w || 0) * (bind.rx ?? 0.5),
            y: ny + (nd.h || 0) * (bind.ry ?? 0.5),
            isMoving: !!on
          };
        };

        for (const arr of this.board.arrows) {
          const p1 = getOrigBindPos(arr.startBind);
          const p2 = getOrigBindPos(arr.endBind);
          if (!p1 || !p2 || p1.isMoving === p2.isMoving) continue;
          const mov = p1.isMoving ? p1 : p2;
          const fix = p1.isMoving ? p2 : p1;
          const dyPort = fix.y - (mov.y + sdy);
          if (Math.abs(dyPort) < bestPortDistY) {
            bestPortDistY = Math.abs(dyPort);
            bestPortDeltaY = dyPort;
          }
          const dxPort = fix.x - (mov.x + sdx);
          if (Math.abs(dxPort) < bestPortDistX) {
            bestPortDistX = Math.abs(dxPort);
            bestPortDeltaX = dxPort;
          }
        }

        if (bestPortDistY <= portTol) {
          sdy = Math.round(sdy + bestPortDeltaY);
          snappedPortY = true;
        }
        if (bestPortDistX <= portTol) {
          sdx = Math.round(sdx + bestPortDeltaX);
          snappedPortX = true;
        }
      }

      if (!snappedPortY) {
        const mMinY = it.origBox.minY + sdy;
        const mMaxY = it.origBox.maxY + sdy;
        const mMidY = (mMinY + mMaxY) / 2;
        const mYs = [mMinY, mMidY, mMaxY];

        let bestDistY = tol + 0.001;
        let bestDeltaY = 0;
        for (const ob of it.otherBoxes) {
          const oYs = [ob.minY, ob.midY, ob.maxY];
          for (const my of mYs) {
            for (const oy of oYs) {
              const d = Math.abs(oy - my);
              if (d < bestDistY) {
                bestDistY = d;
                bestDeltaY = oy - my;
              }
            }
          }
        }
        if (bestDistY <= tol) {
          sdy = Math.round(sdy + bestDeltaY);
        }
      }

      if (!snappedPortX) {
        const mMidX = (it.origBox.minX + it.origBox.maxX) / 2 + sdx;
        let bestDistX = tol + 0.001;
        let bestDeltaX = 0;
        for (const ob of it.otherBoxes) {
          const d = Math.abs(ob.midX - mMidX);
          if (d < bestDistX) {
            bestDistX = d;
            bestDeltaX = ob.midX - mMidX;
          }
        }
        if (bestDistX <= tol) {
          sdx = Math.round(sdx + bestDeltaX);
        }
      }

      // Snap de espaçamento igual entre 3+ blocos adjacentes (horizontal e vertical)
      const nodeBoxes = it.otherBoxes.filter(b => b.isNode);
      const findEqualSpacingDelta = (curMin, curMax, otherMin, otherMax, neighbors, isX) => {
        const curSize = curMax - curMin;
        const filt = neighbors
          .filter(b => isX ? !(b.maxY < otherMin || b.minY > otherMax) : !(b.maxX < otherMin || b.minX > otherMax))
          .map(b => ({ min: isX ? b.minX : b.minY, max: isX ? b.maxX : b.maxY }))
          .sort((a, b) => a.min - b.min);
        if (filt.length < 2) return null;
        let bestD = tol + 0.001;
        let bestDelta = null;
        const tryTarget = (tMin) => {
          const d = Math.abs(tMin - curMin);
          if (d < bestD) { bestD = d; bestDelta = tMin - curMin; }
        };
        for (let i = 0; i < filt.length; i++) {
          if (i + 1 < filt.length) {
            const a = filt[i], b = filt[i + 1];
            // fb entre a e b
            if (curMin > a.max - tol && curMax < b.min + tol) {
              const totalSpace = b.min - a.max - curSize;
              if (totalSpace > 4) tryTarget(a.max + totalSpace / 2);
            }
            // fb à direita/abaixo de b (a -> b -> fb)
            const gAB = b.min - a.max;
            if (gAB > 2 && curMin >= b.max - tol) tryTarget(b.max + gAB);
            // fb à esquerda/acima de a (fb -> a -> b)
            if (gAB > 2 && curMax <= a.min + tol) tryTarget(a.min - gAB - curSize);
          }
        }
        return bestD <= tol ? bestDelta : null;
      };

      if (!snappedPortX) {
        const curXMin = it.origBox.minX + sdx;
        const curXMax = it.origBox.maxX + sdx;
        const curYMin = it.origBox.minY + sdy;
        const curYMax = it.origBox.maxY + sdy;
        const dX = findEqualSpacingDelta(curXMin, curXMax, curYMin, curYMax, nodeBoxes, true);
        if (dX !== null) sdx = Math.round(sdx + dX);
      }
      if (!snappedPortY) {
        const curYMin = it.origBox.minY + sdy;
        const curYMax = it.origBox.maxY + sdy;
        const curXMin = it.origBox.minX + sdx;
        const curXMax = it.origBox.maxX + sdx;
        const dY = findEqualSpacingDelta(curYMin, curYMax, curXMin, curXMax, nodeBoxes, false);
        if (dY !== null) sdy = Math.round(sdy + dY);
      }
    }

    const rdx = Math.round(sdx);
    const rdy = Math.round(sdy);
    const fb = {
      minX: it.origBox.minX + rdx,
      minY: it.origBox.minY + rdy,
      maxX: it.origBox.maxX + rdx,
      maxY: it.origBox.maxY + rdy
    };
    const fMidY = (fb.minY + fb.maxY) / 2;
    const fMidX = (fb.minX + fb.maxX) / 2;
    const matchEps = 0.6;

    const hGuides = [];
    const addHGuide = (y, minX, maxX) => {
      const existing = hGuides.find(g => Math.abs(g.y - y) <= 0.6);
      if (existing) {
        existing.minX = Math.min(existing.minX, minX);
        existing.maxX = Math.max(existing.maxX, maxX);
      } else {
        hGuides.push({ y, minX, maxX });
      }
    };

    let vGuide = null;
    const fYs = [fb.minY, fMidY, fb.maxY];

    for (const ob of it.otherBoxes) {
      const oYs = [ob.minY, ob.midY, ob.maxY];
      for (const fy of fYs) {
        for (const oy of oYs) {
          if (Math.abs(fy - oy) <= matchEps) {
            addHGuide(oy, Math.min(fb.minX, ob.minX), Math.max(fb.maxX, ob.maxX));
          }
        }
      }
      if (Math.abs(fMidX - ob.midX) <= matchEps) {
        if (!vGuide) {
          vGuide = { x: ob.midX, minY: Math.min(fb.minY, ob.minY), maxY: Math.max(fb.maxY, ob.maxY) };
        } else if (Math.abs(vGuide.x - ob.midX) <= 0.6) {
          vGuide.minY = Math.min(vGuide.minY, ob.minY);
          vGuide.maxY = Math.max(vGuide.maxY, ob.maxY);
        }
      }
    }

    const sw = (1.3 / (zoom || 1)).toFixed(2);
    const dash = `${(4.5 / (zoom || 1)).toFixed(2)} ${(3 / (zoom || 1)).toFixed(2)}`;
    const pad = 14 / (zoom || 1);
    const tick = 3.5 / (zoom || 1);

    const guideColor = "#c084fc";
    let html = "";
    for (const g of hGuides) {
      const x1 = (g.minX - pad).toFixed(1);
      const x2 = (g.maxX + pad).toFixed(1);
      const y = g.y.toFixed(1);
      html += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${guideColor}" stroke-width="${sw}" stroke-dasharray="${dash}" />`;
      html += `<line x1="${x1}" y1="${(g.y - tick).toFixed(1)}" x2="${x1}" y2="${(g.y + tick).toFixed(1)}" stroke="${guideColor}" stroke-width="${sw}" />`;
      html += `<line x1="${x2}" y1="${(g.y - tick).toFixed(1)}" x2="${x2}" y2="${(g.y + tick).toFixed(1)}" stroke="${guideColor}" stroke-width="${sw}" />`;
    }
    if (vGuide) {
      const y1 = (vGuide.minY - pad).toFixed(1);
      const y2 = (vGuide.maxY + pad).toFixed(1);
      const x = vGuide.x.toFixed(1);
      html += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${guideColor}" stroke-width="${sw}" stroke-dasharray="${dash}" />`;
      html += `<line x1="${(vGuide.x - tick).toFixed(1)}" y1="${y1}" x2="${(vGuide.x + tick).toFixed(1)}" y2="${y1}" stroke="${guideColor}" stroke-width="${sw}" />`;
      html += `<line x1="${(vGuide.x - tick).toFixed(1)}" y1="${y2}" x2="${(vGuide.x + tick).toFixed(1)}" y2="${y2}" stroke="${guideColor}" stroke-width="${sw}" />`;
    }

    // Indicadores visuais de espaçamento igual (3+ blocos adjacentes na horizontal ou vertical)
    const eqNodeBoxes = it.otherBoxes.filter(b => b.isNode);
    const buildEqualSpacingHtml = (isX) => {
      const items = [
        { min: isX ? fb.minX : fb.minY, max: isX ? fb.maxX : fb.maxY, oMin: isX ? fb.minY : fb.minX, oMax: isX ? fb.maxY : fb.maxX, isMoving: true },
        ...eqNodeBoxes
          .filter(b => isX ? !(b.maxY < fb.minY || b.minY > fb.maxY) : !(b.maxX < fb.minX || b.minX > fb.maxX))
          .map(b => ({ min: isX ? b.minX : b.minY, max: isX ? b.maxX : b.maxY, oMin: isX ? b.minY : b.minX, oMax: isX ? b.maxY : b.maxX, isMoving: false }))
      ].sort((a, b) => a.min - b.min);
      if (items.length < 3) return "";

      const gaps = [];
      for (let i = 0; i < items.length - 1; i++) {
        const g = items[i + 1].min - items[i].max;
        gaps.push({ a: items[i], b: items[i + 1], gap: g });
      }
      const eqColor = "#10b981";
      const eqSw = (1.6 / (zoom || 1)).toFixed(2);
      const eqTick = (5 / (zoom || 1)).toFixed(1);
      const fs = (10 / (zoom || 1)).toFixed(1);
      const rw = 36 / (zoom || 1);
      const rh = 16 / (zoom || 1);
      let outHtml = "";
      const drawn = new Set();
      for (let i = 0; i < gaps.length - 1; i++) {
        if (gaps[i].gap <= 2 || Math.abs(gaps[i].gap - gaps[i + 1].gap) > 1.5) continue;
        // Apenas mostra se o bloco em movimento participa da sequência
        let runEnd = i + 1;
        while (runEnd + 1 < gaps.length && gaps[runEnd + 1].gap > 2 && Math.abs(gaps[runEnd + 1].gap - gaps[i].gap) <= 1.5) {
          runEnd++;
        }
        const touchesMoving = items.slice(i, runEnd + 2).some(itBox => itBox.isMoving);
        if (!touchesMoving) { i = runEnd; continue; }

        for (let k = i; k <= runEnd; k++) {
          if (drawn.has(k)) continue;
          drawn.add(k);
          const { a, b, gap } = gaps[k];
          const midOther = (Math.max(a.oMin, b.oMin) + Math.min(a.oMax, b.oMax)) / 2;
          const p1 = a.max, p2 = b.min, midP = (p1 + p2) / 2;
          const lbl = `${Math.round(gap)}px`;
          if (isX) {
            outHtml += `<line x1="${p1.toFixed(1)}" y1="${midOther.toFixed(1)}" x2="${p2.toFixed(1)}" y2="${midOther.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${p1.toFixed(1)}" y1="${(midOther - Number(eqTick)).toFixed(1)}" x2="${p1.toFixed(1)}" y2="${(midOther + Number(eqTick)).toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${p2.toFixed(1)}" y1="${(midOther - Number(eqTick)).toFixed(1)}" x2="${p2.toFixed(1)}" y2="${(midOther + Number(eqTick)).toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<rect x="${(midP - rw / 2).toFixed(1)}" y="${(midOther - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="${(4 / (zoom || 1)).toFixed(1)}" fill="#064e3b" stroke="${eqColor}" stroke-width="${(1 / (zoom || 1)).toFixed(2)}" />`;
            outHtml += `<text x="${midP.toFixed(1)}" y="${midOther.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ecfdf5" font-size="${fs}" font-weight="700" font-family="ui-monospace,monospace">${lbl}</text>`;
          } else {
            outHtml += `<line x1="${midOther.toFixed(1)}" y1="${p1.toFixed(1)}" x2="${midOther.toFixed(1)}" y2="${p2.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${(midOther - Number(eqTick)).toFixed(1)}" y1="${p1.toFixed(1)}" x2="${(midOther + Number(eqTick)).toFixed(1)}" y2="${p1.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<line x1="${(midOther - Number(eqTick)).toFixed(1)}" y1="${p2.toFixed(1)}" x2="${(midOther + Number(eqTick)).toFixed(1)}" y2="${p2.toFixed(1)}" stroke="${eqColor}" stroke-width="${eqSw}" />`;
            outHtml += `<rect x="${(midOther - rw / 2).toFixed(1)}" y="${(midP - rh / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="${(4 / (zoom || 1)).toFixed(1)}" fill="#064e3b" stroke="${eqColor}" stroke-width="${(1 / (zoom || 1)).toFixed(2)}" />`;
            outHtml += `<text x="${midOther.toFixed(1)}" y="${midP.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ecfdf5" font-size="${fs}" font-weight="700" font-family="ui-monospace,monospace">${lbl}</text>`;
          }
        }
        i = runEnd;
      }
      return outHtml;
    };
    html += buildEqualSpacingHtml(true) + buildEqualSpacingHtml(false);

    this.setAlignGuidesHtml(html);
    return { sdx, sdy };
  },

  renderSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return;
    const scrolled = pop.querySelector(".board-settings-list")?.scrollTop || 0;
    // O menu é refeito a cada mudança: guarda o estado anterior para o botão animar
    const before = new Map([...pop.querySelectorAll(".opt-toggle")].map((b) => [b.getAttribute("onclick"), b.getAttribute("aria-checked")]));

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações da Lousa</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Alinhamento e controle de visualização</div>
        </div>
        <button type="button" onclick="BoardEditor.closeSettingsPopover()" class="files-win-close" title="Fechar" aria-label="Fechar"></button>
      </div>

      <div class="board-settings-list p-3.5 space-y-3">
        <button type="button" onclick="BoardEditor.openRadialEditorFromSettings(this)" class="opt-action">
          <b>Editar o menu circular</b>
          <span>Escolher e ordenar os ícones</span>
        </button>

        <button type="button" onclick="BoardEditor.openFromSettings(this, (from) => BoardEditor.openBackgroundRing(from))" class="opt-action">
          <b>Fundo da lousa</b>
          <span>Agora: ${this.backgroundType().label} · ${this.backgroundOption().label}</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.zoomLocked}" onclick="BoardEditor.toggleZoomLock()" class="opt-toggle">
          <b>Trava de zoom</b>
          <span>Impede alterar o zoom da lousa (roda, pinça e botões).</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.snapEnabled}" onclick="BoardEditor.toggleSnapMode()" class="opt-toggle">
          <b>Modo snap na lousa</b>
          <span>Move e redimensiona formas e setas em passos de ${this.SNAP_STEP}px.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.alignGuidesEnabled}" onclick="BoardEditor.toggleAlignGuides()" class="opt-toggle">
          <b>Linhas de alinhamento</b>
          <span>Exibe guias de topo, meio e base ao mover elementos.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.writingSounds}" onclick="BoardEditor.toggleWritingSounds()" class="opt-toggle">
          <b>Sons de escrita</b>
          <span>Liga ou desliga os sons da Lousa. Por enquanto, nenhum som está disponível.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.helpButtonEnabled}" onclick="BoardEditor.toggleHelpButton()" class="opt-toggle">
          <b>Botão de dúvida</b>
          <span>Mostra o “?” com os atalhos da Lousa.</span>
        </button>

        <button type="button" onclick="BoardEditor.exportAsPng()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Exportar lousa como PNG</span>
        </button>
      </div>
    `;

    pop.querySelector(".board-settings-list").scrollTop = scrolled;
    for (const b of pop.querySelectorAll(".opt-toggle")) {
      const now = b.getAttribute("aria-checked"), old = before.get(b.getAttribute("onclick"));
      if (!old || old === now) continue;
      b.setAttribute("aria-checked", old);
      void b.offsetWidth;
      b.setAttribute("aria-checked", now);
    }
  },

  exportSelectionAsPng() {
    if (!this.board || !this.selectedItems.length) return;
    const nodes = [];
    const arrows = [];
    const strokes = [];
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item) continue;
      if (sel.kind === "node") nodes.push(item);
      else if (sel.kind === "arrow") arrows.push(item);
      else if (sel.kind === "stroke") strokes.push(item);
    }
    if (!nodes.length && !arrows.length && !strokes.length) return;
    return this.exportAsPng({ nodes, arrows, strokes, suffix: "grupo" });
  },

  // Pinta o fundo da Lousa por baixo do que já está no canvas; se o desenho falhar, fica só a cor
  async paintBackdrop(canvas, w, h, { color, css }) {
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "destination-over";
    try {
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;${escapeHtml(css)}"></div></foreignObject></svg>`);
      await image.decode();
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    } catch (err) {
      console.warn("Aviso ao desenhar o fundo no PNG:", err);
    }
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  },

  async exportAsPng(scope = null) {
    if (!this.board) return;
    const nodes = scope?.nodes || this.board.nodes;
    const arrows = scope?.arrows || this.board.arrows;
    const strokes = scope?.strokes || this.board.strokes;
    const hasContent = nodes.length || arrows.length || strokes.length;
    if (!hasContent) {
      showToast("A lousa está vazia. Adicione elementos antes de exportar.", "info");
      return;
    }
    await window.ensureVendor?.("html2canvas");
    if (typeof window.html2canvas !== "function") {
      showToast("Biblioteca de exportação PNG indisponível (verifique a conexão).", "error");
      return;
    }

    if (this.editingNodeId) {
      this.commitNodeEdit(this.editingNodeId);
    }
    const prevSelected = [...this.selectedItems];
    if (prevSelected.length) {
      this.clearSelection();
      this.syncSelectionDOMClasses();
    }

    let stage = null;
    try {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const expand = (b, extra = 0) => {
        if (!b) return;
        minX = Math.min(minX, b.minX - extra);
        minY = Math.min(minY, b.minY - extra);
        maxX = Math.max(maxX, b.maxX + extra);
        maxY = Math.max(maxY, b.maxY + extra);
      };

      nodes.forEach(n => expand(this.getElementBox("node", n), 8));
      arrows.forEach(a => expand(this.getElementBox("arrow", a), 16));
      strokes.forEach(s => expand(this.getElementBox("stroke", s), Math.max(8, this.strokeReach(s) + 6)));

      if (!Number.isFinite(minX)) return;

      const pad = scope ? 36 : 48;
      const originX = Math.floor(minX - pad);
      const originY = Math.floor(minY - pad);
      const exportW = Math.max(scope ? 120 : 320, Math.ceil(maxX - minX + pad * 2));
      const exportH = Math.max(scope ? 120 : 240, Math.ceil(maxY - minY + pad * 2));

      stage = document.createElement("div");
      stage.className = "board-viewport board-export-stage";
      stage.setAttribute("data-board-bg", this.bgStyle || "dots");
      stage.style.cssText = `position:fixed; left:-99999px; top:0; width:${exportW}px; height:${exportH}px; overflow:hidden; pointer-events:none; background-size:${this.backgroundSizeCss()}; background-position:${-originX}px ${-originY}px;`;

      const nodesHost = document.getElementById("board-nodes");
      const svgHost = document.getElementById("board-svg");

      if (nodesHost) {
        const nodesClone = nodesHost.cloneNode(true);
        nodesClone.removeAttribute("id");
        nodesClone.style.cssText = "position:absolute; left:0; top:0; width:0; height:0;";
        nodesClone.querySelectorAll("[data-node-id]").forEach(el => {
          const id = el.getAttribute("data-node-id");
          const n = this.board.nodes.find(item => item.id === id);
          if (n) {
            el.style.left = `${n.x - originX}px`;
            el.style.top = `${n.y - originY}px`;
          }
          el.classList.remove("is-selected");
          el.querySelectorAll(".board-resize-handle").forEach(h => h.remove());
        });
        // Um canvas clonado vem vazio: troca por uma imagem do que está na tela
        const canvases = nodesHost.querySelectorAll("canvas.board-m3d-canvas");
        nodesClone.querySelectorAll("canvas.board-m3d-canvas").forEach((copy, i) => {
          const image = new Image();
          image.src = canvases[i].toDataURL();
          image.className = copy.className;
          copy.replaceWith(image);
        });
        stage.appendChild(nodesClone);
      }

      if (svgHost) {
        const svgClone = svgHost.cloneNode(true);
        svgClone.removeAttribute("id");
        svgClone.setAttribute("width", String(exportW));
        svgClone.setAttribute("height", String(exportH));
        svgClone.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
        svgClone.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px; overflow:visible; pointer-events:none;`;
        svgClone.querySelectorAll("#board-anchor-overlay, #board-guides-overlay, [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]").forEach(el => el.remove());
        this.embedChalkPaints(svgClone);
        stage.appendChild(svgClone);
        const smudges = svgHost.parentElement.querySelector(".board-smudges")?.cloneNode(true);
        if (smudges) {
          smudges.setAttribute("width", String(exportW));
          smudges.setAttribute("height", String(exportH));
          smudges.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
          smudges.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px;`;
          this.embedChalkPaints(smudges);
          stage.prepend(smudges);
        }
      }

      document.body.appendChild(stage);

      const maxDim = 4096;
      const scale = Math.max(0.5, Math.min(2, maxDim / exportW, maxDim / exportH));
      // O fundo é desenhado à parte: o html2canvas não entende todos os desenhos
      const look = getComputedStyle(stage);
      const backdrop = { color: look.backgroundColor, css: `background-color:${look.backgroundColor};background-image:${look.backgroundImage};background-size:${look.backgroundSize};background-position:${look.backgroundPosition}` };
      stage.style.background = "none";
      const canvas = await window.html2canvas(stage, {
        backgroundColor: null,
        scale,
        useCORS: true,
        logging: false
      });
      await this.paintBackdrop(canvas, exportW, exportH, backdrop);

      const fileId = APP.currentPaper?.paper_id || "geral";
      const suffix = scope?.suffix ? `-${scope.suffix}` : "";
      const downloadBlob = (blobUrl, revoke = false) => {
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `paperdash-lousa-${fileId}${suffix}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (revoke) URL.revokeObjectURL(blobUrl);
      };

      if (canvas.toBlob) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (blob) {
          downloadBlob(URL.createObjectURL(blob), true);
        } else {
          downloadBlob(canvas.toDataURL("image/png"), false);
        }
      } else {
        downloadBlob(canvas.toDataURL("image/png"), false);
      }

      this.closeSettingsPopover();
      showToast(scope ? "Região do grupo exportada como PNG." : "Imagem PNG da lousa exportada.", "success");
    } catch (err) {
      console.error("Erro ao exportar PNG da lousa:", err);
      showToast("Não foi possível exportar a imagem da lousa.", "error");
    } finally {
      if (stage) stage.remove();
      if (prevSelected.length) {
        this.selectedItems = prevSelected;
        this.syncSelectionDOMClasses();
      }
    }
  },

  isGeometricShapeNode(node) {
    return !!(node && ["rect", "ellipse", "diamond", "pill", "parallelogram", "document", "database", "hexagon"].includes(node.type));
  },

  applyAlphaToCssColor(colorStr, alpha = 1) {
    const a = Math.max(0, Math.min(1, Number(alpha)));
    if (!colorStr || a >= 0.999) return colorStr;
    const trimmed = String(colorStr).trim();
    const hexMatch = trimmed.match(/^#([0-9a-f]{6})$/i);
    if (hexMatch) {
      const int = parseInt(hexMatch[1], 16);
      const r = (int >> 16) & 255;
      const g = (int >> 8) & 255;
      const b = int & 255;
      return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    }
    const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (rgbMatch) {
      const baseA = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1;
      return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${Number((baseA * a).toFixed(3))})`;
    }
    return colorStr;
  },

  getNodeShapeStyleProps(node) {
    const fillOpacity = typeof node?.fillOpacity === "number"
      ? Math.max(0, Math.min(1, node.fillOpacity))
      : 1;
    return {
      noFill: !!node?.noFill,
      noBorder: !!node?.noBorder,
      dashedBorder: !!node?.dashedBorder,
      fillOpacity
    };
  },

  getNodeTextProps(node) {
    const centeredTypes = ["ellipse", "pill", "diamond", "parallelogram", "document", "database", "hexagon"];
    const isCentered = node && centeredTypes.includes(node.type);
    return {
      align: node?.textAlign || (isCentered ? "center" : "left"),
      valign: node?.textValign || (isCentered ? "middle" : "top"),
      fontSize: typeof node?.fontSize === "number" ? node.fontSize : 13
    };
  },

  isPointInNodeBox(wp, node) {
    if (!wp || !node) return false;
    return wp.x >= node.x && wp.x <= node.x + node.w && wp.y >= node.y && wp.y <= node.y + node.h;
  },

  findTopNodeAt(wp) {
    if (!this.board?.nodes?.length || !wp) return null;
    for (let i = this.board.nodes.length - 1; i >= 0; i--) {
      const n = this.board.nodes[i];
      if (this.isPointInNodeBox(wp, n)) return n;
    }
    return null;
  },

  updateViewportCursor() {
    const vp = document.getElementById("board-viewport");
    if (!vp) return;
    if (this.interaction?.mode === "pan") vp.style.cursor = "grabbing";
    else if (this.activeTool === "pan" || this.spaceHeld || this.tempPanFromDoubleClick) vp.style.cursor = "grab";
    else if (this.activeTool === "erase") vp.style.cursor = "cell";
    else if (this.activeTool === "draw" || this.activeTool === "arrow" || this.isCadTool?.(this.activeTool)) vp.style.cursor = "crosshair";
    else vp.style.cursor = "default";
  },

  renderZoomLabel() {
    const zoomLbl = document.getElementById("board-zoom-label");
    if (!zoomLbl || !this.board) return;
    const pct = `${Math.round(this.board.viewport.zoom * 100)}%`;
    zoomLbl.innerHTML = this.zoomLocked
      ? `<svg class="w-3 h-3 text-amber-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg><span>${pct}</span>`
      : pct;
    zoomLbl.title = this.zoomLocked ? "Zoom travado (clique para centralizar posição)" : "Resetar zoom e centralizar";
  },

  applyViewportTransform() {
    const vp = document.getElementById("board-viewport");
    const world = document.getElementById("board-world");
    if (!vp || !world || !this.board) return;
    const { panX, panY, zoom } = this.board.viewport;
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    world.style.setProperty("--board-zoom", zoom);
    vp.style.backgroundSize = this.backgroundSizeCss(this.bgStyle, zoom);
    vp.style.backgroundPosition = `${panX}px ${panY}px`;
    this.renderZoomLabel();
    this.positionContextBar();
  },

  zoomAtPoint(newZoom, clientX, clientY) {
    if (this.zoomLocked) return;
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const clamped = Math.min(10, Math.max(0.2, newZoom));
    const rect = vp.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const old = this.board.viewport;
    const wx = (cx - old.panX) / old.zoom;
    const wy = (cy - old.panY) / old.zoom;
    old.zoom = clamped;
    old.panX = cx - wx * clamped;
    old.panY = cy - wy * clamped;
    this.applyViewportTransform();
    this.scheduleSave();
  },

  zoomStep(delta) {
    if (this.zoomLocked) {
      showToast("Trava de zoom ativada.", "info");
      return;
    }
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const rect = vp.getBoundingClientRect();
    this.zoomAtPoint(this.board.viewport.zoom + delta, rect.left + rect.width / 2, rect.top + rect.height / 2);
  },

  resetView() {
    if (!this.board) return;
    const currentZoom = this.board.viewport?.zoom || 1;
    this.board.viewport = { panX: 120, panY: 80, zoom: this.zoomLocked ? currentZoom : 1 };
    this.applyViewportTransform();
    this.scheduleSave();
    if (this.zoomLocked) {
      showToast(`Posição centralizada (zoom travado em ${Math.round(currentZoom * 100)}%).`, "info");
    }
  },

  getScrollableSelectedNodeContent(target) {
    const contentEl = target?.closest?.(".board-node-content");
    if (!contentEl) return null;
    const nodeEl = contentEl.closest("[data-node-id]");
    const nodeId = nodeEl?.dataset?.nodeId;
    if (!nodeId || !this.isItemSelected("node", nodeId)) return null;
    const canScrollY = contentEl.scrollHeight > contentEl.clientHeight + 2;
    const canScrollX = contentEl.scrollWidth > contentEl.clientWidth + 2;
    if (!canScrollY && !canScrollX) return null;
    return { contentEl, nodeId, canScrollY, canScrollX };
  },

  isPointOnContentScrollbar(e, contentEl) {
    if (!contentEl) return false;
    const zoom = this.board?.viewport?.zoom || 1;
    const rect = contentEl.getBoundingClientRect();
    const localX = (e.clientX - rect.left) / zoom;
    const localY = (e.clientY - rect.top) / zoom;
    const hasVScroll = contentEl.scrollHeight > contentEl.clientHeight + 2;
    const hasHScroll = contentEl.scrollWidth > contentEl.clientWidth + 2;
    if (hasVScroll && (localX >= contentEl.clientWidth || localX < 0)) return true;
    if (hasHScroll && (localY >= contentEl.clientHeight || localY < 0)) return true;
    return false;
  },

  scrollMdPreviewToHash(anchor) {
    if (!anchor) return false;
    const rawHash = anchor.getAttribute("href") || "";
    let targetSlug = rawHash.slice(1);
    try { targetSlug = decodeURIComponent(targetSlug); } catch (_) { }
    targetSlug = targetSlug.trim().toLowerCase();
    if (!targetSlug) return false;

    const contentEl = anchor.closest(".board-node-content");
    if (!contentEl) return false;

    const headings = Array.from(contentEl.querySelectorAll("h1, h2, h3, h4, h5, h6, [data-md-slug]"));
    const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const targetNorm = norm(targetSlug);
    const targetNoNum = targetNorm.replace(/^\d+-/, "");
    const getSlug = (h) => (h.dataset.mdSlug || (typeof slugifyMarkdownHeading === "function" ? slugifyMarkdownHeading(h.textContent) : "")).toLowerCase();

    const targetHeading =
      headings.find(h => getSlug(h) === targetSlug) ||
      headings.find(h => norm(getSlug(h)) === targetNorm) ||
      (targetNoNum ? headings.find(h => norm(getSlug(h)).replace(/^\d+-/, "") === targetNoNum) : null);
    if (!targetHeading) return false;

    const fsWrap = contentEl.closest("#board-md-fs-preview-wrap");
    const inlinePreviewWrap = contentEl.closest("[data-md-preview-scroll]");
    if (fsWrap || inlinePreviewWrap) {
      targetHeading.scrollIntoView({ behavior: "smooth", block: "start" });
      return true;
    }

    const scrollEl = contentEl;
    const zoom = this.board?.viewport?.zoom || 1;
    const sRect = scrollEl.getBoundingClientRect();
    const hRect = targetHeading.getBoundingClientRect();
    const nextTop = Math.max(0, scrollEl.scrollTop + (hRect.top - sRect.top) / zoom - 8);
    scrollEl.scrollTo({ top: nextTop, behavior: "smooth" });

    const nodeEl = anchor.closest("[data-node-id]");
    if (nodeEl?.dataset?.nodeId) {
      this._nodeScrollMap.set(nodeEl.dataset.nodeId, {
        top: nextTop,
        left: scrollEl.scrollLeft
      });
    }
    return true;
  },

  onViewportClick(e) {
    const anchor = e.target.closest('.board-md a[href^="#"]');
    if (!anchor) return;
    e.preventDefault();
    e.stopPropagation();
    this.scrollMdPreviewToHash(anchor);
  },

  onViewportDoubleClick(e) {
    if (this.isCadTool?.(this.activeTool) && this.cadDraft) {
      this.onCadDoubleClick?.(e);
    }
  },

  onViewportWheel(e) {
    if (e.target.closest?.("textarea") || e.target.closest?.("[data-md-preview-scroll]")) {
      return;
    }
    const scrollable = this.getScrollableSelectedNodeContent(e.target);
    if (scrollable) {
      e.preventDefault();
      const zoom = this.board?.viewport?.zoom || 1;
      const stepY = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaMode === 2 ? e.deltaY * scrollable.contentEl.clientHeight : e.deltaY;
      const stepX = e.deltaMode === 1 ? e.deltaX * 24 : e.deltaMode === 2 ? e.deltaX * scrollable.contentEl.clientWidth : e.deltaX;
      const scale = Math.max(0.4, Math.min(2, zoom));
      if (scrollable.canScrollY && stepY) {
        scrollable.contentEl.scrollTop += stepY / scale;
      }
      if (scrollable.canScrollX && stepX) {
        scrollable.contentEl.scrollLeft += stepX / scale;
      }
      this._nodeScrollMap.set(scrollable.nodeId, {
        top: scrollable.contentEl.scrollTop,
        left: scrollable.contentEl.scrollLeft
      });
      return;
    }
    e.preventDefault();
    if (!this.board || this.zoomLocked) return;
    // Proporcional ao gesto: a pinça do notebook (que chega com ctrlKey) manda dezenas de passos pequenos por segundo,
    // e a roda do mouse, um grande por clique. Cada passo muda no máximo 10%, o mesmo que um clique da roda
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
    const factor = Math.exp(Math.max(-0.095, Math.min(0.095, -delta * (e.ctrlKey ? 0.006 : 0.001))));
    this.zoomAtPoint(this.board.viewport.zoom * factor, e.clientX, e.clientY);
  },

  getPaletteShapeDef(shapeType) {
    if (typeof shapeType === "string" && shapeType.startsWith("custom-shape:")) {
      const csId = shapeType.slice("custom-shape:".length);
      const cs = this.getCustomShapes?.().find(s => s.id === csId);
      if (!cs) return null;
      return {
        label: cs.name || "Forma",
        defaultW: Math.round(Number(cs.defaultW) || 180),
        defaultH: Math.round(Number(cs.defaultH) || 120),
        defaultColor: cs.defaultColor || "neutral",
        customShape: cs
      };
    }
    if (typeof shapeType === "string" && shapeType.startsWith("cpp-saved-subflow:")) {
      const sfId = shapeType.slice("cpp-saved-subflow:".length);
      const sf = this.getSavedSubflows?.().find(s => s.id === sfId);
      if (!sf) return null;
      return {
        label: sf.name || "Subfluxo",
        defaultW: Math.round(Number(sf.w) || 340),
        defaultH: Math.round(Number(sf.h) || 220),
        defaultColor: "slate",
        savedSubflow: sf
      };
    }
    return this.SHAPE_DEFS[shapeType] || null;
  },

  startPaletteDrag(e, shapeType) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const def = this.getPaletteShapeDef(shapeType);
    if (!def) return;
    this.paletteDrag = {
      pointerId: e.pointerId,
      shapeType,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      ghostEl: null
    };
  },

  onPaletteDragMove(e) {
    const d = this.paletteDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (!d.moved && dist >= 6) {
      d.moved = true;
      this.closeRadialMenu();
      const def = this.getPaletteShapeDef(d.shapeType);
      if (!def) return;
      const ghost = this.buildPaletteGhost(d.shapeType, def);
      if (!ghost) return;
      document.body.appendChild(ghost);
      d.ghostEl = ghost;
    }
    if (d.ghostEl) {
      d.ghostEl.style.left = `${e.clientX}px`;
      d.ghostEl.style.top = `${e.clientY}px`;
    }
  },

  onPaletteDragEnd(e) {
    const d = this.paletteDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    const moved = d.moved;
    const shapeType = d.shapeType;
    this.clearPaletteGhost();

    const vp = document.getElementById("board-viewport");
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;

    if (!moved || !inside) {
      if (!moved) showToast("Clique e arraste a forma até a lousa para adicioná-la.", "info");
      return;
    }

    const worldPos = this.screenToWorld(e.clientX, e.clientY);
    const def = this.getPaletteShapeDef(shapeType);
    if (!def) return;
    this.pushHistory();
    const idsBefore = new Set([...this.board.nodes, ...this.board.arrows].map(item => item.id));

    this.addPaletteElement(shapeType, def, worldPos);

    this.activeTool = "select";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    this.popInNewElements(idsBefore);
  },

  // Coloca na Lousa o item escolhido no menu circular (sem salvar nem redesenhar)
  addPaletteElement(shapeType, def, worldPos) {
    if (def.customShape) {
      this.instantiateCustomShape(def.customShape, worldPos);
    } else if (def.savedSubflow) {
      this.instantiateSavedSubflow(def.savedSubflow, worldPos);
    } else if (shapeType === "arrow") {
      const half = def.defaultW / 2;
      const baseY = this.snap(worldPos.y);
      const arrow = {
        id: this.genId("arr"),
        x1: this.snap(worldPos.x - half),
        y1: baseY,
        x2: this.snap(worldPos.x + half),
        y2: baseY,
        colorId: "ink",
        width: 2.5
      };
      this.board.arrows.push(arrow);
      this.setSingleSelected("arrow", arrow.id);
    } else {
      const node = {
        id: this.genId("node"),
        type: shapeType,
        x: this.snap(worldPos.x - def.defaultW / 2),
        y: this.snap(worldPos.y - def.defaultH / 2),
        w: def.defaultW,
        h: def.defaultH,
        color: def.defaultColor,
        text: def.defaultText || ""
      };
      this.board.nodes.push(node);
      this.setSingleSelected("node", node.id);
      this.editingNodeId = null;
    }
  },

  // Prévia do próprio elemento, desenhado como ficará na Lousa. Ele entra na Lousa só o tempo de ser copiado.
  buildPaletteGhost(shapeType, def) {
    const board = this.board;
    const { nodes, arrows } = board;
    const selected = this.selectedItems, editing = this.editingNodeId;
    const zoom = board.viewport?.zoom || 1;
    const ghost = document.createElement("div");
    ghost.className = "board-drag-preview";
    board.nodes = nodes.slice();
    board.arrows = arrows.slice();
    try {
      this.addPaletteElement(shapeType, def, { x: 0, y: 0 });
      const node = board.nodes[nodes.length];
      const arrow = board.arrows[arrows.length];
      this.selectedItems = [];
      this.renderNodesAndSvg();
      const inner = document.createElement("div");
      inner.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;transform:scale(${zoom})`;
      let w = 0, h = 0;
      if (node) {
        const el = document.querySelector(`#board-nodes .board-node[data-node-id="${node.id}"]`);
        if (!el) return null;
        const copy = el.cloneNode(true);
        copy.style.left = "0px";
        copy.style.top = "0px";
        inner.appendChild(copy);
        w = node.w;
        h = node.h;
      } else if (arrow) {
        w = Math.abs(arrow.x2 - arrow.x1) || def.defaultW;
        h = 24;
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("width", w);
        svg.setAttribute("height", h);
        svg.setAttribute("overflow", "visible");
        svg.setAttribute("viewBox", `${Math.min(arrow.x1, arrow.x2)} ${arrow.y1 - h / 2} ${w} ${h}`);
        document.querySelectorAll(`#board-svg [data-arrow-id="${arrow.id}"]`).forEach(el => {
          if (el.tagName !== "circle" && el.getAttribute("stroke") !== "transparent") svg.appendChild(el.cloneNode(true));
        });
        inner.appendChild(svg);
      } else {
        return null;
      }
      inner.querySelectorAll("*").forEach(n => ["id", "data-node-id", "data-arrow-id"].forEach(attr => n.removeAttribute(attr)));
      ghost.style.width = `${w * zoom}px`;
      ghost.style.height = `${h * zoom}px`;
      ghost.appendChild(inner);
      return ghost;
    } finally {
      board.nodes = nodes;
      board.arrows = arrows;
      this.selectedItems = selected;
      this.editingNodeId = editing;
      this.renderNodesAndSvg();
    }
  },

  clearPaletteGhost() {
    if (this.paletteDrag?.ghostEl) {
      this.paletteDrag.ghostEl.remove();
    }
    this.paletteDrag = null;
  },

  onViewportPointerDown(e) {
    if (!this.board) return;
    if (this.canRadialPinch() && e.pointerType !== "mouse") return;
    if (e.target.closest("#board-context-bar")) return;
    if (e.target.closest("textarea") || e.target.closest("[data-node-editor-controls]")) return;
    if (e.target.closest(".board-md a[href]")) return;

    const scrollableHit = this.getScrollableSelectedNodeContent(e.target);
    if (e.pointerType === "mouse" && e.button === 0 && scrollableHit && this.isPointOnContentScrollbar(e, scrollableHit.contentEl)) {
      return;
    }

    // Rejeição de palma: se a caneta está desenhando/apagando, ignora toque acidental na tela
    if ((this.interaction?.mode === "draw" || this.interaction?.mode === "erase") &&
      this.interaction.pointerType === "pen" && e.pointerType === "touch") {
      return;
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      if (e.pointerType !== "mouse") {
        this._finger1Anchor = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        this._secondFingerTap = null;
      }
      try { document.getElementById("board-viewport")?.setPointerCapture(e.pointerId); } catch (_) { }
    }

    // Multi-toque (2 dedos): pan + pinch zoom OU 1 dedo parado + 2 cliques com o outro dedo para abrir o menu circular
    if (e.pointerType === "touch" && this.activePointers.size === 2) {
      this._pendingTapCandidate = null;
      this.lastTouchTap = null;
      if (this.interaction?.mode === "draw") {
        this.cleanupLiveDraw(this.interaction);
        if (this.interaction.points?.length > 6) {
          this.pushHistory();
          const zoom = this.board.viewport?.zoom || 1;
          const simplified = this.simplifyStrokePoints(this.interaction.points, 0.8 / zoom);
          this.board.strokes.push({
            id: this.genId("stk"),
            colorId: this.interaction.colorId,
            width: this.interaction.width,
            ...(this.interaction.pen && { pen: this.interaction.pen }),
            ...(this.interaction.seed && { seed: this.interaction.seed }),
            points: simplified.map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])
          });
          this.scheduleSave();
          this.renderSvgLayer();
        }
      }
      this.interaction = null;
      this._secondFingerTap = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        moved: false
      };
      const pts = Array.from(this.activePointers.values());
      this.pinchState = {
        dist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2
      };
      return;
    }
    if (e.pointerType === "touch" && this.activePointers.size > 2) {
      this._secondFingerTap = null;
      this._lastSecondFingerTap = null;
    }

    // No tablet/toque, dois cliques rápidos abrem o menu circular (ou edição de texto em blocos)
    if (e.pointerType !== "mouse" && this.activePointers.size === 1 && !e.target.closest("[data-resize-handle], [data-arrow-endpoint]")) {
      this._pendingTapCandidate = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now()
      };
    } else {
      this._pendingTapCandidate = null;
    }

    if (e.pointerType === "mouse" && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.target.closest("[data-resize-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]")) {
      this._pendingMouseClick = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now()
      };
    } else {
      this._pendingMouseClick = null;
    }

    if (this.editingNodeId && !e.target.closest(`[data-node-id="${this.editingNodeId}"]`)) {
      this.commitNodeEdit(this.editingNodeId);
    }

    if (e.pointerType !== "mouse" && scrollableHit && this.activePointers.size === 1 &&
      !this.spaceHeld && this.activeTool !== "draw" && this.activeTool !== "arrow" &&
      !e.target.closest("[data-resize-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]")) {
      this.interaction = {
        mode: "scroll-node",
        pointerId: e.pointerId,
        nodeId: scrollableHit.nodeId,
        contentEl: scrollableHit.contentEl,
        startX: e.clientX,
        startY: e.clientY,
        origScrollTop: scrollableHit.contentEl.scrollTop,
        origScrollLeft: scrollableHit.contentEl.scrollLeft,
        canScrollY: scrollableHit.canScrollY,
        canScrollX: scrollableHit.canScrollX,
        moved: false
      };
      return;
    }

    const hasSelection = this.selectedItems.length > 0;
    const hitSelectedHandle = hasSelection && !!e.target.closest("[data-resize-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]");
    const hitArrowEl = e.target.closest("[data-arrow-id]");
    const hitStrokeEl = e.target.closest("[data-stroke-id]");
    const hitCadEl = e.target.closest("[data-cad-id]");
    const hitNodeEl = e.target.closest("[data-node-id]");
    const hitSelectedItem = hasSelection && (
      (hitArrowEl && this.isItemSelected("arrow", hitArrowEl.dataset.arrowId)) ||
      (hitStrokeEl && this.isItemSelected("stroke", hitStrokeEl.dataset.strokeId)) ||
      (hitCadEl && this.isItemSelected("cad", hitCadEl.dataset.cadId)) ||
      (hitNodeEl && this.isItemSelected("node", hitNodeEl.dataset.nodeId))
    );
    const bypassPanForSelection = hasSelection && !this.spaceHeld && !this.tempPanFromDoubleClick && e.button !== 1 && e.button !== 2 && (hitSelectedHandle || hitSelectedItem);

    let tempPanArmedOnDown = false;
    if (e.button === 0 && e.pointerType === "mouse" && this.activeTool === "select" &&
      !this.spaceHeld && !this.tempPanFromDoubleClick &&
      !hitSelectedHandle && !hitArrowEl && !hitStrokeEl && !hitCadEl && !hitNodeEl &&
      this.lastMouseClick && (Date.now() - this.lastMouseClick.time) <= 380 &&
      Math.hypot(e.clientX - this.lastMouseClick.x, e.clientY - this.lastMouseClick.y) <= 10) {
      this.lastMouseClick = null;
      this.tempPanFromDoubleClick = true;
      tempPanArmedOnDown = true;
    }

    const isPanTrigger =
      !bypassPanForSelection && (
        this.activeTool === "pan" ||
        this.spaceHeld ||
        this.tempPanFromDoubleClick ||
        e.button === 1 ||
        e.button === 2
      );

    if (isPanTrigger) {
      this.interaction = {
        mode: "pan",
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: this.board.viewport.panX,
        origPanY: this.board.viewport.panY,
        isRightClick: e.button === 2,
        rightClickArrowId: e.button === 2 ? (e.target.closest("[data-arrow-id]")?.dataset.arrowId || null) : null,
        rightClickNodeId: e.button === 2 ? (e.target.closest("[data-node-id]")?.dataset.nodeId || null) : null,
        tempPanArmedOnDown,
        moved: false
      };
      this.updateViewportCursor();
      return;
    }

    if (this.activeTool === "erase") {
      this.startToolHold(e);
      this.interaction = {
        mode: "erase",
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        pushed: false,
        moved: false
      };
      this.eraseAtClient(e.clientX, e.clientY, this.interaction);
      return;
    }

    if (this.activeTool === "draw") {
      this.startToolHold(e);
      const vp = document.getElementById("board-viewport");
      const vpRect = vp ? vp.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      const { panX, panY, zoom } = this.board.viewport;
      const wx = (e.clientX - vpRect.left - panX) / zoom;
      const wy = (e.clientY - vpRect.top - panY) / zoom;

      let liveCanvas = null;
      let ctx = null;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (vp && vpRect.width > 0 && vpRect.height > 0) {
        liveCanvas = document.createElement("canvas");
        liveCanvas.width = Math.max(1, Math.round(vpRect.width * dpr));
        liveCanvas.height = Math.max(1, Math.round(vpRect.height * dpr));
        liveCanvas.style.cssText = "position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:25;";
        vp.appendChild(liveCanvas);
        ctx = liveCanvas.getContext("2d");
        if (ctx) {
          ctx.scale(dpr, dpr);
          ctx.strokeStyle = this.resolveStrokeHex(this.drawColorId);
          ctx.lineWidth = this.drawWidth * zoom;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
        }
      }

      this.interaction = {
        mode: "draw",
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        colorId: this.drawColorId,
        width: this.drawWidth,
        seed: this.drawPen === "chalk" ? Math.floor(Math.random() * 1e9) + 1 : 0,
        pen: this.drawPen === "pen" ? null : this.drawPen, // a caneta comum não é guardada no traço
        dpr,
        vpRect,
        panX,
        panY,
        zoom,
        liveCanvas,
        ctx,
        drawnCount: 1,
        rafId: 0,
        points: [[wx, wy]],
        moved: false
      };
      this.startWritingSound(this.interaction, e);
      return;
    }

    if (this.isCadTool?.(this.activeTool)) {
      this.onCadPointerDown?.(e);
      return;
    }

    this._hoverArrowId = null;
    if (this.activeTool === "arrow" && !e.target.closest("[data-arrow-id], [data-arrow-curve], [data-arrow-elbow]")) {
      if (this.selectedItems.length) {
        this.clearSelection();
        this.renderSvgLayer();
      }
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const start = this.resolveArrowEndpointSnap(wp, e.shiftKey);
      const svg = document.getElementById("board-svg");
      const isElbow = this.arrowStyle === "elbow";
      const isCurved = this.arrowStyle === "curved";
      const line = document.createElementNS("http://www.w3.org/2000/svg", isElbow ? "polyline" : isCurved ? "path" : "line");
      const hex = this.resolveStrokeHex(this.drawColorId);
      if (isElbow) {
        line.setAttribute("fill", "none");
        line.setAttribute("stroke-linejoin", "round");
        line.setAttribute("points", `${start.x},${start.y} ${start.x},${start.y}`);
      } else if (isCurved) {
        line.setAttribute("fill", "none");
        line.setAttribute("d", `M ${start.x} ${start.y} L ${start.x} ${start.y}`);
      } else {
        line.setAttribute("x1", String(start.x));
        line.setAttribute("y1", String(start.y));
        line.setAttribute("x2", String(start.x));
        line.setAttribute("y2", String(start.y));
      }
      line.setAttribute("stroke", hex);
      line.setAttribute("stroke-width", "2.5");
      line.setAttribute("stroke-linecap", "butt");
      if (this.arrowStyle === "dashed") line.setAttribute("stroke-dasharray", "7 5");
      const noHead = this.arrowStyle === "line";
      if (!noHead) {
        line.setAttribute("marker-end", `url(#board-arrow-${this.drawColorId})`);
      }
      svg?.appendChild(line);
      this.updateAnchorPreview(!e.shiftKey, start.bind);
      const initAxis = start.bind && (start.bind.ry === 0 || start.bind.ry === 1) && start.bind.rx === 0.5 ? "v" : "h";
      this.interaction = {
        mode: "create-arrow",
        pointerId: e.pointerId,
        colorId: this.drawColorId,
        arrowStyle: this.arrowStyle,
        noHead,
        elbowAxis: initAxis,
        x1: start.x,
        y1: start.y,
        x2: start.x,
        y2: start.y,
        startBind: start.bind,
        endBind: start.bind,
        liveLine: line
      };
      return;
    }

    // Ferramenta Selecionar
    const resizeHandle = e.target.closest("[data-resize-handle]");
    if (resizeHandle) {
      const nodeId = resizeHandle.dataset.nodeId;
      const dir = resizeHandle.dataset.resizeHandle;
      const node = this.board.nodes.find(n => n.id === nodeId);
      if (!node) return;
      e.stopPropagation();
      this.pushHistory();
      this.interaction = {
        mode: "resize-node",
        pointerId: e.pointerId,
        nodeId,
        dir,
        startX: e.clientX,
        startY: e.clientY,
        orig: { x: node.x, y: node.y, w: node.w, h: node.h }
      };
      return;
    }

    const arrowCurvePoint = e.target.closest("[data-arrow-curvepoint]");
    if (arrowCurvePoint) {
      const arrId = arrowCurvePoint.dataset.arrowId;
      const idx = parseInt(arrowCurvePoint.dataset.arrowCurvepoint, 10);
      const arr = this.board.arrows.find(a => a.id === arrId);
      if (!arr || !Array.isArray(arr.curvePoints) || !arr.curvePoints[idx]) return;
      e.stopPropagation();
      this.pushHistory();
      this.interaction = {
        mode: "move-arrow-curvepoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        idx
      };
      return;
    }

    const arrowCurve = e.target.closest("[data-arrow-curve]");
    if (arrowCurve) {
      const arrId = arrowCurve.dataset.arrowCurve;
      const arr = this.board.arrows.find(a => a.id === arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory();
      this.interaction = {
        mode: "move-arrow-curve",
        pointerId: e.pointerId,
        arrowId: arrId
      };
      return;
    }

    const arrowWaypoint = e.target.closest("[data-arrow-waypoint]");
    if (arrowWaypoint) {
      const arrId = arrowWaypoint.dataset.arrowId;
      const idx = parseInt(arrowWaypoint.dataset.arrowWaypoint, 10);
      const arr = this.board.arrows.find(a => a.id === arrId);
      if (!arr || !Array.isArray(arr.waypoints) || !arr.waypoints[idx]) return;
      e.stopPropagation();
      this.pushHistory();
      this.interaction = {
        mode: "move-arrow-waypoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        idx
      };
      return;
    }

    const arrowElbow = e.target.closest("[data-arrow-elbow]");
    if (arrowElbow) {
      const arrId = arrowElbow.dataset.arrowElbow;
      const arr = this.board.arrows.find(a => a.id === arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory();
      const axis = arr.elbowAxis || (Math.abs(arr.y2 - arr.y1) > Math.abs(arr.x2 - arr.x1) ? "v" : "h");
      arr.elbowAxis = axis;
      this.interaction = {
        mode: "move-arrow-elbow",
        pointerId: e.pointerId,
        arrowId: arrId,
        axis
      };
      return;
    }

    const arrowEndpoint = e.target.closest("[data-arrow-endpoint]");
    if (arrowEndpoint) {
      const arrId = arrowEndpoint.dataset.arrowId;
      const which = arrowEndpoint.dataset.arrowEndpoint;
      const arr = this.board.arrows.find(a => a.id === arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory();
      this.interaction = {
        mode: "move-arrow-endpoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        which,
        startX: e.clientX,
        startY: e.clientY,
        orig: { x1: arr.x1, y1: arr.y1, x2: arr.x2, y2: arr.y2 }
      };
      return;
    }

    const arrowHit = e.target.closest("[data-arrow-id]");
    if (arrowHit) {
      this.beginSelectionDrag(e, "arrow", arrowHit.dataset.arrowId);
      return;
    }

    const strokeHit = e.target.closest("[data-stroke-id]");
    if (strokeHit) {
      this.beginSelectionDrag(e, "stroke", strokeHit.dataset.strokeId);
      return;
    }

    const cadHit = e.target.closest("[data-cad-id]");
    if (cadHit) {
      this.beginSelectionDrag(e, "cad", cadHit.dataset.cadId);
      return;
    }

    const nodeEl = e.target.closest("[data-node-id]");
    if (nodeEl) {
      this.beginSelectionDrag(e, "node", nodeEl.dataset.nodeId);
      return;
    }

    // Clique em área vazia com ferramenta Selecionar: região de seleção (azul da direita->esquerda, amarela da esquerda->direita)
    const additive = e.shiftKey && !this._shiftPrevTool;
    if (!additive && this.selectedItems.length) {
      this.clearSelection();
      this.syncSelectionDOMClasses();
    }
    const wp = this.screenToWorld(e.clientX, e.clientY);
    this.interaction = {
      mode: "marquee-select",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startWx: wp.x,
      startWy: wp.y,
      endWx: wp.x,
      endWy: wp.y,
      additive,
      baseSelection: additive ? [...this.selectedItems] : [],
      moved: false
    };
  },

  beginSelectionDrag(e, kind, id) {
    const unit = this.expandGroupSelection([{ kind, id }]);
    if (e.shiftKey && !this._shiftPrevTool) {
      const unitKeys = new Set(unit.map(u => `${u.kind}:${u.id}`));
      if (this.isItemSelected(kind, id)) {
        this.selectedItems = this.selectedItems.filter(it => !unitKeys.has(`${it.kind}:${it.id}`));
      } else {
        this.selectedItems = this.expandGroupSelection([...this.selectedItems, ...unit]);
      }
      this.syncSelectionDOMClasses();
      if (!this.isItemSelected(kind, id)) return;
    } else {
      const alreadyExact = this.selectedItems.length === unit.length && unit.every(u => this.isItemSelected(u.kind, u.id));
      if (!alreadyExact && (!this.isItemSelected(kind, id) || this.selectedItems.length <= 1)) {
        this.selectedItems = unit;
        this.syncSelectionDOMClasses();
      }
    }

    const origNodes = [];
    const origArrows = [];
    const origStrokes = [];
    const origCadShapes = [];
    let anchor = null;

    for (const sel of this.selectedItems) {
      if (sel.kind === "node") {
        const n = this.board.nodes.find(item => item.id === sel.id);
        if (n) {
          origNodes.push({ id: n.id, x: n.x, y: n.y });
          if (!anchor) anchor = { x: n.x, y: n.y };
        }
      } else if (sel.kind === "arrow") {
        const a = this.board.arrows.find(item => item.id === sel.id);
        if (a) {
          origArrows.push({
            id: a.id,
            x1: a.x1,
            y1: a.y1,
            x2: a.x2,
            y2: a.y2,
            waypoints: Array.isArray(a.waypoints) ? a.waypoints.map(w => ({ x: w.x, y: w.y })) : null,
            curvePoints: Array.isArray(a.curvePoints) ? a.curvePoints.map(p => ({ x: p.x, y: p.y })) : null
          });
          if (!anchor) anchor = { x: a.x1, y: a.y1 };
        }
      } else if (sel.kind === "stroke") {
        const s = this.board.strokes.find(item => item.id === sel.id);
        if (s && s.points?.length) {
          origStrokes.push({ id: s.id, points: s.points.map(p => [p[0], p[1]]) });
          if (!anchor) anchor = { x: s.points[0][0], y: s.points[0][1] };
        }
      } else if (sel.kind === "cad") {
        const c = (this.board.cadShapes || []).find(item => item.id === sel.id);
        if (c) {
          origCadShapes.push(JSON.parse(JSON.stringify(c)));
          const cb = this.getCadShapeBox?.(c);
          if (!anchor && cb) anchor = { x: cb.minX, y: cb.minY };
        }
      }
    }

    if (!anchor) return;

    let oMinX = Infinity, oMinY = Infinity, oMaxX = -Infinity, oMaxY = -Infinity;
    const selectedKeys = new Set(this.selectedItems.map(s => `${s.kind}:${s.id}`));
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      const b = item ? this.getElementBox(sel.kind, item) : null;
      if (!b) continue;
      oMinX = Math.min(oMinX, b.minX);
      oMinY = Math.min(oMinY, b.minY);
      oMaxX = Math.max(oMaxX, b.maxX);
      oMaxY = Math.max(oMaxY, b.maxY);
    }
    const origBox = Number.isFinite(oMinX) ? { minX: oMinX, minY: oMinY, maxX: oMaxX, maxY: oMaxY } : null;
    const otherBoxes = [];
    const pushOther = (k, item) => {
      if (selectedKeys.has(`${k}:${item.id}`)) return;
      const b = this.getElementBox(k, item);
      if (!b) return;
      otherBoxes.push({
        isNode: k === "node",
        minX: b.minX,
        minY: b.minY,
        maxX: b.maxX,
        maxY: b.maxY,
        midX: (b.minX + b.maxX) / 2,
        midY: (b.minY + b.maxY) / 2
      });
    };
    (this.board.nodes || []).forEach(n => pushOther("node", n));
    (this.board.arrows || []).forEach(a => pushOther("arrow", a));
    (this.board.strokes || []).forEach(s => pushOther("stroke", s));
    (this.board.cadShapes || []).forEach(c => pushOther("cad", c));

    this.pushHistory();
    this.interaction = {
      mode: "move-selection",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      anchor,
      origBox,
      otherBoxes,
      origNodes,
      origArrows,
      origStrokes,
      origCadShapes,
      moved: false
    };
  },

  onViewportPointerMove(e) {
    if (this._toolHold && this._toolHold.pointerId === e.pointerId &&
      Math.hypot(e.clientX - this._toolHold.x, e.clientY - this._toolHold.y) > 10) {
      this.cancelToolHold();
    }
    if (this.activePointers.has(e.pointerId)) {
      // Rejeição de palma: se a caneta está desenhando/apagando, ignora toque acidental na tela
      if ((this.interaction?.mode === "draw" || this.interaction?.mode === "erase") &&
        this.interaction.pointerType === "pen" && e.pointerType === "touch") {
        return;
      }

      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        try { document.getElementById("board-viewport")?.setPointerCapture(e.pointerId); } catch (_) { }
      }
      if (e.pointerType !== "mouse") {
        if (this._finger1Anchor && e.pointerId === this._finger1Anchor.pointerId && !this._finger1Anchor.moved) {
          if (Math.hypot(e.clientX - this._finger1Anchor.x, e.clientY - this._finger1Anchor.y) > 22) {
            this._finger1Anchor.moved = true;
          }
        }
        if (this._secondFingerTap && e.pointerId === this._secondFingerTap.pointerId && !this._secondFingerTap.moved) {
          if (Math.hypot(e.clientX - this._secondFingerTap.x, e.clientY - this._secondFingerTap.y) > 16) {
            this._secondFingerTap.moved = true;
          }
        }
      }
    }

    if (this.pinchState && this.activePointers.size >= 2) {
      this._pendingTapCandidate = null;
      const pts = Array.from(this.activePointers.values());
      const newDist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const vp = this.board.viewport;
      vp.panX += midX - this.pinchState.midX;
      vp.panY += midY - this.pinchState.midY;
      const scaleRatio = newDist / this.pinchState.dist;
      this.pinchState = { dist: newDist, midX, midY };
      if (this.zoomLocked) {
        this.applyViewportTransform();
      } else {
        this.zoomAtPoint(vp.zoom * scaleRatio, midX, midY);
      }
      return;
    }

    if (this._pendingTapCandidate && this._pendingTapCandidate.pointerId === e.pointerId) {
      if (Math.hypot(e.clientX - this._pendingTapCandidate.x, e.clientY - this._pendingTapCandidate.y) > 14) {
        this._pendingTapCandidate = null;
        this.lastTouchTap = null;
      }
    }
    const it = this.interaction;
    if (!it && this.isCadTool?.(this.activeTool)) {
      this.onCadPointerMove?.(e);
      return;
    }
    if (!it || e.pointerId !== it.pointerId) return;
    const zoom = this.board.viewport.zoom;

    if (it.mode === "scroll-node") {
      const dx = e.clientX - it.startX;
      const dy = e.clientY - it.startY;
      if (Math.hypot(dx, dy) > 4) it.moved = true;
      if (it.canScrollY) it.contentEl.scrollTop = it.origScrollTop - dy / zoom;
      if (it.canScrollX) it.contentEl.scrollLeft = it.origScrollLeft - dx / zoom;
      this._nodeScrollMap.set(it.nodeId, {
        top: it.contentEl.scrollTop,
        left: it.contentEl.scrollLeft
      });
      return;
    }

    if (it.mode === "pan") {
      const dx = e.clientX - it.startX;
      const dy = e.clientY - it.startY;
      if (Math.hypot(dx, dy) > 5) it.moved = true;
      this.board.viewport.panX = it.origPanX + dx;
      this.board.viewport.panY = it.origPanY + dy;
      this.applyViewportTransform();
      return;
    }

    if (it.mode === "erase") {
      it.moved = true;
      // Passada rápida: os pontos que o navegador juntou num evento só também contam
      const steps = e.getCoalescedEvents?.() || [];
      for (const ev of steps.length ? steps : [e]) this.eraseAtClient(ev.clientX, ev.clientY, it);
      return;
    }

    if (it.mode === "draw") {
      const { vpRect, panX, panY } = it;
      const z = it.zoom || zoom;
      const minStep = 2 / z;
      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
      const samples = (evs && evs.length) ? evs : [e];
      let added = false;
      for (const ev of samples) {
        const wx = (ev.clientX - vpRect.left - panX) / z;
        const wy = (ev.clientY - vpRect.top - panY) / z;
        const last = it.points[it.points.length - 1];
        if (Math.hypot(wx - last[0], wy - last[1]) >= minStep) {
          it.points.push([wx, wy]);
          it.moved = true;
          added = true;
        }
      }
      if (!added) return;
      this.moveWritingSound(it, e);
      if (it.points.length >= 4 && this._toolHold?.pointerId === e.pointerId) {
        this.cancelToolHold();
      }
      if (!it.rafId) {
        it.rafId = requestAnimationFrame(() => {
          it.rafId = 0;
          this.flushLiveDraw(it);
        });
      }
      return;
    }

    if (it.mode === "create-arrow") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const end = this.resolveArrowEndpointSnap(wp, e.shiftKey);
      it.x2 = end.x;
      it.y2 = end.y;
      it.endBind = end.bind;
      if (it.arrowStyle === "elbow") {
        if (!it.startBind) {
          it.elbowAxis = Math.abs(it.y2 - it.y1) > Math.abs(it.x2 - it.x1) ? "v" : "h";
        }
        const pts = this.getElbowPoints({ x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, elbowAxis: it.elbowAxis, elbowPos: 0.5 });
        it.liveLine.setAttribute("points", this.getElbowRenderPointsStr(pts, 2.5));
      } else if (it.arrowStyle === "curved") {
        const g = this.getCurveGeometry({ x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2 });
        const rc = this.getArrowRenderEnd(g.cx, g.cy, it.x2, it.y2, 2.5);
        it.liveLine.setAttribute("d", `M ${it.x1} ${it.y1} Q ${g.cx} ${g.cy} ${rc.x2} ${rc.y2}`);
      } else if (it.noHead) {
        it.liveLine.setAttribute("x2", String(end.x));
        it.liveLine.setAttribute("y2", String(end.y));
      } else {
        const rc = this.getArrowRenderEnd(it.x1, it.y1, end.x, end.y, 2.5);
        it.liveLine.setAttribute("x2", String(rc.x2));
        it.liveLine.setAttribute("y2", String(rc.y2));
      }
      this.updateAnchorPreview(!e.shiftKey, end.bind);
      return;
    }

    if (it.mode === "marquee-select") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - it.startX, e.clientY - it.startY) > 4) it.moved = true;
      it.endWx = wp.x;
      it.endWy = wp.y;
      this.updateMarqueeVisual(it);
      const hits = this.evaluateMarqueeSelection(it.startWx, it.startWy, it.endWx, it.endWy);
      let nextSelection = hits;
      if (it.additive) {
        nextSelection = [...it.baseSelection];
        for (const h of hits) {
          if (!nextSelection.some(m => m.kind === h.kind && m.id === h.id)) nextSelection.push(h);
        }
      }
      const changed = nextSelection.length !== this.selectedItems.length
        || nextSelection.some((s, i) => s.kind !== this.selectedItems[i].kind || s.id !== this.selectedItems[i].id);
      if (changed) {
        this.selectedItems = nextSelection;
        this.syncSelectionDOMClasses();
      }
      return;
    }

    if (it.mode === "move-selection") {
      const dx = (e.clientX - it.startX) / zoom;
      const dy = (e.clientY - it.startY) / zoom;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) it.moved = true;
      const { sdx, sdy } = this.computeMoveAlignment(it, dx, dy, zoom, e.shiftKey);

      for (const on of it.origNodes) {
        const node = this.board.nodes.find(n => n.id === on.id);
        if (!node) continue;
        node.x = Math.round(on.x + sdx);
        node.y = Math.round(on.y + sdy);
        const el = document.querySelector(`[data-node-id="${node.id}"]`);
        if (el) {
          el.style.left = `${node.x}px`;
          el.style.top = `${node.y}px`;
        }
      }
      const movedNodeIds = new Set(it.origNodes.map(on => on.id));
      for (const oa of it.origArrows) {
        const arr = this.board.arrows.find(a => a.id === oa.id);
        if (!arr) continue;
        arr.x1 = Math.round(oa.x1 + sdx);
        arr.y1 = Math.round(oa.y1 + sdy);
        arr.x2 = Math.round(oa.x2 + sdx);
        arr.y2 = Math.round(oa.y2 + sdy);
        if (oa.waypoints && Array.isArray(arr.waypoints)) {
          arr.waypoints = oa.waypoints.map(w => ({ x: Math.round(w.x + sdx), y: Math.round(w.y + sdy) }));
        }
        if (oa.curvePoints && Array.isArray(arr.curvePoints)) {
          arr.curvePoints = oa.curvePoints.map(p => ({ x: Math.round(p.x + sdx), y: Math.round(p.y + sdy) }));
        }
        if (it.moved) {
          if (arr.startBind && !movedNodeIds.has(arr.startBind.nodeId)) delete arr.startBind;
          if (arr.endBind && !movedNodeIds.has(arr.endBind.nodeId)) delete arr.endBind;
        }
      }
      for (const os of it.origStrokes) {
        const stk = this.board.strokes.find(s => s.id === os.id);
        if (!stk) continue;
        stk.points = os.points.map(([px, py]) => [Number((px + sdx).toFixed(1)), Number((py + sdy).toFixed(1))]);
      }
      for (const oc of (it.origCadShapes || [])) {
        const idx = (this.board.cadShapes || []).findIndex(c => c.id === oc.id);
        if (idx >= 0) {
          const movedCad = JSON.parse(JSON.stringify(oc));
          this.translateCadShape?.(movedCad, sdx, sdy);
          this.board.cadShapes[idx] = movedCad;
        }
      }
      const boundChanged = this.syncBoundArrows();
      if (it.origArrows.length || it.origStrokes.length || (it.origCadShapes?.length) || boundChanged) {
        this.renderSvgLayer();
      }
      this.positionContextBar();
      return;
    }

    if (it.mode === "resize-node") {
      const dx = (e.clientX - it.startX) / zoom;
      const dy = (e.clientY - it.startY) / zoom;
      const node = this.board.nodes.find(n => n.id === it.nodeId);
      if (!node) return;
      const minW = node.type === "image" ? 16 : (node.type === "cpp-cast" ? 130 : (node.type === "cpp-string" ? 195 : (node.type === "cpp-ternary" ? 200 : (node.type === "cpp-math" ? 185 : ((node.type === "cpp-vector" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter") ? 215 : (node.type === "cpp-group" ? 140 : ((node.type === "cpp-plot" || node.type === "cpp-csv") ? 220 : (this.snapEnabled ? 48 : 64))))))));
      const minH = node.type === "image" ? 16 : (node.type === "cpp-cast" ? 150 : (node.type === "cpp-string" ? 118 : (node.type === "cpp-ternary" ? 150 : (node.type === "cpp-math" ? 128 : ((node.type === "cpp-vector" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter") ? 135 : (node.type === "cpp-group" ? 96 : ((node.type === "cpp-plot" || node.type === "cpp-csv") ? 140 : (this.snapEnabled ? 48 : 44))))))));
      let { x, y, w, h } = it.orig;
      if (it.dir.includes("e")) {
        const right = this.snap(it.orig.x + it.orig.w + dx);
        w = Math.max(minW, right - x);
      }
      if (it.dir.includes("s")) {
        const bottom = this.snap(it.orig.y + it.orig.h + dy);
        h = Math.max(minH, bottom - y);
      }
      if (it.dir.includes("w")) {
        const right = it.orig.x + it.orig.w;
        const left = Math.min(right - minW, this.snap(it.orig.x + dx));
        x = left;
        w = right - left;
      }
      if (it.dir.includes("n")) {
        const bottom = it.orig.y + it.orig.h;
        const top = Math.min(bottom - minH, this.snap(it.orig.y + dy));
        y = top;
        h = bottom - top;
      }
      if (node.type === "image" && node.aspectRatio && it.dir.length === 2 && !e.shiftKey) {
        const targetH = Math.max(minH, Math.round(w / node.aspectRatio));
        if (it.dir.includes("n")) y = (it.orig.y + it.orig.h) - targetH;
        h = targetH;
      }
      node.x = Math.round(x);
      node.y = Math.round(y);
      node.w = Math.round(w);
      node.h = Math.round(h);
      const el = document.querySelector(`[data-node-id="${node.id}"]`);
      if (el) {
        el.style.left = `${node.x}px`;
        el.style.top = `${node.y}px`;
        el.style.width = `${node.w}px`;
        el.style.height = `${node.h}px`;
        if (node.type === "cpp-group") {
          this.updateCppGroupMiniatureLayout?.(node, el);
        }
      }
      if (this.syncBoundArrows()) {
        this.renderSvgLayer();
      }
      this.positionContextBar();
      return;
    }

    if (it.mode === "move-arrow-endpoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.board.arrows.find(a => a.id === it.arrowId);
      if (!arr) return;
      const res = this.resolveArrowEndpointSnap(wp, e.shiftKey);
      if (it.which === "start") {
        arr.x1 = res.x;
        arr.y1 = res.y;
        if (res.bind) arr.startBind = res.bind;
        else delete arr.startBind;
      } else {
        arr.x2 = res.x;
        arr.y2 = res.y;
        if (res.bind) arr.endBind = res.bind;
        else delete arr.endBind;
      }
      this.updateAnchorPreview(!e.shiftKey, res.bind);
      this.renderNodesAndSvg();
      return;
    }

    if (it.mode === "move-arrow-elbow") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.board.arrows.find(a => a.id === it.arrowId);
      if (!arr) return;
      if (it.axis === "v") {
        const span = arr.y2 - arr.y1;
        const my = this.snap(wp.y);
        arr.elbowPos = Math.abs(span) >= 1 ? (my - arr.y1) / span : 0.5;
      } else {
        const span = arr.x2 - arr.x1;
        const mx = this.snap(wp.x);
        arr.elbowPos = Math.abs(span) >= 1 ? (mx - arr.x1) / span : 0.5;
      }
      this.renderNodesAndSvg();
      return;
    }

    if (it.mode === "move-arrow-waypoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.board.arrows.find(a => a.id === it.arrowId);
      if (!arr || !Array.isArray(arr.waypoints) || !arr.waypoints[it.idx]) return;
      arr.waypoints[it.idx] = { x: this.snap(wp.x), y: this.snap(wp.y) };
      this.renderNodesAndSvg();
      return;
    }

    if (it.mode === "move-arrow-curve") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.board.arrows.find(a => a.id === it.arrowId);
      if (!arr) return;
      const hx = this.snap(wp.x);
      const hy = this.snap(wp.y);
      const mx = (arr.x1 + arr.x2) / 2;
      const my = (arr.y1 + arr.y2) / 2;
      arr.curveDx = Math.round(2 * (hx - mx));
      arr.curveDy = Math.round(2 * (hy - my));
      this.renderNodesAndSvg();
      return;
    }

    if (it.mode === "move-arrow-curvepoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.board.arrows.find(a => a.id === it.arrowId);
      if (!arr || !Array.isArray(arr.curvePoints) || !arr.curvePoints[it.idx]) return;
      arr.curvePoints[it.idx] = { x: this.snap(wp.x), y: this.snap(wp.y) };
      this.renderNodesAndSvg();
      return;
    }
  },

  onViewportPointerUp(e) {
    if (this._toolHold && this._toolHold.pointerId === e.pointerId) this.cancelToolHold();
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.pinchState = null;

    if (e.pointerType !== "mouse" && this._secondFingerTap && this._secondFingerTap.pointerId === e.pointerId) {
      const secTap = this._secondFingerTap;
      const anchor1 = this._finger1Anchor;
      this._secondFingerTap = null;
      const now = performance.now();
      const isSecondTap = !secTap.moved && (now - secTap.time) < 320 && anchor1 && !anchor1.moved;
      if (isSecondTap && this.activePointers.size === 1) {
        const prev = this._lastSecondFingerTap;
        if (prev && (now - prev.time) < 420 && prev.anchorId === anchor1.pointerId) {
          this._lastSecondFingerTap = null;
          const single = this.getSingleSelected();
          const wp = this.screenToWorld(secTap.x, secTap.y);
          const zoom = this.board.viewport?.zoom || 1;
          const selArrow = single?.kind === "arrow" ? this.board.arrows.find(a => a.id === single.id) : null;
          if (selArrow && this.isPointNearArrow(wp, selArrow, 24 / zoom)) {
            this.contextArrowId = selArrow.id;
            this.contextWorldPos = wp;
            this.openRadialMenuAt(secTap.x, secTap.y, "arrow-edit");
          } else {
            this.openRadialMenuAt(secTap.x, secTap.y, "main");
          }
        } else {
          this._lastSecondFingerTap = { time: now, anchorId: anchor1.pointerId };
        }
        return;
      }
      this._lastSecondFingerTap = null;
    }

    if (this.activePointers.size === 0) {
      this._finger1Anchor = null;
      this._secondFingerTap = null;
      this._lastSecondFingerTap = null;
    }

    let doubleTapTriggered = false;
    const tapCand = this._pendingTapCandidate;
    if (tapCand && tapCand.pointerId === e.pointerId) {
      this._pendingTapCandidate = null;
      const now = Date.now();
      const movedDist = Math.hypot(e.clientX - tapCand.x, e.clientY - tapCand.y);
      if (e.pointerType !== "mouse" && this.activeTool !== "draw" && this.activeTool !== "erase" &&
        movedDist <= 14 && (!this.interaction || !this.interaction.moved)) {
        if (this.lastTouchTap && (now - this.lastTouchTap.time) <= 320 && Math.hypot(e.clientX - this.lastTouchTap.x, e.clientY - this.lastTouchTap.y) <= 32) {
          doubleTapTriggered = true;
          this.lastTouchTap = null;
          this._suppressNextNodeDblClickUntil = now + 450;
        } else {
          this.lastTouchTap = { time: now, x: e.clientX, y: e.clientY };
        }
      } else {
        this.lastTouchTap = null;
      }
    }

    const it = this.interaction;
    if (doubleTapTriggered) {
      if (it) {
        if (it.mode === "draw") this.cleanupLiveDraw(it);
        if (it.mode === "create-arrow") {
          it.liveLine?.remove();
          this.updateAnchorPreview(false, null);
        }
        if (it.mode === "marquee-select") this.hideMarqueeEl();
        if (it.mode === "move-selection") {
          if (this.history.length) this.history.pop();
          this.setAlignGuidesHtml("");
        }
        this.interaction = null;
        this.updateViewportCursor();
      }
      const single = this.getSingleSelected();
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const zoom = this.board.viewport?.zoom || 1;
      const selArrow = single?.kind === "arrow" ? this.board.arrows.find(a => a.id === single.id) : null;
      const hitNode = this.findTopNodeAt(wp);
      const hitTailArrow = this.board?.arrows.find(a => {
        const g = this.getArrowTailLabelGeometry(a);
        return g && wp.x >= g.minX - 4 && wp.x <= g.maxX + 4 && wp.y >= g.minY - 4 && wp.y <= g.maxY + 4;
      });
      if (hitTailArrow) {
        this.closeRadialMenu();
        this.beginArrowTailEdit(hitTailArrow.id);
      } else if (hitNode && hitNode.type !== "image") {
        this.closeRadialMenu();
        this.beginNodeEdit(hitNode.id, true);
      }
      return;
    }

    const mouseCand = this._pendingMouseClick;
    if (e.pointerType === "mouse" && mouseCand && mouseCand.pointerId === e.pointerId) {
      this._pendingMouseClick = null;
      const now = Date.now();
      const movedDist = Math.hypot(e.clientX - mouseCand.x, e.clientY - mouseCand.y);
      if (e.button === 0 && movedDist <= 6 && (!it || !it.moved) && (this.activeTool === "select" || this.activeTool === "pan")) {
        if (this.lastMouseClick && (now - this.lastMouseClick.time) <= 380 && Math.hypot(e.clientX - this.lastMouseClick.x, e.clientY - this.lastMouseClick.y) <= 10) {
          this.lastMouseClick = null;
          const wp = this.screenToWorld(e.clientX, e.clientY);
          const hitTailArrow = this.board?.arrows.find(a => {
            const g = this.getArrowTailLabelGeometry(a);
            return g && wp.x >= g.minX - 4 && wp.x <= g.maxX + 4 && wp.y >= g.minY - 4 && wp.y <= g.maxY + 4;
          });
          if (hitTailArrow) {
            if (it?.mode === "move-selection") {
              if (this.history.length) this.history.pop();
              this.setAlignGuidesHtml("");
            }
            this.interaction = null;
            this.updateViewportCursor();
            this.closeRadialMenu();
            this.beginArrowTailEdit(hitTailArrow.id);
            return;
          }
          const hitNode = this.findTopNodeAt(wp);
          if (hitNode && hitNode.type !== "image") {
            if (it?.mode === "move-selection") {
              if (this.history.length) this.history.pop();
              this.setAlignGuidesHtml("");
            }
            this.interaction = null;
            this.updateViewportCursor();
            this._suppressNextNodeDblClickUntil = now + 450;
            this.closeRadialMenu();
            this.beginNodeEdit(hitNode.id, true);
            return;
          }
        } else {
          this.lastMouseClick = { time: now, x: e.clientX, y: e.clientY };
        }
      } else {
        this.lastMouseClick = null;
      }
    }

    if (!it || e.pointerId !== it.pointerId) return;
    this.interaction = null;
    if (it.mode === "pan" && this.tempPanFromDoubleClick && (it.moved || !it.tempPanArmedOnDown)) {
      this.tempPanFromDoubleClick = false;
    }
    this.updateViewportCursor();

    if (it.mode === "pan") {
      if (it.isRightClick && !it.moved) {
        const single = this.getSingleSelected();
        const wp = this.screenToWorld(e.clientX, e.clientY);
        const zoom = this.board.viewport?.zoom || 1;
        const selArrow = single?.kind === "arrow" ? this.board.arrows.find(a => a.id === single.id) : null;
        const selNode = single?.kind === "node" ? this.board.nodes.find(n => n.id === single.id) : null;
        const rightNode = it.rightClickNodeId ? this.board.nodes.find(n => n.id === it.rightClickNodeId) : null;
        const shapeTarget = (selNode && this.isGeometricShapeNode(selNode) && (it.rightClickNodeId === selNode.id || this.isPointInNodeBox(wp, selNode)))
          ? selNode
          : ((rightNode && this.isGeometricShapeNode(rightNode)) ? rightNode : null);
        const shapeHasText = !!(shapeTarget && shapeTarget.text && shapeTarget.text.trim());
        const opTarget = (rightNode && rightNode.type === "cpp-op")
          ? rightNode
          : ((selNode && selNode.type === "cpp-op" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const classTarget = (rightNode && rightNode.type === "cpp-class")
          ? rightNode
          : ((selNode && selNode.type === "cpp-class" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const inputTarget = (rightNode && rightNode.type === "cpp-input")
          ? rightNode
          : ((selNode && selNode.type === "cpp-input" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const ifTarget = (rightNode && rightNode.type === "cpp-if")
          ? rightNode
          : ((selNode && selNode.type === "cpp-if" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const switchTarget = (rightNode && rightNode.type === "cpp-switch")
          ? rightNode
          : ((selNode && selNode.type === "cpp-switch" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const loopTarget = (rightNode && (rightNode.type === "cpp-for" || rightNode.type === "cpp-while" || rightNode.type === "cpp-do-while"))
          ? rightNode
          : ((selNode && (selNode.type === "cpp-for" || selNode.type === "cpp-while" || selNode.type === "cpp-do-while") && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const globalTarget = (rightNode && rightNode.type === "cpp-global")
          ? rightNode
          : ((selNode && selNode.type === "cpp-global" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const matrixTarget = (rightNode && rightNode.type === "cpp-matrix")
          ? rightNode
          : ((selNode && selNode.type === "cpp-matrix" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const structTarget = (rightNode && rightNode.type === "cpp-struct")
          ? rightNode
          : ((selNode && selNode.type === "cpp-struct" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const stdinTarget = (rightNode && rightNode.type === "cpp-stdin")
          ? rightNode
          : ((selNode && selNode.type === "cpp-stdin" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const vectorTarget = (rightNode && rightNode.type === "cpp-vector")
          ? rightNode
          : ((selNode && selNode.type === "cpp-vector" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const mapTarget = (rightNode && rightNode.type === "cpp-map")
          ? rightNode
          : ((selNode && selNode.type === "cpp-map" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const setTarget = (rightNode && rightNode.type === "cpp-set")
          ? rightNode
          : ((selNode && selNode.type === "cpp-set" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const adapterTarget = (rightNode && rightNode.type === "cpp-adapter")
          ? rightNode
          : ((selNode && selNode.type === "cpp-adapter" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const cppTarget = (rightNode && rightNode.type === "cpp")
          ? rightNode
          : ((selNode && selNode.type === "cpp" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const outputTarget = (rightNode && rightNode.type === "cpp-output")
          ? rightNode
          : ((selNode && selNode.type === "cpp-output" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const csvTarget = (rightNode && rightNode.type === "cpp-csv")
          ? rightNode
          : ((selNode && selNode.type === "cpp-csv" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const plotTarget = (rightNode && rightNode.type === "cpp-plot")
          ? rightNode
          : ((selNode && selNode.type === "cpp-plot" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const groupTarget = (rightNode && rightNode.type === "cpp-group")
          ? rightNode
          : ((selNode && selNode.type === "cpp-group" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const customShapeTarget = (rightNode && rightNode.type === "custom-shape")
          ? rightNode
          : ((selNode && selNode.type === "custom-shape" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        if (opTarget) {
          if (!selNode || selNode.id !== opTarget.id) {
            this.setSingleSelected("node", opTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppOpPopup(opTarget.id, e.clientX, e.clientY);
        } else if (classTarget) {
          if (!selNode || selNode.id !== classTarget.id) {
            this.setSingleSelected("node", classTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppClassPopup(classTarget.id, e.clientX, e.clientY);
        } else if (inputTarget) {
          if (!selNode || selNode.id !== inputTarget.id) {
            this.setSingleSelected("node", inputTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppInputPopup(inputTarget.id, e.clientX, e.clientY);
        } else if (ifTarget) {
          if (!selNode || selNode.id !== ifTarget.id) {
            this.setSingleSelected("node", ifTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppIfPopup(ifTarget.id, e.clientX, e.clientY);
        } else if (switchTarget) {
          if (!selNode || selNode.id !== switchTarget.id) {
            this.setSingleSelected("node", switchTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppSwitchPopup(switchTarget.id, e.clientX, e.clientY);
        } else if (loopTarget) {
          if (!selNode || selNode.id !== loopTarget.id) {
            this.setSingleSelected("node", loopTarget.id);
            this.syncSelectionDOMClasses();
          }
          if (loopTarget.type === "cpp-for") this.openCppForPopup(loopTarget.id, e.clientX, e.clientY);
          else if (loopTarget.type === "cpp-do-while") this.openCppDoWhilePopup(loopTarget.id, e.clientX, e.clientY);
          else this.openCppWhilePopup(loopTarget.id, e.clientX, e.clientY);
        } else if (globalTarget) {
          if (!selNode || selNode.id !== globalTarget.id) {
            this.setSingleSelected("node", globalTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppGlobalPopup(globalTarget.id, e.clientX, e.clientY);
        } else if (matrixTarget) {
          if (!selNode || selNode.id !== matrixTarget.id) {
            this.setSingleSelected("node", matrixTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppMatrixPopup(matrixTarget.id, e.clientX, e.clientY);
        } else if (structTarget) {
          if (!selNode || selNode.id !== structTarget.id) {
            this.setSingleSelected("node", structTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppStructPopup(structTarget.id, e.clientX, e.clientY);
        } else if (stdinTarget) {
          if (!selNode || selNode.id !== stdinTarget.id) {
            this.setSingleSelected("node", stdinTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppStdinPopup(stdinTarget.id, e.clientX, e.clientY);
        } else if (vectorTarget) {
          if (!selNode || selNode.id !== vectorTarget.id) {
            this.setSingleSelected("node", vectorTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppVectorContextMenu(vectorTarget.id, e.clientX, e.clientY);
        } else if (mapTarget) {
          if (!selNode || selNode.id !== mapTarget.id) {
            this.setSingleSelected("node", mapTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppMapContextMenu(mapTarget.id, e.clientX, e.clientY);
        } else if (setTarget) {
          if (!selNode || selNode.id !== setTarget.id) {
            this.setSingleSelected("node", setTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppSetContextMenu(setTarget.id, e.clientX, e.clientY);
        } else if (adapterTarget) {
          if (!selNode || selNode.id !== adapterTarget.id) {
            this.setSingleSelected("node", adapterTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppAdapterContextMenu(adapterTarget.id, e.clientX, e.clientY);
        } else if (cppTarget) {
          if (!selNode || selNode.id !== cppTarget.id) {
            this.setSingleSelected("node", cppTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppCodePopup(cppTarget.id, e.clientX, e.clientY);
        } else if (outputTarget) {
          if (!selNode || selNode.id !== outputTarget.id) {
            this.setSingleSelected("node", outputTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppOutputPopup(outputTarget.id, e.clientX, e.clientY);
        } else if (csvTarget) {
          if (!selNode || selNode.id !== csvTarget.id) {
            this.setSingleSelected("node", csvTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppCsvPopup(csvTarget.id, e.clientX, e.clientY);
        } else if (plotTarget) {
          if (!selNode || selNode.id !== plotTarget.id) {
            this.setSingleSelected("node", plotTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppPlotPopup(plotTarget.id, e.clientX, e.clientY);
        } else if (groupTarget) {
          if (!selNode || selNode.id !== groupTarget.id) {
            this.setSingleSelected("node", groupTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppGroupPopup(groupTarget.id, e.clientX, e.clientY);
        } else if (customShapeTarget) {
          if (!selNode || selNode.id !== customShapeTarget.id) {
            this.setSingleSelected("node", customShapeTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCustomShapeNodePopup(customShapeTarget.id, e.clientX, e.clientY);
        } else if (selArrow && (it.rightClickArrowId === selArrow.id || this.isPointNearArrow(wp, selArrow, 24 / zoom))) {
          this.contextArrowId = selArrow.id;
          this.contextWorldPos = wp;
          this.openRadialMenuAt(e.clientX, e.clientY, "arrow-edit");
        } else if (shapeTarget && !shapeHasText) {
          if (!selNode || selNode.id !== shapeTarget.id) {
            this.setSingleSelected("node", shapeTarget.id);
            this.syncSelectionDOMClasses();
          }
          this._nodeShapeFromTextEdit = false;
          this.contextNodeId = shapeTarget.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "node-shape-edit");
        } else if (selNode && selNode.type !== "image" && (it.rightClickNodeId === selNode.id || this.isPointInNodeBox(wp, selNode))) {
          this._nodeShapeFromTextEdit = false;
          this.contextNodeId = selNode.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "node-text-edit");
        } else {
          this.openRadialMenuAt(e.clientX, e.clientY, "main");
        }
      } else {
        this.scheduleSave();
      }
      return;
    }

    if (it.mode === "erase") return;

    if (it.mode === "draw") {
      this.cleanupLiveDraw(it);
      if (it.points.length >= 2) {
        this.pushHistory();
        const simplified = this.simplifyStrokePoints(it.points, 0.8 / (it.zoom || 1));
        this.board.strokes.push({
          id: this.genId("stk"),
          colorId: it.colorId,
          width: it.width,
          ...(it.pen && { pen: it.pen }),
          ...(it.seed && { seed: it.seed }),
          points: simplified.map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])
        });
        this.scheduleSave();
        this.syncSelectionDOMClasses();
      }
      return;
    }

    if (it.mode === "create-arrow") {
      it.liveLine?.remove();
      this.updateAnchorPreview(false, null);
      const len = Math.hypot(it.x2 - it.x1, it.y2 - it.y1);
      if (len >= 12) {
        this.pushHistory();
        const sNd = it.startBind?.nodeId ? this.board.nodes.find(n => n.id === it.startBind.nodeId) : null;
        const eNd = it.endBind?.nodeId ? this.board.nodes.find(n => n.id === it.endBind.nodeId) : null;
        const isCppConn = !!(this.isCppFlowBlockType?.(sNd?.type) || this.isCppFlowBlockType?.(eNd?.type));
        let finalStyle = it.arrowStyle === "line" ? "solid" : (it.arrowStyle || "solid");
        if (isCppConn && finalStyle === "solid") {
          finalStyle = "elbow";
        }
        const arrow = {
          id: this.genId("arr"),
          x1: Math.round(it.x1),
          y1: Math.round(it.y1),
          x2: Math.round(it.x2),
          y2: Math.round(it.y2),
          colorId: it.colorId,
          style: finalStyle,
          width: 2.5
        };
        if (it.noHead || it.arrowStyle === "line") arrow.noHead = true;
        if (it.arrowStyle === "labeled") arrow.tailText = "";
        if (arrow.style === "elbow") {
          arrow.elbowAxis = it.elbowAxis || "h";
          arrow.elbowPos = 0.5;
        }
        if (it.startBind) arrow.startBind = it.startBind;
        if (it.endBind) arrow.endBind = it.endBind;
        this.normalizeCppArrowDirection?.(arrow);
        this.board.arrows.push(arrow);
        this.setSingleSelected("arrow", arrow.id);
        this.scheduleSave();
        this.syncSelectionDOMClasses();
        this.refreshCppFlowOutputs(true);
        if (arrow.style === "labeled") {
          setTimeout(() => this.beginArrowTailEdit(arrow.id), 25);
        }
      }
      return;
    }

    if (it.mode === "marquee-select") {
      this.hideMarqueeEl();
      if (!it.moved && !it.additive) {
        this.clearSelection();
      }
      this.syncSelectionDOMClasses();
      return;
    }

    if (it.mode === "scroll-node") {
      this._nodeScrollMap.set(it.nodeId, {
        top: it.contentEl.scrollTop,
        left: it.contentEl.scrollLeft
      });
      return;
    }

    if (it.mode === "move-selection") {
      this.setAlignGuidesHtml("");
      if (!it.moved && this.history.length) this.history.pop();
      this.scheduleSave();
      this.updateToolbarUI();
      return;
    }

    if (it.mode === "resize-node" || it.mode === "move-arrow-endpoint" || it.mode === "move-arrow-elbow" || it.mode === "move-arrow-waypoint" || it.mode === "move-arrow-curve" || it.mode === "move-arrow-curvepoint") {
      this.updateAnchorPreview(false, null);
      this.scheduleSave();
      if (it.mode === "move-arrow-endpoint") this.refreshCppFlowOutputs(true);
      this.updateToolbarUI();
    }
  },

  renderNodesAndSvg() {
    if (!this.board) return;
    const nodesHost = document.getElementById("board-nodes");
    const emptyHint = document.getElementById("board-empty-hint");
    if (!nodesHost) return;

    const isEmpty = !this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length;
    if (emptyHint) emptyHint.classList.toggle("hidden", !isEmpty);

    this.renderSvgLayer();

    const single = this.getSingleSelected();
    const handles = this.RESIZE_HANDLES;

    nodesHost.querySelectorAll("[data-node-id]").forEach(el => {
      const c = el.querySelector(".board-node-content");
      if (c && (c.scrollTop || c.scrollLeft)) {
        this._nodeScrollMap.set(el.dataset.nodeId, { top: c.scrollTop, left: c.scrollLeft });
      }
    });

    nodesHost.innerHTML = this.board.nodes.map(n => {
      const isSel = this.isItemSelected("node", n.id);
      const showHandles = single?.kind === "node" && single.id === n.id;
      const isEditing = this.editingNodeId === n.id;
      const pal = this.resolveNodePalette(n.color);
      const def = this.SHAPE_DEFS[n.type] || this.SHAPE_DEFS.rect;

      if (n.type === "cpp" || n.type.startsWith("cpp-")) {
        return this.renderCppNodeHTML(n, def, isSel, handles, showHandles);
      }

      if (n.type === "custom-shape") {
        return this.renderCustomShapeNodeHTML(n, isSel, handles, showHandles);
      }

      if (n.type === "spice-symbol") {
        const strokeCol = this.isDarkMode() ? "#e2e8f0" : "#0f172a";
        return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none; color:${strokeCol};"
            class="board-node ${isSel ? "is-selected" : ""}">
            <svg class="w-full h-full overflow-visible pointer-events-none select-none" viewBox="${escapeHtml(n.viewBox || "-50 -50 100 100")}" preserveAspectRatio="xMidYMid meet">
              <g transform="rotate(${Number(n.rot) || 0}) scale(${n.flipX ? -1 : 1},${n.flipY ? -1 : 1})">
                ${n.svgBody || ""}
              </g>
            </svg>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }


      if (n.type === "model3d") {
        return this.renderModel3dNodeHTML(n, isSel, handles, showHandles);
      }

      if (n.type === "image") {
        const imgSrc = this.assetCache.get(n.assetId);
        const imgHtml = imgSrc
          ? `<img src="${imgSrc}" alt="${escapeHtml(n.alt || 'Imagem')}" draggable="false" class="w-full h-full object-contain pointer-events-none select-none rounded-lg" />`
          : `<div class="w-full h-full flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500">Carregando imagem...</div>`;
        return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border-radius:10px;"
            class="board-node ${isSel ? "is-selected" : ""}">
            <div class="w-full h-full overflow-hidden rounded-lg">${imgHtml}</div>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }

      const hasText = !!(n.text && n.text.trim());
      const isMdNode = n.type === "text";
      const renderedContent = hasText
        ? (isMdNode ? renderMarkdownRichText(n.text) : renderRichText(n.text, false))
        : (def.placeholder ? `<span class="opacity-45 italic text-xs">${escapeHtml(def.placeholder)}</span>` : "");

      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(n);
      const effectiveBg = noFill ? "transparent" : this.applyAlphaToCssColor(pal.bg, fillOpacity);
      const borderCss = noBorder ? "none" : `2px ${dashedBorder ? "dashed" : "solid"} ${pal.border}`;
      const svgFill = noFill ? "none" : pal.bg;
      const svgFillOpAttr = (!noFill && fillOpacity < 1) ? ` fill-opacity="${fillOpacity.toFixed(2)}"` : "";
      const svgStroke = noBorder ? "none" : pal.border;
      const svgDashAttr = (!noBorder && dashedBorder) ? ' stroke-dasharray="6 4"' : "";

      let shapeStyles = `background:${effectiveBg}; border:${borderCss}; color:${pal.text}; border-radius:14px;`;
      let shapeBgSvg = "";
      let contentPadding = "p-3";

      if (n.type === "postit") {
        shapeStyles = `background:${pal.bg}; border:1.5px solid ${pal.border}; color:${pal.text}; border-radius:6px; box-shadow:0 8px 20px rgba(15,23,42,0.14);`;
      } else if (n.type === "text") {
        const isNeutral = n.color === "neutral";
        shapeStyles = `background:${isNeutral ? "transparent" : pal.bg}; border:${isNeutral ? "none" : `1.5px solid ${pal.border}`}; color:${pal.text}; border-radius:10px;`;
      } else if (n.type === "ellipse") {
        shapeStyles = `background:${effectiveBg}; border:${borderCss}; color:${pal.text}; border-radius:9999px;`;
        contentPadding = "p-5 flex items-center justify-center text-center";
      } else if (n.type === "pill") {
        shapeStyles = `background:${effectiveBg}; border:${borderCss}; color:${pal.text}; border-radius:9999px;`;
        contentPadding = "px-6 py-3 flex items-center justify-center text-center";
      } else if (n.type === "diamond") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "p-7 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="50,2 98,50 50,98 2,50" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "parallelogram") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-7 py-3 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="16,2 98,2 84,98 2,98" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "document") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-4 pt-3 pb-6 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path data-shape-svg-el="1" d="M2,2 H98 V82 Q74,97 50,85 T2,88 Z" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "database") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-4 pt-9 pb-5 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path data-shape-svg-el="1" d="M2,16 A48,14 0 0,1 98,16 V84 A48,14 0 0,1 2,84 Z" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            <ellipse data-shape-svg-el="1" cx="50" cy="16" rx="48" ry="14" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "hexagon") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-7 py-3 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="14,2 86,2 98,50 86,98 14,98 2,50" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          </svg>`;
      }

      if (n.type === "spice-circuit") {
        const metrics = n.summaryMetrics && typeof n.summaryMetrics === "object"
          ? Object.entries(n.summaryMetrics).slice(0, 4).map(([k, v]) => `<span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-200">${escapeHtml(k)}: ${escapeHtml(String(v))}</span>`).join("")
          : "";
        const thumb = n.thumbnailSvg
          ? n.thumbnailSvg
          : `<div class="text-[11px] text-slate-400 dark:text-slate-500">Circuito SPICE</div>`;
        return `
          <div data-node-id="${n.id}"
            ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
            title="Duplo clique para abrir no SPICE Studio"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; ${shapeStyles}"
            class="board-node flex flex-col overflow-hidden cursor-pointer ${isSel ? "is-selected" : ""}">
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-slate-200/80 dark:border-slate-700/80 shrink-0">
              <span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-bold tracking-wider uppercase">SPICE</span>
              <span class="text-xs font-semibold truncate flex-1">${escapeHtml(n.title || "Circuito SPICE")}</span>
            </div>
            <div class="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden bg-white/60 dark:bg-slate-900/40">${thumb}</div>
            ${metrics ? `<div class="flex flex-wrap gap-1 px-2 py-1.5 border-t border-slate-200/80 dark:border-slate-700/80 shrink-0">${metrics}</div>` : ""}
          </div>`;
      }

      const { align, valign, fontSize } = this.getNodeTextProps(n);
      const justifyMap = { top: "flex-start", middle: "center", bottom: "flex-end" };
      const mt = valign === "middle" || valign === "bottom" ? "auto" : "0";
      const mb = valign === "middle" || valign === "top" ? "auto" : "0";

      if (n.type === "text" && n.spiceLabel && !isEditing) {
        const isVal = n.spiceLabel === "value";
        const dark = this.isDarkMode();
        const txtCol = isVal ? (dark ? "#cbd5e1" : "#475569") : (dark ? "#f8fafc" : "#0f172a");
        const fw = isVal ? "500" : "700";
        const ff = isVal ? "ui-monospace,SFMono-Regular,Menlo,monospace" : "inherit";
        return `
          <div data-node-id="${n.id}"
            ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none; overflow:visible;"
            class="board-node ${isSel ? "is-selected" : ""}">
            <div style="width:100%; height:100%; display:flex; align-items:center; justify-content:${align === "center" ? "center" : (align === "right" ? "flex-end" : "flex-start")}; padding:0 2px; font-size:${fontSize}px; font-weight:${fw}; font-family:${ff}; line-height:1.15; color:${txtCol}; white-space:nowrap; overflow:visible; pointer-events:none; user-select:none;">${escapeHtml(n.text || "")}</div>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }
      const useInlineSplit = isEditing && isMdNode && this.editingSplitView;
      const isSplitVert = this.splitOrientation === "vertical";
      const splitRatio = Math.min(80, Math.max(20, Number(this.splitRatio) || 50));
      const editW = useInlineSplit ? (isSplitVert ? Math.max(n.w, 340) : Math.max(n.w, 520)) : n.w;
      const editH = useInlineSplit ? (isSplitVert ? Math.max(n.h, 340) : Math.max(n.h, 240)) : n.h;
      const draftVal = (isEditing && this._editingDraftId === n.id && typeof this._editingDraftText === "string")
        ? this._editingDraftText
        : (n.text || "");

      return `
        <div data-node-id="${n.id}"
          ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
          style="left:${n.x}px; top:${n.y}px; width:${editW}px; height:${editH}px; ${isEditing ? 'z-index:20;' : ''} ${shapeStyles}"
          class="board-node ${isSel ? "is-selected" : ""}">
          ${shapeBgSvg}
          ${isEditing ? `
            <div class="relative z-10 w-full h-full flex flex-col p-2 gap-1.5" data-node-editor-controls="1">
              <div id="board-node-split-container-${n.id}" class="flex-1 min-h-0 flex ${useInlineSplit ? (isSplitVert ? 'flex-col' : 'flex-row') : 'flex-col'}">
                <div ${useInlineSplit ? `id="board-node-editor-pane-${n.id}" style="${this.splitPreviewOnly ? 'display:none;' : (isSplitVert ? `height:${splitRatio}%; width:100%;` : `width:${splitRatio}%; height:100%;`)} flex:0 0 auto;"` : ''} class="${useInlineSplit ? 'min-w-0 min-h-0 flex flex-col shrink-0' : 'flex-1 min-w-0 min-h-0 flex flex-col'}">
                  <textarea id="board-node-textarea-${n.id}" data-typing-rise="1" data-typing-syntax="1" data-typing-md="${isMdNode ? "1" : "0"}"
                    onkeydown="BoardEditor.onEditorKeyDown(event, '${n.id}')"
                    oninput="BoardEditor.onInlineMdInput('${n.id}', this.value)"
                    placeholder="${isMdNode ? "Escreva em Markdown (.md) ou LaTeX ($...$ / $$...$$)" : "Escreva texto ou LaTeX ($...$ / $$...$$)"}"
                    class="w-full flex-1 min-h-0 resize-none rounded-lg ${useInlineSplit ? 'bg-white/85 dark:bg-slate-950 board-split-deep' : 'bg-white/85 dark:bg-slate-900/85'} text-slate-900 dark:text-slate-100 p-2 text-xs leading-relaxed border border-brand-400 focus:outline-none">${escapeHtml(draftVal)}</textarea>
                </div>
                ${useInlineSplit ? `
                  <div id="board-node-split-resizer-${n.id}" data-board-split-resizer="inline" data-node-id="${n.id}" style="touch-action:none; ${this.splitPreviewOnly ? 'display:none;' : ''}"
                    title="Arraste para redimensionar (duplo clique para 50/50)"
                    class="board-split-resizer shrink-0 flex items-center justify-center relative z-20 select-none ${isSplitVert ? 'w-full h-2 cursor-row-resize my-1' : 'h-full w-2 cursor-col-resize mx-1'}">
                    <button type="button" onpointerdown="event.stopPropagation();" onclick="event.stopPropagation(); BoardEditor.toggleSplitOrientation();"
                      title="${isSplitVert ? 'Split View: Lado a lado' : 'Split View: Cima e baixo'}"
                      aria-label="Alternar orientação do Split View"
                      class="p-1 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 hover:border-brand-400 shadow-sm transition relative z-30">
                      <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                      </svg>
                    </button>
                  </div>
                  <div data-md-preview-scroll="1" class="relative flex-1 min-w-0 min-h-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950 board-split-deep p-2 overflow-y-auto">
                    ${this.splitPreviewOnly ? `
                      <div class="flex justify-start mb-1">
                        <button type="button" onclick="BoardEditor.restoreSplitEditor('${n.id}')" title="Mostrar editor Markdown" aria-label="Mostrar editor Markdown"
                          class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition">
                          <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                      </div>
                    ` : ""}
                    <div id="board-node-md-preview-${n.id}" ondblclick="event.stopPropagation(); BoardEditor.jumpToPreviewWordInEditor(event, '${n.id}')" class="board-node-content board-md text-xs leading-relaxed"></div>
                  </div>
                ` : ""}
              </div>
              <div class="flex items-center justify-between gap-1 shrink-0">
                <span class="text-[10px] opacity-75 font-mono">${isMdNode ? "MD • $LaTeX$" : "$LaTeX$"}</span>
                <div class="flex items-center gap-1">
                  ${isMdNode ? `
                    <button type="button" onclick="BoardEditor.toggleInlineSplit('${n.id}')" title="Split View (Markdown ao vivo)" aria-label="Split View"
                      class="p-1 rounded-md border transition ${this.editingSplitView ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>
                    </button>
                    ${this.editingSplitView ? `
                      <button type="button" onclick="BoardEditor.toggleSplitOrientation()" title="${isSplitVert ? 'Split View: Lado a lado' : 'Split View: Cima e baixo'}" aria-label="Alternar orientação do Split View"
                        class="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition">
                        ${isSplitVert
                ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
                : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`}
                      </button>
                      <button type="button" onclick="BoardEditor.toggleSplitScrollSync()" title="${this.splitScrollSync ? 'Rolagem sincronizada: Ligada' : 'Sincronizar rolagem no Split View'}" aria-label="Sincronizar rolagem no Split View" aria-pressed="${this.splitScrollSync ? 'true' : 'false'}"
                        class="p-1 rounded-md border transition ${this.splitScrollSync ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
                      </button>
                    ` : ""}
                    <button type="button" onclick="BoardEditor.openNodeFullscreen('${n.id}')" title="Editar em tela cheia" aria-label="Editar em tela cheia"
                      class="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/></svg>
                    </button>
                  ` : ""}
                  <button type="button" onclick="BoardEditor.commitNodeEdit('${n.id}')"
                    class="px-2 py-0.5 rounded-md bg-brand-600 text-white text-[11px] font-semibold">Concluir</button>
                </div>
              </div>
            </div>
          ` : `
            <div class="relative z-10 board-node-content ${contentPadding} leading-relaxed"
              style="display:flex; flex-direction:column; justify-content:${justifyMap[valign] || "flex-start"}; text-align:${align}; font-size:${fontSize}px;${(n.type === "ellipse" || n.type === "diamond" || n.type === "rect") ? " overflow:hidden;" : ""}">
              <div class="w-full${hasText && isMdNode ? " board-md" : ""}" style="margin-top:${mt}; margin-bottom:${mb};">${renderedContent}</div>
            </div>
          `}
          ${showHandles && !isEditing ? handles.map(h => `
            <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
          `).join("") : ""}
        </div>
      `;
    }).join("");
    this.mountModel3dViewers?.(nodesHost);

    if (this.editingNodeId && !this.editingFullscreen) {
      const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        if (typeof initTypingRiseMirrors === "function") {
          initTypingRiseMirrors(ta.parentElement);
        }
      }
      const pv = document.getElementById(`board-node-md-preview-${this.editingNodeId}`);
      if (pv && ta && typeof renderMarkdownRichText === "function") {
        pv.innerHTML = renderMarkdownRichText(ta.value);
      }
    }

    this._nodeScrollMap.forEach((pos, id) => {
      const c = nodesHost.querySelector(`[data-node-id="${id}"] .board-node-content`);
      if (c) {
        c.scrollTop = pos.top;
        c.scrollLeft = pos.left;
      }
    });

    if (typeof initTypingRiseMirrors === "function") {
      nodesHost.querySelectorAll("[data-cpp-node-editor]").forEach(el => {
        initTypingRiseMirrors(el.parentElement);
      });
    }

    this.syncCppPortConnectionDots();
    this.renderCppFloatingOutputWindows();
    this.applyCppAutoScrollDOM?.();
    this.renderContextBar();
    this.renderCppGroupBreadcrumb?.();
    if (this._customShapeDraft) {
      this.renderCustomShapeDraftUI?.();
      this.checkCustomShapeBounds?.();
    }
  },

  findFreePlacementForBox(boxW, boxH, margin = 48) {
    const vp = this.board?.viewport || { panX: 120, panY: 80, zoom: 1 };
    const z = vp.zoom || 1;
    const defaultCorner = {
      x: Math.round((80 - vp.panX) / z),
      y: Math.round((80 - vp.panY) / z)
    };
    if (!this.board) return defaultCorner;

    const existingBoxes = [];
    const pushBox = (kind, item) => {
      const b = this.getElementBox(kind, item);
      if (b && Number.isFinite(b.minX) && Number.isFinite(b.minY) && Number.isFinite(b.maxX) && Number.isFinite(b.maxY)) {
        existingBoxes.push(b);
      }
    };
    for (const n of (this.board.nodes || [])) pushBox("node", n);
    for (const a of (this.board.arrows || [])) pushBox("arrow", a);
    for (const s of (this.board.strokes || [])) pushBox("stroke", s);
    for (const c of (this.board.cadShapes || [])) pushBox("cad", c);

    if (!existingBoxes.length) {
      return defaultCorner;
    }

    const overlaps = (x, y, w, h, b, pad) => (
      x - pad < b.maxX &&
      x + w + pad > b.minX &&
      y - pad < b.maxY &&
      y + h + pad > b.minY
    );
    const isBoxFree = (x, y, w, h, pad) => !existingBoxes.some(b => overlaps(x, y, w, h, b, pad));

    let allMinX = Infinity, allMinY = Infinity, allMaxX = -Infinity, allMaxY = -Infinity;
    for (const b of existingBoxes) {
      if (b.minX < allMinX) allMinX = b.minX;
      if (b.minY < allMinY) allMinY = b.minY;
      if (b.maxX > allMaxX) allMaxX = b.maxX;
      if (b.maxY > allMaxY) allMaxY = b.maxY;
    }
    const allCx = (allMinX + allMaxX) / 2;
    const allCy = (allMinY + allMaxY) / 2;

    const primaryCandidates = [
      { x: allMaxX + margin, y: allMinY },
      { x: allMinX, y: allMaxY + margin },
      { x: allMinX - boxW - margin, y: allMinY },
      { x: allMinX, y: allMinY - boxH - margin }
    ];
    for (const cand of primaryCandidates) {
      const cx = Math.round(cand.x);
      const cy = Math.round(cand.y);
      if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
    }

    const nearCandidates = [];
    for (const b of existingBoxes) {
      nearCandidates.push(
        { x: b.maxX + margin, y: b.minY },
        { x: b.minX, y: b.maxY + margin },
        { x: b.minX - boxW - margin, y: b.minY },
        { x: b.minX, y: b.minY - boxH - margin }
      );
    }
    nearCandidates.sort((a, b) => {
      const da = Math.hypot((a.x + boxW / 2) - allCx, (a.y + boxH / 2) - allCy);
      const db = Math.hypot((b.x + boxW / 2) - allCx, (b.y + boxH / 2) - allCy);
      return da - db;
    });
    for (const cand of nearCandidates) {
      const cx = Math.round(cand.x);
      const cy = Math.round(cand.y);
      if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
    }

    const step = Math.max(48, Math.round(Math.min(boxW, boxH) / 2));
    for (let ring = 1; ring <= 12; ring++) {
      const r = ring * step + margin;
      const ringCandidates = [
        { x: allMaxX + r, y: allCy - boxH / 2 },
        { x: allCx - boxW / 2, y: allMaxY + r },
        { x: allMinX - boxW - r, y: allCy - boxH / 2 },
        { x: allCx - boxW / 2, y: allMinY - boxH - r },
        { x: allMaxX + r, y: allMinY - boxH / 2 },
        { x: allMaxX + r, y: allMaxY - boxH / 2 },
        { x: allMinX - boxW - r, y: allMinY - boxH / 2 },
        { x: allMinX - boxW - r, y: allMaxY - boxH / 2 }
      ];
      for (const cand of ringCandidates) {
        const cx = Math.round(cand.x);
        const cy = Math.round(cand.y);
        if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
      }
    }

    return { x: Math.round(allMaxX + margin), y: Math.round(allMinY) };
  },

  addSpiceSchematicDrawing(schematicData, opts = {}) {
    if (!this.board) {
      const id = this.getBoardId();
      this.board = APP.boardMemory[id] || this.createEmptyBoard(id);
      APP.boardMemory[id] = this.board;
    }
    const S = window.SpiceSymbols;
    const components = Array.isArray(schematicData?.components) ? schematicData.components : [];
    const wires = Array.isArray(schematicData?.wires) ? schematicData.wires : [];
    if (!components.length && !wires.length) return null;

    const preparedComps = [];
    const preparedLabels = [];
    const ptCount = new Map();
    const bumpPt = (x, y) => {
      const k = `${Math.round(x)},${Math.round(y)}`;
      ptCount.set(k, (ptCount.get(k) || 0) + 1);
    };

    let srcMinX = Infinity, srcMinY = Infinity, srcMaxX = -Infinity, srcMaxY = -Infinity;
    const expandBounds = (minX, minY, maxX, maxY) => {
      if (minX < srcMinX) srcMinX = minX;
      if (minY < srcMinY) srcMinY = minY;
      if (maxX > srcMaxX) srcMaxX = maxX;
      if (maxY > srcMaxY) srcMaxY = maxY;
    };

    for (const w of wires) {
      const pts = Array.isArray(w.points) ? w.points : [];
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = pts[i];
        expandBounds(px - 2, py - 2, px + 2, py + 2);
        if (i > 0) {
          bumpPt(pts[i - 1][0], pts[i - 1][1]);
          bumpPt(px, py);
        }
      }
    }

    for (const c of components) {
      const sym = S?.getSymbol?.(c.kind);
      if (!sym) continue;
      const pinsWorld = S.getPinsWorld(c);
      let lMinX = -24, lMinY = -24, lMaxX = 24, lMaxY = 24;
      for (const p of pinsWorld) {
        bumpPt(p.x, p.y);
        const rx = p.x - c.x;
        const ry = p.y - c.y;
        if (rx - 6 < lMinX) lMinX = rx - 6;
        if (ry - 6 < lMinY) lMinY = ry - 6;
        if (rx + 6 > lMaxX) lMaxX = rx + 6;
        if (ry + 6 > lMaxY) lMaxY = ry + 6;
      }
      const vbW = Math.max(24, Math.round(lMaxX - lMinX));
      const vbH = Math.max(24, Math.round(lMaxY - lMinY));
      const wx = c.x + lMinX;
      const wy = c.y + lMinY;
      expandBounds(wx, wy, wx + vbW, wy + vbH);
      preparedComps.push({ c, sym, lMinX, lMinY, vbW, vbH, wx, wy });

      const lo = S.getLabelOffset ? S.getLabelOffset(c) : { x: 24, y: -4, anchor: "start" };
      const topText = c.kind === "ground" ? "" : (c.kind === "net_label" ? (c.name || "NET") : c.id);
      const valText = (c.kind === "net_label" || c.kind === "ground") ? "" : (c.value || c.model || c.subckt || "");

      if (topText && !c.hideName) {
        const pos = c.labelOffset
          ? { x: c.labelOffset.x, y: c.labelOffset.y, anchor: "middle" }
          : { x: lo.x, y: lo.y - 6, anchor: lo.anchor };
        const str = String(topText);
        const tw = Math.max(28, Math.ceil(str.length * 7.2 + 8));
        const th = 16;
        const lx = Math.round(c.x + pos.x - (pos.anchor === "middle" ? tw / 2 : 0));
        const ly = Math.round(c.y + pos.y - th / 2);
        expandBounds(lx, ly, lx + tw, ly + th);
        preparedLabels.push({ x: lx, y: ly, w: tw, h: th, text: str, anchor: pos.anchor, spiceLabel: "name", fontSize: 11 });
      }
      if (valText && !c.hideValue) {
        const pos = c.valueOffset
          ? { x: c.valueOffset.x, y: c.valueOffset.y, anchor: "middle" }
          : { x: lo.x, y: lo.y + 10, anchor: lo.anchor };
        const str = String(valText);
        const tw = Math.max(28, Math.ceil(str.length * 6.8 + 8));
        const th = 16;
        const lx = Math.round(c.x + pos.x - (pos.anchor === "middle" ? tw / 2 : 0));
        const ly = Math.round(c.y + pos.y - th / 2);
        expandBounds(lx, ly, lx + tw, ly + th);
        preparedLabels.push({ x: lx, y: ly, w: tw, h: th, text: str, anchor: pos.anchor, spiceLabel: "value", fontSize: 10.5 });
      }
    }

    if (!Number.isFinite(srcMinX)) return null;
    const totalW = Math.max(40, Math.round(srcMaxX - srcMinX));
    const totalH = Math.max(40, Math.round(srcMaxY - srcMinY));
    const dest = this.findFreePlacementForBox(totalW, totalH, 48);
    const dx = Math.round(dest.x - srcMinX);
    const dy = Math.round(dest.y - srcMinY);

    this.pushHistory?.();
    const groupId = this.genId("grp");
    const createdRefs = [];
    const cadShapes = this.ensureBoardCadShapes();

    for (const w of wires) {
      const pts = Array.isArray(w.points) ? w.points : [];
      if (pts.length < 2) continue;
      const id = this.genId("cad");
      cadShapes.push({
        id,
        cadKind: "polyline",
        groupId,
        points: pts.map(([px, py]) => [Math.round(px + dx), Math.round(py + dy)]),
        closed: false,
        colorId: "ink",
        width: 2
      });
      createdRefs.push({ kind: "cad", id });
    }

    for (const [k, n] of ptCount.entries()) {
      if (n < 3) continue;
      const [jx, jy] = k.split(",").map(Number);
      const id = this.genId("cad");
      cadShapes.push({
        id,
        cadKind: "circle",
        groupId,
        cx: Math.round(jx + dx),
        cy: Math.round(jy + dy),
        r: 3.2,
        colorId: "ink",
        width: 3
      });
      createdRefs.push({ kind: "cad", id });
    }

    for (const item of preparedComps) {
      const id = this.genId("node");
      this.board.nodes.push({
        id,
        type: "spice-symbol",
        groupId,
        x: Math.round(item.wx + dx),
        y: Math.round(item.wy + dy),
        w: item.vbW,
        h: item.vbH,
        viewBox: `${item.lMinX} ${item.lMinY} ${item.vbW} ${item.vbH}`,
        svgBody: item.sym.svgBody,
        rot: item.c.rot || 0,
        flipX: !!item.c.flipX,
        flipY: !!item.c.flipY,
        compKind: item.c.kind,
        color: "neutral"
      });
      createdRefs.push({ kind: "node", id });
    }

    for (const lbl of preparedLabels) {
      const id = this.genId("node");
      this.board.nodes.push({
        id,
        type: "text",
        spiceLabel: lbl.spiceLabel,
        groupId,
        x: Math.round(lbl.x + dx),
        y: Math.round(lbl.y + dy),
        w: lbl.w,
        h: lbl.h,
        text: lbl.text,
        color: "neutral",
        fontSize: lbl.fontSize,
        textAlign: lbl.anchor === "middle" ? "center" : "left",
        textValign: "middle"
      });
      createdRefs.push({ kind: "node", id });
    }

    this.selectedItems = createdRefs;

    const vpEl = document.getElementById("board-viewport");
    const vw = vpEl?.clientWidth || window.innerWidth || 1200;
    const vh = vpEl?.clientHeight || window.innerHeight || 720;
    const vp = this.board.viewport || (this.board.viewport = { panX: 120, panY: 80, zoom: 1 });
    const z = vp.zoom || 1;
    const screenMinX = dest.x * z + vp.panX;
    const screenMinY = dest.y * z + vp.panY;
    const screenMaxX = (dest.x + totalW) * z + vp.panX;
    const screenMaxY = (dest.y + totalH) * z + vp.panY;
    if (screenMinX < 20 || screenMinY < 20 || screenMaxX > vw - 20 || screenMaxY > vh - 20) {
      vp.panX = Math.round(vw / 2 - (dest.x + totalW / 2) * z);
      vp.panY = Math.round(vh / 2 - (dest.y + totalH / 2) * z);
    }

    this.scheduleSave?.();
    if (document.getElementById("board-nodes")) {
      this.renderNodesAndSvg();
    }
    return { groupId, count: createdRefs.length, box: { x: dest.x, y: dest.y, w: totalW, h: totalH } };
  },

  addSpiceCircuitNode(opts = {}) {
    if (!this.board) return null;
    this.pushHistory?.();
    const id = "n_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    const view = this.getViewportCenterWorld?.() || { x: 200, y: 200 };
    const node = {
      id,
      type: "spice-circuit",
      x: Math.round(view.x - 140),
      y: Math.round(view.y - 95),
      w: 280,
      h: 190,
      circuitId: opts.circuitId || "",
      title: opts.title || "Circuito SPICE",
      thumbnailSvg: opts.thumbnailSvg || "",
      summaryMetrics: opts.summaryMetrics && typeof opts.summaryMetrics === "object" ? opts.summaryMetrics : {},
      color: opts.color || "amber"
    };
    this.board.nodes.push(node);
    this.setSingleSelected("node", id);
    this.scheduleSave?.();
    this.renderNodesAndSvg();
    return node;
  },

  beginNodeEdit(nodeId, force = false) {
    if (!force && Date.now() < (this._suppressNextNodeDblClickUntil || 0)) return;
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (node?.type === "cpp-group") {
      this.enterCppGroup(node.id);
      return;
    }
    if (node?.type === "custom-shape") {
      if (Array.isArray(node.innerNodes) && node.innerNodes.length) {
        this.enterCppGroup(node.id);
      }
      return;
    }
    if (node?.type === "spice-circuit") {
      if (typeof switchTab === "function") switchTab("spice");
      if (node.circuitId) {
        if (window.SpiceStudio?.openCircuit) {
          window.SpiceStudio.openCircuit(node.circuitId);
        } else {
          window.__pendingSpiceCircuitId = node.circuitId;
        }
      }
      return;
    }
    if (!node || node.type === "spice-symbol" || node.type === "image" || node.type === "model3d" || node.type === "cpp" || node.type === "cpp-func" || node.type === "cpp-input" || node.type === "cpp-output" || node.type === "cpp-op" || node.type === "cpp-matrix" || node.type === "cpp-class" || node.type === "cpp-if" || node.type === "cpp-switch" || node.type === "cpp-for" || node.type === "cpp-while" || node.type === "cpp-do-while" || node.type === "cpp-global" || node.type === "cpp-random" || node.type === "cpp-cast" || node.type === "cpp-delay" || node.type === "cpp-struct" || node.type === "cpp-string" || node.type === "cpp-math" || node.type === "cpp-ternary" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter" || node.type === "cpp-vector" || node.type === "cpp-loop-iter" || node.type === "cpp-loop-ret" || node.type === "cpp-stdin" || node.type === "cpp-plot" || node.type === "cpp-csv") return;
    this.setSingleSelected("node", nodeId);
    this.editingNodeId = nodeId;
    this.editingFullscreen = false;
    this._editingDraftId = nodeId;
    this._editingDraftText = node.text || "";
    this.renderNodesAndSvg();
  },

  onInlineMdInput(nodeId, val) {
    this._editingDraftId = nodeId;
    this._editingDraftText = val;
    if (!this.editingSplitView) return;
    clearTimeout(this._mdPreviewTimer);
    if (this._mdPreviewIdleId && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(this._mdPreviewIdleId);
      this._mdPreviewIdleId = 0;
    }
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._mdPreviewTimer = setTimeout(() => {
      const renderPreview = () => {
        this._mdPreviewIdleId = 0;
        const pv = document.getElementById(`board-node-md-preview-${nodeId}`);
        if (pv && typeof renderMarkdownRichText === "function") {
          pv.innerHTML = renderMarkdownRichText(val);
        }
      };
      if (len > 15000 && typeof requestIdleCallback === "function") {
        this._mdPreviewIdleId = requestIdleCallback(renderPreview, { timeout: 600 });
      } else {
        renderPreview();
      }
    }, delay);
  },

  bindBoardSplitResizerOnce() {
    if (this._splitResizerBound) return;
    this._splitResizerBound = true;
    let dragState = null;

    document.addEventListener("pointerdown", (e) => {
      const resizer = e.target.closest?.("[data-board-split-resizer]");
      if (!resizer || e.target.closest("button")) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();
      const mode = resizer.dataset.boardSplitResizer;
      const nodeId = resizer.dataset.nodeId || "";
      const container = mode === "fullscreen"
        ? document.getElementById("board-md-fs-grid")
        : document.getElementById(`board-node-split-container-${nodeId}`);
      const pane = mode === "fullscreen"
        ? document.getElementById("board-md-fs-editor-pane")
        : document.getElementById(`board-node-editor-pane-${nodeId}`);
      if (!container || !pane) return;
      dragState = {
        pointerId: e.pointerId,
        mode,
        nodeId,
        container,
        pane,
        resizer,
        rect: container.getBoundingClientRect(),
        vertical: this.splitOrientation === "vertical",
        rafId: 0,
        pendingRatio: null,
        collapsedEditor: false
      };
      try { resizer.setPointerCapture(e.pointerId); } catch (_) { }
      document.body.classList.add("select-none");
    });

    document.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const rect = dragState.rect;
      if (!rect || !rect.width || !rect.height) return;
      const rawPct = dragState.vertical
        ? ((e.clientY - rect.top) / rect.height) * 100
        : ((e.clientX - rect.left) / rect.width) * 100;
      const shouldCollapse = rawPct < 10;
      dragState.collapsedEditor = shouldCollapse;
      const clamped = Math.min(80, Math.max(20, Math.round(rawPct * 10) / 10));
      if (!shouldCollapse) {
        this.splitRatio = clamped;
      }
      dragState.pendingRatio = shouldCollapse ? 0 : clamped;
      if (dragState.rafId) return;
      const st = dragState;
      st.rafId = requestAnimationFrame(() => {
        st.rafId = 0;
        if (st.pendingRatio == null) return;
        const pct = st.pendingRatio;
        if (pct === 0) {
          st.pane.style.width = "0px";
          st.pane.style.height = "0px";
          st.pane.style.overflow = "hidden";
        } else {
          st.pane.style.overflow = "";
          if (st.vertical) {
            st.pane.style.height = `${pct}%`;
            st.pane.style.width = "100%";
          } else {
            st.pane.style.width = `${pct}%`;
            st.pane.style.height = "100%";
          }
        }
      });
    });

    const finishDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      if (dragState.rafId) {
        cancelAnimationFrame(dragState.rafId);
        dragState.rafId = 0;
        if (dragState.pendingRatio != null) {
          if (dragState.pendingRatio === 0) {
            dragState.pane.style.width = "0px";
            dragState.pane.style.height = "0px";
            dragState.pane.style.overflow = "hidden";
          } else {
            dragState.pane.style.overflow = "";
            if (dragState.vertical) {
              dragState.pane.style.height = `${dragState.pendingRatio}%`;
              dragState.pane.style.width = "100%";
            } else {
              dragState.pane.style.width = `${dragState.pendingRatio}%`;
              dragState.pane.style.height = "100%";
            }
          }
        }
      }
      const { mode, nodeId, collapsedEditor } = dragState;
      dragState = null;
      document.body.classList.remove("select-none");
      localStorage.setItem("paperdash-board-split-ratio", String(Math.round(this.splitRatio)));
      if (collapsedEditor) {
        this.splitPreviewOnly = true;
        if (mode === "fullscreen") {
          this.syncFullscreenEditorUI();
        } else {
          this.renderNodesAndSvg();
          if (nodeId) this.updateInlineMdPreview(nodeId);
        }
        return;
      }
      const ta = mode === "fullscreen"
        ? document.getElementById("board-md-fs-textarea")
        : document.getElementById(`board-node-textarea-${nodeId}`);
      if (ta && typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(ta);
      }
    };

    document.addEventListener("pointerup", finishDrag);
    document.addEventListener("pointercancel", finishDrag);

    document.addEventListener("click", (e) => {
      const anchor = e.target.closest?.('#board-md-fs-preview a[href^="#"], [data-md-preview-scroll] a[href^="#"]');
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();
      this.scrollMdPreviewToHash(anchor);
    });

    document.addEventListener("scroll", (e) => {
      if (!this.splitScrollSync || this._isSyncingScroll) return;
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;

      if (this.editingFullscreen && this.fullscreenSplitView) {
        const fsTa = document.getElementById("board-md-fs-textarea");
        const previewWrap = document.getElementById("board-md-fs-preview-wrap");
        if (t === fsTa && previewWrap) {
          this._syncSplitScroll(fsTa, previewWrap);
        } else if (t === previewWrap && fsTa) {
          this._syncSplitScroll(previewWrap, fsTa);
        }
        return;
      }

      if (this.editingNodeId && this.editingSplitView) {
        const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
        const previewWrap = document.querySelector(`#board-node-split-container-${this.editingNodeId} [data-md-preview-scroll]`);
        if (t === ta && previewWrap) {
          this._syncSplitScroll(ta, previewWrap);
        } else if (t === previewWrap && ta) {
          this._syncSplitScroll(previewWrap, ta);
        }
      }
    }, true);

    document.addEventListener("dblclick", (e) => {
      const resizer = e.target.closest?.("[data-board-split-resizer]");
      if (!resizer || e.target.closest("button")) return;
      e.stopPropagation();
      this.splitRatio = 50;
      localStorage.setItem("paperdash-board-split-ratio", "50");
      if (this.editingFullscreen) {
        this.syncFullscreenEditorUI();
      } else if (this.editingNodeId) {
        const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
        if (ta) {
          this._editingDraftId = this.editingNodeId;
          this._editingDraftText = ta.value;
        }
        this.renderNodesAndSvg();
      }
    });
  },

  _syncSplitScroll(src, dst) {
    if (!src || !dst || this._isSyncingScroll) return;
    const srcMax = src.scrollHeight - src.clientHeight;
    const dstMax = dst.scrollHeight - dst.clientHeight;
    if (srcMax <= 0 || dstMax <= 0) return;
    this._isSyncingScroll = true;
    const ratio = Math.min(1, Math.max(0, src.scrollTop / srcMax));
    dst.scrollTop = ratio * dstMax;
    if (dst._typingRiseState?.mirror) {
      dst._typingRiseState.mirror.scrollTop = dst.scrollTop;
    }
    requestAnimationFrame(() => {
      this._isSyncingScroll = false;
    });
  },

  toggleSplitScrollSync() {
    if (this.editingNodeId && !this.editingFullscreen) {
      const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
      if (ta) {
        this._editingDraftId = this.editingNodeId;
        this._editingDraftText = ta.value;
      }
    }
    this.splitScrollSync = !this.splitScrollSync;
    localStorage.setItem("paperdash-board-split-scroll-sync", this.splitScrollSync ? "1" : "0");
    if (this.editingFullscreen) {
      this.syncFullscreenEditorUI();
      if (this.splitScrollSync && this.fullscreenSplitView) {
        const fsTa = document.getElementById("board-md-fs-textarea");
        const previewWrap = document.getElementById("board-md-fs-preview-wrap");
        if (fsTa && previewWrap) this._syncSplitScroll(fsTa, previewWrap);
      }
    } else if (this.editingNodeId) {
      this.renderNodesAndSvg();
      if (this.splitScrollSync && this.editingSplitView) {
        const nodeId = this.editingNodeId;
        requestAnimationFrame(() => {
          const ta = document.getElementById(`board-node-textarea-${nodeId}`);
          const previewWrap = document.querySelector(`#board-node-split-container-${nodeId} [data-md-preview-scroll]`);
          if (ta && previewWrap) this._syncSplitScroll(ta, previewWrap);
        });
      }
    }
  },

  toggleSplitOrientation() {
    if (this.editingNodeId && !this.editingFullscreen) {
      const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
      if (ta) {
        this._editingDraftId = this.editingNodeId;
        this._editingDraftText = ta.value;
      }
    }
    this.splitOrientation = this.splitOrientation === "vertical" ? "horizontal" : "vertical";
    localStorage.setItem("paperdash-board-split-orientation", this.splitOrientation);
    if (this.editingFullscreen) {
      this.syncFullscreenEditorUI();
      requestAnimationFrame(() => {
        const fsTa = document.getElementById("board-md-fs-textarea");
        if (fsTa && typeof syncTypingRiseGeometry === "function") {
          syncTypingRiseGeometry(fsTa);
        }
      });
    } else if (this.editingNodeId) {
      this.renderNodesAndSvg();
      if (this.splitScrollSync && this.editingSplitView) {
        const nodeId = this.editingNodeId;
        requestAnimationFrame(() => {
          const ta = document.getElementById(`board-node-textarea-${nodeId}`);
          const previewWrap = document.querySelector(`#board-node-split-container-${nodeId} [data-md-preview-scroll]`);
          if (ta && previewWrap) this._syncSplitScroll(ta, previewWrap);
        });
      }
    }
  },

  toggleInlineSplit(nodeId) {
    this.splitPreviewOnly = false;
    this.bindBoardSplitResizerOnce();
    const ta = document.getElementById(`board-node-textarea-${nodeId}`);
    if (ta) {
      this._editingDraftId = nodeId;
      this._editingDraftText = ta.value;
    }
    this.editingSplitView = !this.editingSplitView;
    this.renderNodesAndSvg();
  },

  openNodeFullscreen(nodeId) {
    this.bindBoardSplitResizerOnce();
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "text") return;
    const inlineTa = document.getElementById(`board-node-textarea-${nodeId}`);
    const draft = inlineTa ? inlineTa.value : (this._editingDraftId === nodeId && typeof this._editingDraftText === "string" ? this._editingDraftText : (node.text || ""));
    this._editingDraftId = nodeId;
    this._editingDraftText = draft;
    this.editingFullscreen = true;

    const overlay = document.getElementById("board-md-fullscreen-overlay");
    const fsTa = document.getElementById("board-md-fs-textarea");
    if (!overlay || !fsTa) return;

    fsTa.value = draft;
    overlay.classList.remove("hidden");
    this.syncFullscreenEditorUI();

    requestAnimationFrame(() => {
      if (typeof initTypingRiseMirrors === "function") {
        initTypingRiseMirrors(overlay);
      }
      if (typeof syncTypingRiseMirror === "function") {
        syncTypingRiseMirror(fsTa, true);
      }
      fsTa.focus();
      fsTa.setSelectionRange(fsTa.value.length, fsTa.value.length);
    });
  },

  jumpToPreviewWordInEditor(e, inlineNodeId = null) {
    const isFs = !inlineNodeId && this.editingFullscreen;
    const previewEl = isFs
      ? document.getElementById("board-md-fs-preview")
      : document.getElementById(`board-node-md-preview-${inlineNodeId || this.editingNodeId}`);
    if (!previewEl) return;

    const sel = window.getSelection();
    let rawWord = (sel ? sel.toString() : "").trim();
    let anchorNode = sel?.anchorNode || null;
    let anchorOffset = sel?.anchorOffset ?? 0;

    if (!rawWord && typeof document.caretRangeFromPoint === "function") {
      const range = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (range && range.startContainer?.nodeType === 3) {
        anchorNode = range.startContainer;
        anchorOffset = range.startOffset;
        const txt = anchorNode.textContent || "";
        let s = anchorOffset;
        let en = anchorOffset;
        while (s > 0 && /[\p{L}\p{N}_-]/u.test(txt[s - 1])) s--;
        while (en < txt.length && /[\p{L}\p{N}_-]/u.test(txt[en])) en++;
        rawWord = txt.slice(s, en).trim();
      }
    }

    const word = rawWord.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, "").trim();
    if (!word) return;

    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let wordRe;
    try {
      wordRe = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "giu");
    } catch (_) {
      wordRe = new RegExp(escaped, "gi");
    }

    let occIndex = 0;
    if (anchorNode && previewEl.contains(anchorNode)) {
      const walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT);
      let cur;
      let textBefore = "";
      while ((cur = walker.nextNode())) {
        if (cur.parentElement?.closest(".katex-mathml")) continue;
        if (cur === anchorNode) {
          textBefore += (cur.textContent || "").slice(0, anchorOffset);
          break;
        }
        textBefore += (cur.textContent || "") + " ";
      }
      const prevMatches = textBefore.match(wordRe);
      if (prevMatches) occIndex = prevMatches.length;
    }

    if (this.splitPreviewOnly) {
      this.restoreSplitEditor(inlineNodeId);
    }

    const ta = isFs
      ? document.getElementById("board-md-fs-textarea")
      : document.getElementById(`board-node-textarea-${inlineNodeId || this.editingNodeId}`);
    if (!ta) return;

    const md = ta.value || "";
    const allMatches = [];
    let m;
    wordRe.lastIndex = 0;
    while ((m = wordRe.exec(md)) !== null) {
      allMatches.push({ start: m.index, end: m.index + m[0].length });
      if (m[0].length === 0) wordRe.lastIndex++;
    }
    if (!allMatches.length) {
      const plainRe = new RegExp(escaped, "gi");
      while ((m = plainRe.exec(md)) !== null) {
        allMatches.push({ start: m.index, end: m.index + m[0].length });
      }
    }
    if (!allMatches.length) {
      showToast(`Palavra "${word}" não encontrada no texto Markdown.`, "info");
      return;
    }

    const target = allMatches[Math.min(occIndex, allMatches.length - 1)];

    // Mede posição vertical exata da palavra no textarea considerando quebra de linha
    const cs = window.getComputedStyle(ta);
    const probe = document.createElement("div");
    probe.style.cssText = `position:fixed; left:-99999px; top:0; visibility:hidden; white-space:pre-wrap; word-wrap:break-word; box-sizing:border-box; width:${ta.clientWidth}px; font:${cs.font}; letter-spacing:${cs.letterSpacing}; line-height:${cs.lineHeight}; padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};`;
    probe.textContent = md.slice(0, target.start);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    probe.appendChild(marker);
    document.body.appendChild(probe);
    const targetTop = marker.offsetTop;
    probe.remove();

    ta.focus();
    ta.setSelectionRange(target.start, target.end);
    ta.scrollTop = Math.max(0, targetTop - ta.clientHeight * 0.42);
    if (typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(ta, false);
    }
  },

  restoreSplitEditor(inlineNodeId = null) {
    this.splitPreviewOnly = false;
    if (!Number.isFinite(this.splitRatio) || this.splitRatio < 20) {
      this.splitRatio = 50;
      localStorage.setItem("paperdash-board-split-ratio", "50");
    }
    if (this.editingFullscreen) {
      this.syncFullscreenEditorUI();
      const ta = document.getElementById("board-md-fs-textarea");
      if (ta) {
        ta.focus();
        if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
      }
    } else {
      const nid = inlineNodeId || this.editingNodeId;
      this.renderNodesAndSvg();
      if (nid) {
        this.updateInlineMdPreview(nid);
        const ta = document.getElementById(`board-node-textarea-${nid}`);
        if (ta) {
          ta.focus();
          if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
        }
      }
    }
  },

  syncFullscreenEditorUI() {
    const grid = document.getElementById("board-md-fs-grid");
    const editorPane = document.getElementById("board-md-fs-editor-pane");
    const resizer = document.getElementById("board-md-fs-resizer");
    const previewWrap = document.getElementById("board-md-fs-preview-wrap");
    const showEditorBar = document.getElementById("board-md-fs-show-editor-bar");
    const previewEl = document.getElementById("board-md-fs-preview");
    const splitBtn = document.getElementById("board-md-fs-split-btn");
    const orientBtn = document.getElementById("board-md-fs-orient-btn");
    const scrollSyncBtn = document.getElementById("board-md-fs-scroll-sync-btn");
    const fsTa = document.getElementById("board-md-fs-textarea");
    const isSplit = !!this.fullscreenSplitView;
    const isPreviewOnly = isSplit && !!this.splitPreviewOnly;
    const isVertical = this.splitOrientation === "vertical";
    const ratio = Math.min(80, Math.max(20, Number(this.splitRatio) || 50));

    if (grid) {
      grid.className = `flex-1 min-h-0 p-3 sm:p-4 flex ${isSplit && !isVertical ? "flex-row" : "flex-col"} overflow-hidden`;
    }
    if (editorPane) {
      if (isPreviewOnly) {
        editorPane.style.display = "none";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.overflow = "";
      } else if (!isSplit) {
        editorPane.style.display = "flex";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.overflow = "";
        editorPane.style.flex = "1 1 0%";
      } else {
        editorPane.style.display = "flex";
        editorPane.style.overflow = "";
        editorPane.style.flex = "0 0 auto";
        if (isVertical) {
          editorPane.style.width = "100%";
          editorPane.style.height = `${ratio}%`;
        } else {
          editorPane.style.height = "100%";
          editorPane.style.width = `${ratio}%`;
        }
      }
    }
    if (resizer) {
      if (!isSplit || isPreviewOnly) {
        resizer.style.display = "none";
        resizer.className = "hidden board-split-resizer shrink-0 items-center justify-center relative z-20 select-none";
      } else {
        resizer.style.display = "flex";
        resizer.className = `board-split-resizer shrink-0 flex items-center justify-center relative z-20 select-none ${isVertical ? "w-full h-2 cursor-row-resize my-1" : "h-full w-2 cursor-col-resize mx-1"}`;
      }
    }
    if (showEditorBar) {
      showEditorBar.classList.toggle("hidden", !isPreviewOnly);
    }
    if (previewWrap) {
      previewWrap.classList.toggle("hidden", !isSplit);
      previewWrap.style.flex = "1 1 0%";
    }
    if (orientBtn) {
      orientBtn.classList.toggle("hidden", !isSplit);
      orientBtn.title = isVertical ? "Split View: Lado a lado" : "Split View: Cima e baixo";
      orientBtn.innerHTML = isVertical
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`;
    }
    if (scrollSyncBtn) {
      scrollSyncBtn.className = `${isSplit ? "inline-flex" : "hidden"} p-1.5 rounded-lg border transition ${this.splitScrollSync
        ? "border-brand-500 bg-brand-600 text-white"
        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"}`;
      scrollSyncBtn.title = this.splitScrollSync ? "Rolagem sincronizada: Ligada" : "Sincronizar rolagem no Split View";
      scrollSyncBtn.setAttribute("aria-pressed", this.splitScrollSync ? "true" : "false");
    }
    if (splitBtn) {
      splitBtn.className = `px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition ${isSplit
        ? "border-brand-500 bg-brand-600 text-white"
        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"}`;
    }
    if (isSplit && previewEl && fsTa && typeof renderMarkdownRichText === "function") {
      previewEl.innerHTML = renderMarkdownRichText(fsTa.value);
    }
  },

  toggleFullscreenSplit() {
    this.splitPreviewOnly = false;
    this.fullscreenSplitView = !this.fullscreenSplitView;
    this.syncFullscreenEditorUI();
    requestAnimationFrame(() => {
      const fsTa = document.getElementById("board-md-fs-textarea");
      if (fsTa && typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(fsTa);
      }
    });
  },

  onFullscreenMdInput(val) {
    this._editingDraftId = this.editingNodeId;
    this._editingDraftText = val;
    if (!this.fullscreenSplitView) return;
    clearTimeout(this._fsMdPreviewTimer);
    if (this._fsMdPreviewIdleId && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(this._fsMdPreviewIdleId);
      this._fsMdPreviewIdleId = 0;
    }
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._fsMdPreviewTimer = setTimeout(() => {
      const renderPreview = () => {
        this._fsMdPreviewIdleId = 0;
        const pv = document.getElementById("board-md-fs-preview");
        if (pv && typeof renderMarkdownRichText === "function") {
          pv.innerHTML = renderMarkdownRichText(val);
        }
      };
      if (len > 15000 && typeof requestIdleCallback === "function") {
        this._fsMdPreviewIdleId = requestIdleCallback(renderPreview, { timeout: 600 });
      } else {
        renderPreview();
      }
    }, delay);
  },

  onFullscreenKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      this.commitNodeEdit(this.editingNodeId);
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.exitNodeFullscreen();
    }
  },

  exitNodeFullscreen() {
    const fsTa = document.getElementById("board-md-fs-textarea");
    if (fsTa && this.editingNodeId) {
      this._editingDraftId = this.editingNodeId;
      this._editingDraftText = fsTa.value;
    }
    this.editingFullscreen = false;
    document.getElementById("board-md-fullscreen-overlay")?.classList.add("hidden");
    this.renderNodesAndSvg();
  },

  onEditorKeyDown(e, nodeId) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      this.commitNodeEdit(nodeId);
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.commitNodeEdit(nodeId);
    }
  },

  commitNodeEdit(nodeId) {
    const ta = this.editingFullscreen
      ? document.getElementById("board-md-fs-textarea")
      : document.getElementById(`board-node-textarea-${nodeId}`);
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (node && ta) {
      const next = ta.value;
      if (next !== (node.text || "")) {
        this.pushHistory();
        node.text = next;
        this.scheduleSave();
      }
    }
    this.editingNodeId = null;
    this.editingFullscreen = false;
    this._editingDraftId = null;
    this._editingDraftText = null;
    document.getElementById("board-md-fullscreen-overlay")?.classList.add("hidden");
    this.renderNodesAndSvg();
  },

  renderContextBar() {
    const bar = document.getElementById("board-context-bar");
    if (!bar) return;
    if (!this.selectedItems.length || this.editingNodeId) {
      bar.classList.add("hidden");
      bar.classList.remove("flex");
      return;
    }

    let html = "";
    if (this.selectedItems.length > 1) {
      const { groupIds, isSingleGroup } = this.getSelectionGroupInfo();
      const selectedCppFlowNodes = this.selectedItems
        .filter(s => s.kind === "node")
        .map(s => this.board.nodes.find(n => n.id === s.id))
        .filter(Boolean);
      const hasCppOut = selectedCppFlowNodes.some(n => n.type === "cpp-output" || n.type === "cpp-plot" || this.isCppCsvSinkNode?.(n));
      const hasCppSrc = selectedCppFlowNodes.some(n => n.type === "cpp-input" || n.type === "cpp-func" || n.type === "cpp-op" || n.type === "cpp-matrix" || n.type === "cpp-if" || n.type === "cpp-switch" || n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while" || n.type === "cpp-random" || n.type === "cpp-cast" || n.type === "cpp-delay" || n.type === "cpp-string" || n.type === "cpp-math" || n.type === "cpp-ternary" || n.type === "cpp-map" || n.type === "cpp-set" || n.type === "cpp-adapter" || n.type === "cpp-vector" || n.type === "cpp-csv" || n.type === "cpp-group" || (n.type === "custom-shape" && Array.isArray(n.innerNodes) && n.innerNodes.length > 0));
      const canRunCppFlow = hasCppOut && hasCppSrc;
      const cppFlowGroupCount = selectedCppFlowNodes.filter(n => this.isCppFlowBlockType?.(n.type)).length;
      const executedFlowOut = selectedCppFlowNodes.find(n => (n.type === "cpp-output" || n.type === "cpp-plot" || n.type === "cpp-csv") && n.cppFlowRun?.code);
      const showFlowCodeTab = canRunCppFlow && !!executedFlowOut;
      html = `
        ${showFlowCodeTab ? `
          <button type="button" onclick="BoardEditor.openCppFlowCodeModal()" title="Ver código C/C++ completo executado"
            style="background:#4f46e5; color:#ffffff;"
            class="cpp-flow-code-tab px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
            <span class="shrink-0">&lt;</span><span class="cpp-flow-code-label">Código</span>
          </button>
        ` : ""}
        ${canRunCppFlow ? `
          <button type="button" onclick="BoardEditor.runSelectedCppFlow()" ${this._runningCppFlow ? "disabled" : ""}
            title="${this._runningCppFlow ? "Executando..." : "Executar C/C++ (Ctrl+Enter)"}" aria-label="Executar C/C++"
            class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-75 inline-flex items-center justify-center">
            ${this._runningCppFlow
            ? `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle><path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>`
            : `<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5.14v14l11-7-11-7z"/></svg>`}
          </button>
        ` : ""}
        ${cppFlowGroupCount >= 1 ? `
          <button type="button" onclick="BoardEditor.groupSelectionIntoCppGroup()" title="Agrupar blocos C/C++ em Subfluxo"
            style="background:#4f46e5; color:#ffffff;"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:opacity-90">
            Subfluxo
          </button>
        ` : ""}
        ${!isSingleGroup ? `
          <button type="button" onclick="BoardEditor.groupSelected()" title="Agrupar selecionados (Ctrl+G)"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60">
            Agrupar
          </button>
        ` : ""}
        ${groupIds.size > 0 ? `
          <button type="button" onclick="BoardEditor.ungroupSelected()" title="Desagrupar (Ctrl+Shift+G)"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">
            Desagrupar
          </button>
          <button type="button" onclick="BoardEditor.exportSelectionAsPng()" title="Exportar região deste grupo como PNG"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60">
            Exportar PNG
          </button>
        ` : ""}
        <button type="button" onclick="BoardEditor.deleteSelected()" title="Apagar todos os selecionados"
          class="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">
          Apagar selecionados (${this.selectedItems.length})
        </button>
      `;
    } else {
      const single = this.selectedItems[0];
      if (single.kind === "node") {
        const node = this.board.nodes.find(n => n.id === single.id);
        if (!node) { bar.classList.add("hidden"); return; }
        if (node.type === "image") {
          html = `
            <button type="button" onclick="BoardEditor.resetImageAspect('${node.id}')" title="Restaurar proporção original"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Proporção</button>
            <button type="button" onclick="BoardEditor.duplicateSelected()" title="Duplicar"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Duplicar</button>
            <button type="button" onclick="BoardEditor.deleteSelected()" title="Excluir"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
          `;
        } else if (node.type === "custom-shape") {
          const hasSub = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
          html = `
            ${Object.entries(this.COLORS).map(([key, c]) => `
              <button type="button" onclick="BoardEditor.setSelectedColor('${key}')" title="${c.label}"
                class="w-4 h-4 rounded-full border ${node.color === key ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300 dark:border-slate-600'}"
                style="background:${c.swatch};"></button>
            `).join("")}
            <div class="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></div>
            ${hasSub ? `
              <button type="button" onclick="BoardEditor.enterCppGroup('${node.id}')" title="Abrir Subfluxo (Zoom)"
                style="background:#4f46e5; color:#ffffff;"
                class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Zoom</button>
            ` : ""}
            <button type="button" onclick="BoardEditor.duplicateSelected()" title="Duplicar"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Duplicar</button>
            <button type="button" onclick="BoardEditor.deleteSelected()" title="Excluir"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
          `;
        } else if (node.type === "cpp-group") {
          html = `
            <button type="button" onclick="BoardEditor.enterCppGroup('${node.id}')" title="Abrir Subfluxo (Zoom)"
              style="background:#4f46e5; color:#ffffff;"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Zoom</button>
            <button type="button" onclick="BoardEditor.openCppGroupRenameModal('${node.id}')" title="Renomear Subfluxo"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Renomear</button>
            <button type="button" onclick="BoardEditor.ungroupCppGroupNode('${node.id}')" title="Desagrupar Subfluxo"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Desagrupar</button>
            <button type="button" onclick="BoardEditor.duplicateSelected()" title="Duplicar"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Duplicar</button>
            <button type="button" onclick="BoardEditor.deleteSelected()" title="Excluir"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
          `;
        } else {
          const canSingleSubflow = this.isCppFlowBlockType?.(node.type) && node.type !== "cpp-group";
          html = `
            ${Object.entries(this.COLORS).map(([key, c]) => `
              <button type="button" onclick="BoardEditor.setSelectedColor('${key}')" title="${c.label}"
                class="w-4 h-4 rounded-full border ${node.color === key ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300 dark:border-slate-600'}"
                style="background:${c.swatch};"></button>
            `).join("")}
            <div class="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></div>
            ${canSingleSubflow ? `
              <button type="button" onclick="BoardEditor.groupSelectionIntoCppGroup()" title="Criar Subfluxo a partir deste bloco"
                style="background:#4f46e5; color:#ffffff;"
                class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Subfluxo</button>
            ` : ""}
            <button type="button" onclick="BoardEditor.duplicateSelected()" title="Duplicar"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Duplicar</button>
            <button type="button" onclick="BoardEditor.deleteSelected()" title="Excluir"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
          `;
        }
      } else if (single.kind === "arrow") {
        const arr = this.board.arrows.find(a => a.id === single.id);
        if (!arr) { bar.classList.add("hidden"); return; }
        html = `
          ${this.STROKE_COLORS.map(c => `
            <button type="button" onclick="BoardEditor.setSelectedArrowColor('${c.id}')" title="${c.label}"
              class="w-4 h-4 rounded-full border ${(arr.colorId || 'ink') === c.id ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300'}"
              style="background:${c.swatch};"></button>
          `).join("")}
          <div class="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></div>
          ${(arr.style === "labeled" || typeof arr.tailText === "string") ? `
            <button type="button" onclick="BoardEditor.beginArrowTailEdit('${arr.id}')"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-950/60 dark:hover:text-brand-300 transition">Texto</button>
          ` : ""}
          <button type="button" onclick="BoardEditor.deleteSelected()"
            class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
        `;
      } else if (single.kind === "stroke") {
        html = `
          <span class="text-[11px] text-slate-500 dark:text-slate-400 px-1">Traço livre</span>
          <button type="button" onclick="BoardEditor.deleteSelected()"
            class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
        `;
      } else if (single.kind === "cad") {
        const cad = (this.board.cadShapes || []).find(c => c.id === single.id);
        if (!cad) { bar.classList.add("hidden"); return; }
        html = `
          ${this.STROKE_COLORS.map(c => `
            <button type="button" onclick="BoardEditor.setSelectedCadColor('${c.id}')" title="${c.label}"
              class="w-4 h-4 rounded-full border ${(cad.colorId || 'ink') === c.id ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300'}"
              style="background:${c.swatch};"></button>
          `).join("")}
          <div class="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></div>
          ${cad.cadKind !== "dimension" ? `
            <button type="button" onclick="BoardEditor.toggleSelectedCadDashed()"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold ${cad.dashed ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'} hover:opacity-90">Tracejado</button>
          ` : ""}
          <button type="button" onclick="BoardEditor.deleteSelected()"
            class="px-2 py-0.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Excluir</button>
        `;
      }
    }

    bar.innerHTML = html;
    bar.classList.remove("hidden");
    bar.classList.add("flex");
    this.positionContextBar();
  },

  positionContextBar() {
    const bar = document.getElementById("board-context-bar");
    const vp = document.getElementById("board-viewport");
    if (!bar || !vp || !this.selectedItems.length || this.editingNodeId || bar.classList.contains("hidden")) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    for (const sel of this.selectedItems) {
      let item = null;
      if (sel.kind === "node") item = this.board.nodes.find(n => n.id === sel.id);
      else if (sel.kind === "arrow") item = this.board.arrows.find(a => a.id === sel.id);
      else if (sel.kind === "stroke") item = this.board.strokes.find(s => s.id === sel.id);
      else if (sel.kind === "cad") item = (this.board.cadShapes || []).find(c => c.id === sel.id);
      const b = item ? this.getElementBox(sel.kind, item) : null;
      if (!b) continue;
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
    }
    if (!Number.isFinite(minX)) return;

    const pt = this.worldToScreen((minX + maxX) / 2, minY);
    const bw = bar.offsetWidth || 200;
    const bh = bar.offsetHeight || 34;
    const left = Math.max(8, Math.min(vp.clientWidth - bw - 8, pt.x - bw / 2));
    const top = pt.y - bh - 12 < 8 ? Math.min(vp.clientHeight - bh - 8, pt.y + 18) : pt.y - bh - 12;
    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
  },

  setSelectedColor(colorKey) {
    const single = this.getSingleSelected();
    if (single?.kind !== "node") return;
    const n = this.board.nodes.find(item => item.id === single.id);
    if (!n || n.color === colorKey) return;
    this.pushHistory();
    n.color = colorKey;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  resetImageAspect(nodeId) {
    const n = this.board?.nodes.find(item => item.id === nodeId && item.type === "image");
    if (!n || !n.aspectRatio) return;
    this.pushHistory();
    n.h = Math.max(48, Math.round(n.w / n.aspectRatio));
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  setSelectedArrowColor(colorId) {
    const single = this.getSingleSelected();
    if (single?.kind !== "arrow") return;
    const a = this.board.arrows.find(item => item.id === single.id);
    if (!a || a.colorId === colorId) return;
    this.pushHistory();
    a.colorId = colorId;
    this.scheduleSave();
    this.renderNodesAndSvg();
  }
};
if (typeof window !== "undefined") window.BoardEditor = BoardEditor;
