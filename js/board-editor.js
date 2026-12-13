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
    blue: { label: "Azul", bg: "#dbeafe", border: "#3b82f6", text: "#1e3a8a", darkBg: "rgba(30, 58, 138, 0.72)", darkBorder: "#60a5fa", darkText: "#dbeafe", swatch: "#3b82f6" },
    green: { label: "Verde", bg: "#dcfce7", border: "#22c55e", text: "#14532d", darkBg: "rgba(20, 83, 45, 0.72)", darkBorder: "#4ade80", darkText: "#dcfce7", swatch: "#22c55e" },
    rose: { label: "Rosa", bg: "#ffe4e6", border: "#f43f5e", text: "#881337", darkBg: "rgba(136, 19, 55, 0.72)", darkBorder: "#fb7185", darkText: "#ffe4e6", swatch: "#f43f5e" },
    violet: { label: "Roxo", bg: "#ede9fe", border: "#8b5cf6", text: "#4c1d95", darkBg: "rgba(76, 29, 149, 0.72)", darkBorder: "#a78bfa", darkText: "#ede9fe", swatch: "#8b5cf6" },
    neutral: { label: "Neutro", bg: "#ffffff", border: "#cbd5e1", text: "#0f172a", darkBg: "rgba(30, 41, 59, 0.92)", darkBorder: "#475569", darkText: "#f1f5f9", swatch: "#94a3b8" }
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
  selectedItems: [], // Array<{ kind: 'node' | 'arrow' | 'stroke', id: string }>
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
  history: [],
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
  BACKGROUND_OPTIONS: [
    { id: "dots", label: "Pontilhado" },
    { id: "grid", label: "Quadriculado" },
    { id: "lines", label: "Pautado" },
    { id: "warm", label: "Papel Creme" },
    { id: "blueprint", label: "Blueprint" },
    { id: "solid", label: "Liso" }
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
      if (typeof parsed.alignGuidesEnabled === "boolean") {
        this.alignGuidesEnabled = parsed.alignGuidesEnabled;
      }
      if (this.BACKGROUND_OPTIONS.some(o => o.id === parsed.bgStyle)) {
        this.bgStyle = parsed.bgStyle;
      }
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
        alignGuidesEnabled: this.alignGuidesEnabled,
        bgStyle: this.bgStyle,
        snapStep: this.SNAP_STEP
      }));
    } catch (e) { }
  },

  setBackgroundStyle(bgId) {
    if (!this.BACKGROUND_OPTIONS.some(o => o.id === bgId)) return;
    this.bgStyle = bgId;
    this.savePrefs();
    const vp = document.getElementById("board-viewport");
    if (vp) vp.setAttribute("data-board-bg", bgId);
    if (this.settingsOpen) this.renderSettingsPopover();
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

  ANCHOR_POINTS: (() => {
    const box = [
      { rx: 0, ry: 0 },
      { rx: 0.5, ry: 0 },
      { rx: 1, ry: 0 },
      { rx: 1, ry: 0.5 },
      { rx: 1, ry: 1 },
      { rx: 0.5, ry: 1 },
      { rx: 0, ry: 1 },
      { rx: 0, ry: 0.5 }
    ];
    return {
      postit: box,
      rect: box,
      text: box,
      image: box,
      ellipse: [
        { rx: 0.5, ry: 0 },
        { rx: 0.854, ry: 0.146 },
        { rx: 1, ry: 0.5 },
        { rx: 0.854, ry: 0.854 },
        { rx: 0.5, ry: 1 },
        { rx: 0.146, ry: 0.854 },
        { rx: 0, ry: 0.5 },
        { rx: 0.146, ry: 0.146 }
      ],
      diamond: [
        { rx: 0.5, ry: 0.02 },
        { rx: 0.74, ry: 0.26 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.74, ry: 0.74 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.26, ry: 0.74 },
        { rx: 0.02, ry: 0.5 },
        { rx: 0.26, ry: 0.26 }
      ],
      pill: [
        { rx: 0.5, ry: 0 },
        { rx: 0.85, ry: 0.14 },
        { rx: 1, ry: 0.5 },
        { rx: 0.85, ry: 0.86 },
        { rx: 0.5, ry: 1 },
        { rx: 0.15, ry: 0.86 },
        { rx: 0, ry: 0.5 },
        { rx: 0.15, ry: 0.14 }
      ],
      parallelogram: [
        { rx: 0.16, ry: 0.02 },
        { rx: 0.57, ry: 0.02 },
        { rx: 0.98, ry: 0.02 },
        { rx: 0.91, ry: 0.5 },
        { rx: 0.84, ry: 0.98 },
        { rx: 0.43, ry: 0.98 },
        { rx: 0.02, ry: 0.98 },
        { rx: 0.09, ry: 0.5 }
      ],
      document: [
        { rx: 0.02, ry: 0.02 },
        { rx: 0.5, ry: 0.02 },
        { rx: 0.98, ry: 0.02 },
        { rx: 0.98, ry: 0.45 },
        { rx: 0.98, ry: 0.82 },
        { rx: 0.5, ry: 0.86 },
        { rx: 0.02, ry: 0.88 },
        { rx: 0.02, ry: 0.45 }
      ],
      database: [
        { rx: 0.5, ry: 0.02 },
        { rx: 0.98, ry: 0.16 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.98, ry: 0.84 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.02, ry: 0.84 },
        { rx: 0.02, ry: 0.5 },
        { rx: 0.02, ry: 0.16 }
      ],
      hexagon: [
        { rx: 0.14, ry: 0.02 },
        { rx: 0.5, ry: 0.02 },
        { rx: 0.86, ry: 0.02 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.86, ry: 0.98 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.14, ry: 0.98 },
        { rx: 0.02, ry: 0.5 }
      ]
    };
  })(),

  getNodeAnchors(node) {
    if (!node) return [];
    const pts = this.ANCHOR_POINTS[node.type];
    if (!pts) return [];
    return pts.map(p => ({
      nodeId: node.id,
      rx: p.rx,
      ry: p.ry,
      x: Math.round(node.x + node.w * p.rx),
      y: Math.round(node.y + node.h * p.ry)
    }));
  },

  findNearestNodeAnchor(wx, wy) {
    if (!this.board) return null;
    const zoom = this.board.viewport?.zoom || 1;
    const maxDist = this.ANCHOR_RADIUS_PX / zoom;
    let best = null;
    let bestDist = maxDist;
    for (const n of this.board.nodes) {
      for (const a of this.getNodeAnchors(n)) {
        const d = Math.hypot(wx - a.x, wy - a.y);
        if (d <= bestDist) {
          bestDist = d;
          best = a;
        }
      }
    }
    return best;
  },

  resolveArrowEndpointSnap(wp, shiftHeld) {
    if (!shiftHeld) {
      const anchor = this.findNearestNodeAnchor(wp.x, wp.y);
      if (anchor) {
        return {
          x: anchor.x,
          y: anchor.y,
          bind: { nodeId: anchor.nodeId, rx: anchor.rx, ry: anchor.ry }
        };
      }
      return { x: this.snap(wp.x), y: this.snap(wp.y), bind: null };
    }
    return { x: Math.round(wp.x), y: Math.round(wp.y), bind: null };
  },

  syncBoundArrows() {
    if (!this.board) return false;
    let changed = false;
    for (const arr of this.board.arrows) {
      if (arr.startBind) {
        const n = this.board.nodes.find(item => item.id === arr.startBind.nodeId && this.getNodeAnchors(item).length > 0);
        if (n) {
          arr.x1 = Math.round(n.x + n.w * arr.startBind.rx);
          arr.y1 = Math.round(n.y + n.h * arr.startBind.ry);
          changed = true;
        } else {
          delete arr.startBind;
        }
      }
      if (arr.endBind) {
        const n = this.board.nodes.find(item => item.id === arr.endBind.nodeId && this.getNodeAnchors(item).length > 0);
        if (n) {
          arr.x2 = Math.round(n.x + n.w * arr.endBind.rx);
          arr.y2 = Math.round(n.y + n.h * arr.endBind.ry);
          changed = true;
        } else {
          delete arr.endBind;
        }
      }
    }
    return changed;
  },

  updateAnchorPreview(show, activeBind) {
    if (!show || !this.board) {
      this.anchorPreviewHtml = "";
      const overlay = document.getElementById("board-anchor-overlay");
      if (overlay) overlay.innerHTML = "";
      return;
    }
    let html = "";
    for (const n of this.board.nodes) {
      for (const a of this.getNodeAnchors(n)) {
        const isActive = activeBind && activeBind.nodeId === a.nodeId && activeBind.rx === a.rx && activeBind.ry === a.ry;
        html += isActive
          ? `<circle cx="${a.x}" cy="${a.y}" r="8" fill="#2563eb" fill-opacity="0.22" stroke="#2563eb" stroke-width="2" /><circle cx="${a.x}" cy="${a.y}" r="4" fill="#2563eb" />`
          : `<circle cx="${a.x}" cy="${a.y}" r="3.5" fill="#ffffff" stroke="#0284c7" stroke-width="1.5" opacity="0.85" />`;
      }
    }
    this.anchorPreviewHtml = html;
    const overlay = document.getElementById("board-anchor-overlay");
    if (overlay) overlay.innerHTML = html;
  },

  isItemSelected(kind, id) {
    return this.selectedItems.some(it => it.kind === kind && it.id === id);
  },

  getSingleSelected() {
    return this.selectedItems.length === 1 ? this.selectedItems[0] : null;
  },

  setSingleSelected(kind, id) {
    this.selectedItems = kind && id ? [{ kind, id }] : [];
  },

  clearSelection() {
    this.selectedItems = [];
  },

  getArrowTailLabelGeometry(a) {
    if (!a || (a.style !== "labeled" && typeof a.tailText !== "string")) return null;
    let refX = a.x2;
    let refY = a.y2;
    if (a.style === "elbow") {
      const pts = this.getElbowPoints(a);
      if (pts.length > 1) {
        refX = pts[1][0];
        refY = pts[1][1];
      }
    } else if (a.style === "curved") {
      const cg = this.getCurveGeometry(a);
      refX = cg.cx;
      refY = cg.cy;
    }
    const dx = a.x1 - refX;
    const dy = a.y1 - refY;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const raw = (a.tailText || "").trim();
    const hasText = !!raw;
    const displayText = hasText ? raw : "Texto";
    const boxW = Math.max(46, Math.round(displayText.length * 7.4 + 18));
    const boxH = 24;
    const tx = Number((a.x1 + ux * (boxW / 2 + 7)).toFixed(1));
    const ty = Number((a.y1 + uy * (boxH / 2 + 7)).toFixed(1));
    return {
      tx,
      ty,
      boxW,
      boxH,
      minX: tx - boxW / 2,
      minY: ty - boxH / 2,
      maxX: tx + boxW / 2,
      maxY: ty + boxH / 2,
      displayText,
      hasText
    };
  },

  beginArrowTailEdit(arrowId) {
    const arr = this.board?.arrows.find(a => a.id === arrowId);
    const vp = document.getElementById("board-viewport");
    if (!arr || !vp) return;
    if (typeof arr.tailText !== "string") arr.tailText = "";
    const g = this.getArrowTailLabelGeometry(arr);
    if (!g) return;

    document.getElementById("board-arrow-tail-editor-wrap")?.remove();
    document.getElementById("board-arrow-tail-editor")?.remove();
    const sc = this.worldToScreen(g.tx, g.ty);
    const zoom = this.board.viewport?.zoom || 1;
    const wPx = Math.max(110, Math.round(Math.max(g.boxW, 90) * zoom));
    const left = Math.max(8, Math.min(vp.clientWidth - wPx - 8, sc.x - wPx / 2));
    const top = Math.max(8, Math.min(vp.clientHeight - 36, sc.y - 16));

    const wrap = document.createElement("div");
    wrap.id = "board-arrow-tail-editor-wrap";
    wrap.style.cssText = `position:absolute; left:${Math.round(left)}px; top:${Math.round(top)}px; width:${wPx}px; z-index:45;`;

    const inp = document.createElement("input");
    inp.id = "board-arrow-tail-editor";
    inp.type = "text";
    inp.value = arr.tailText || "";
    inp.placeholder = "Texto da seta...";
    inp.className = "w-full px-2.5 py-1 rounded-lg border-2 border-brand-500 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white shadow-lg outline-none";

    let committed = false;
    const finish = (save) => {
      if (committed) return;
      committed = true;
      const nextVal = inp.value.trim();
      wrap.remove();
      if (save && nextVal !== (arr.tailText || "")) {
        this.pushHistory();
        arr.tailText = nextVal;
        this.scheduleSave();
      }
      this.renderNodesAndSvg();
      this.renderContextBar();
    };

    wrap.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    inp.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    inp.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") {
        ev.preventDefault();
        finish(true);
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        finish(false);
      }
    });
    inp.addEventListener("blur", () => finish(true));

    wrap.appendChild(inp);
    vp.appendChild(wrap);
    inp.focus();
    inp.select();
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
    if (kind === "stroke" && item.points?.length) {
      const xs = item.points.map(p => p[0]);
      const ys = item.points.map(p => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    return null;
  },

  getElbowPoints(a) {
    const axis0 = a.elbowAxis || (Math.abs(a.y2 - a.y1) > Math.abs(a.x2 - a.x1) ? "v" : "h");
    if (Array.isArray(a.waypoints) && a.waypoints.length) {
      const pts = [[a.x1, a.y1]];
      let prev = pts[0];
      let axis = axis0;
      const targets = [...a.waypoints.map(w => [w.x, w.y]), [a.x2, a.y2]];
      for (const t of targets) {
        if (t[0] !== prev[0] && t[1] !== prev[1]) {
          const corner = axis === "v" ? [prev[0], t[1]] : [t[0], prev[1]];
          pts.push(corner);
          axis = axis === "v" ? "h" : "v";
        }
        pts.push([t[0], t[1]]);
        prev = t;
      }
      return pts;
    }
    const pos = typeof a.elbowPos === "number" ? a.elbowPos : 0.5;
    if (axis0 === "v") {
      const my = Math.round(a.y1 + (a.y2 - a.y1) * pos);
      return [[a.x1, a.y1], [a.x1, my], [a.x2, my], [a.x2, a.y2]];
    }
    const mx = Math.round(a.x1 + (a.x2 - a.x1) * pos);
    return [[a.x1, a.y1], [mx, a.y1], [mx, a.y2], [a.x2, a.y2]];
  },

  pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  },

  getDefaultCurveDelta(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return { dx: 0, dy: -48 };
    const mag = Math.min(120, Math.max(44, len * 0.32));
    return {
      dx: Math.round((-dy / len) * mag),
      dy: Math.round((dx / len) * mag)
    };
  },

  getCurveGeometry(a, sw = 2.5) {
    if (Array.isArray(a.curvePoints) && a.curvePoints.length) {
      const all = [[a.x1, a.y1], ...a.curvePoints.map(p => [p.x, p.y]), [a.x2, a.y2]];
      const segs = [];
      const samples = [all[0]];
      for (let i = 0; i < all.length - 1; i++) {
        const pPrev = all[Math.max(0, i - 1)];
        const p0 = all[i];
        const p1 = all[i + 1];
        const pNext = all[Math.min(all.length - 1, i + 2)];
        const cp1 = [Number((p0[0] + (p1[0] - pPrev[0]) / 6).toFixed(1)), Number((p0[1] + (p1[1] - pPrev[1]) / 6).toFixed(1))];
        const cp2 = [Number((p1[0] - (pNext[0] - p0[0]) / 6).toFixed(1)), Number((p1[1] - (pNext[1] - p0[1]) / 6).toFixed(1))];
        segs.push({ cp1, cp2, p1 });
        for (let k = 1; k <= 4; k++) {
          const t = k / 4;
          const u = 1 - t;
          samples.push([
            u * u * u * p0[0] + 3 * u * u * t * cp1[0] + 3 * u * t * t * cp2[0] + t * t * t * p1[0],
            u * u * u * p0[1] + 3 * u * u * t * cp1[1] + 3 * u * t * t * cp2[1] + t * t * t * p1[1]
          ]);
        }
      }
      const fullD = `M ${all[0][0]} ${all[0][1]} ` + segs.map(s => `C ${s.cp1[0]} ${s.cp1[1]}, ${s.cp2[0]} ${s.cp2[1]}, ${s.p1[0]} ${s.p1[1]}`).join(" ");
      const lastIdx = segs.length - 1;
      const lastSeg = segs[lastIdx];
      const pPrevAnchor = all[all.length - 2];
      const tangRef = Math.hypot(a.x2 - lastSeg.cp2[0], a.y2 - lastSeg.cp2[1]) >= 1 ? lastSeg.cp2 : pPrevAnchor;
      const rc = this.getArrowRenderEnd(tangRef[0], tangRef[1], a.x2, a.y2, sw);
      const renderD = `M ${all[0][0]} ${all[0][1]} ` + segs.map((s, idx) => {
        const endPt = idx === lastIdx ? [rc.x2, rc.y2] : s.p1;
        return `C ${s.cp1[0]} ${s.cp1[1]}, ${s.cp2[0]} ${s.cp2[1]}, ${endPt[0]} ${endPt[1]}`;
      }).join(" ");
      return {
        fullD,
        renderD,
        handles: a.curvePoints.map((p, idx) => ({ kind: "point", idx, x: p.x, y: p.y })),
        samples
      };
    }

    const mx = (a.x1 + a.x2) / 2;
    const my = (a.y1 + a.y2) / 2;
    let cdx = typeof a.curveDx === "number" ? a.curveDx : null;
    let cdy = typeof a.curveDy === "number" ? a.curveDy : null;
    if (cdx === null || cdy === null) {
      const def = this.getDefaultCurveDelta(a.x1, a.y1, a.x2, a.y2);
      cdx = def.dx;
      cdy = def.dy;
    }
    const cx = Math.round(mx + cdx);
    const cy = Math.round(my + cdy);
    const hx = Math.round(0.25 * a.x1 + 0.5 * cx + 0.25 * a.x2);
    const hy = Math.round(0.25 * a.y1 + 0.5 * cy + 0.25 * a.y2);
    const rc = this.getArrowRenderEnd(cx, cy, a.x2, a.y2, sw);
    const samples = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const u = 1 - t;
      samples.push([
        u * u * a.x1 + 2 * u * t * cx + t * t * a.x2,
        u * u * a.y1 + 2 * u * t * cy + t * t * a.y2
      ]);
    }
    return {
      cx,
      cy,
      hx,
      hy,
      fullD: `M ${a.x1} ${a.y1} Q ${cx} ${cy} ${a.x2} ${a.y2}`,
      renderD: `M ${a.x1} ${a.y1} Q ${cx} ${cy} ${rc.x2} ${rc.y2}`,
      handles: [{ kind: "single", x: hx, y: hy }],
      samples
    };
  },

  isPointNearArrow(wp, arr, tolWorld) {
    if (!arr) return false;
    if (arr.style === "elbow" || arr.style === "curved") {
      const pts = arr.style === "elbow" ? this.getElbowPoints(arr) : this.getCurveGeometry(arr).samples;
      for (let i = 1; i < pts.length; i++) {
        if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tolWorld) {
          return true;
        }
      }
      return false;
    }
    return this.pointToSegmentDist(wp.x, wp.y, arr.x1, arr.y1, arr.x2, arr.y2) <= tolWorld;
  },

  isPointNearStroke(wp, stroke, tolWorld) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || !pts.length) return false;
    const tol = tolWorld + (stroke.width || 2) / 2;
    if (pts.length === 1) return Math.hypot(wp.x - pts[0][0], wp.y - pts[0][1]) <= tol;
    for (let i = 1; i < pts.length; i++) {
      if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tol) return true;
    }
    return false;
  },

  eraseAtClient(clientX, clientY, it) {
    if (!this.board) return;
    const wp = this.screenToWorld(clientX, clientY);
    const zoom = this.board.viewport?.zoom || 1;
    const tol = 9 / zoom;
    const hitNodes = this.board.nodes.filter(n => this.isPointInNodeBox(wp, n));
    const hitArrows = this.board.arrows.filter(a => this.isPointNearArrow(wp, a, tol + (a.width || 2.5) / 2));
    const hitStrokes = this.board.strokes.filter(s => this.isPointNearStroke(wp, s, tol));
    if (!hitNodes.length && !hitArrows.length && !hitStrokes.length) return;
    if (it && !it.pushed) {
      this.pushHistory();
      it.pushed = true;
    }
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
    this.clearSelection();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  cleanupLiveDraw(it) {
    if (!it) return;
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

  addWaypointToContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    if (arr.style === "dashed") arr.dashed = true;
    if (arr.style !== "elbow") {
      arr.style = "elbow";
      arr.elbowAxis = Math.abs(arr.y2 - arr.y1) > Math.abs(arr.x2 - arr.x1) ? "v" : "h";
    }
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.waypoints) || !arr.waypoints.length) {
      arr.waypoints = [{ x: nx, y: ny }];
    } else {
      const nodes = [[arr.x1, arr.y1], ...arr.waypoints.map(w => [w.x, w.y]), [arr.x2, arr.y2]];
      let bestIdx = arr.waypoints.length;
      let bestDist = Infinity;
      for (let i = 0; i < nodes.length - 1; i++) {
        const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      arr.waypoints.splice(bestIdx, 0, { x: nx, y: ny });
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleDashedOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const nextDashed = !(arr.dashed || arr.style === "dashed");
    arr.dashed = nextDashed;
    if (!nextDashed && arr.style === "dashed") {
      arr.style = "solid";
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleCurvedOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    if (arr.style === "dashed") arr.dashed = true;
    if (arr.style === "curved") {
      arr.style = "solid";
      delete arr.curvePoints;
    } else {
      arr.style = "curved";
      delete arr.waypoints;
      if (typeof arr.curveDx !== "number" || typeof arr.curveDy !== "number") {
        const def = this.getDefaultCurveDelta(arr.x1, arr.y1, arr.x2, arr.y2);
        arr.curveDx = def.dx;
        arr.curveDy = def.dy;
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  addCurvePointToContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    const wasCurved = arr.style === "curved";
    if (arr.style === "dashed") arr.dashed = true;
    arr.style = "curved";
    delete arr.waypoints;
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.curvePoints) || !arr.curvePoints.length) {
      if (wasCurved) {
        const g = this.getCurveGeometry(arr);
        arr.curvePoints = [{ x: g.hx, y: g.hy }];
      } else {
        arr.curvePoints = [{ x: nx, y: ny }];
        this.scheduleSave();
        this.renderNodesAndSvg();
        return;
      }
    }
    const nodes = [[arr.x1, arr.y1], ...arr.curvePoints.map(p => [p.x, p.y]), [arr.x2, arr.y2]];
    let bestIdx = arr.curvePoints.length;
    let bestDist = Infinity;
    for (let i = 0; i < nodes.length - 1; i++) {
      const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    arr.curvePoints.splice(bestIdx, 0, { x: nx, y: ny });
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  getElbowRenderPointsStr(pts, sw = 2.5) {
    // Remove pontos duplicados no final para que a ponta aponte na direção real do último segmento
    const clean = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const prev = clean[clean.length - 1];
      if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= 0.5 || i === pts.length - 1) {
        clean.push(pts[i]);
      }
    }
    if (clean.length >= 2) {
      const pLast = clean[clean.length - 1];
      let pPrev = clean[clean.length - 2];
      for (let i = clean.length - 2; i >= 0; i--) {
        if (Math.hypot(pLast[0] - clean[i][0], pLast[1] - clean[i][1]) >= 1) {
          pPrev = clean[i];
          break;
        }
      }
      const rc = this.getArrowRenderEnd(pPrev[0], pPrev[1], pLast[0], pLast[1], sw);
      clean[clean.length - 1] = [rc.x2, rc.y2];
    }
    return clean.map(p => `${p[0]},${p[1]}`).join(" ");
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

  evaluateMarqueeSelection(startWx, startWy, endWx, endWy) {
    if (!this.board) return [];
    // Direita -> esquerda = azul (cobrir todo elemento); Esquerda -> direita = amarela (tocar qualquer parte)
    const requireFull = endWx < startWx;
    const box = {
      minX: Math.min(startWx, endWx),
      minY: Math.min(startWy, endWy),
      maxX: Math.max(startWx, endWx),
      maxY: Math.max(startWy, endWy)
    };
    const hits = [];
    const containsBox = (b) => b && box.minX <= b.minX && box.minY <= b.minY && box.maxX >= b.maxX && box.maxY >= b.maxY;
    const overlapsBox = (b) => b && !(b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY);

    for (const n of this.board.nodes) {
      const b = this.getElementBox("node", n);
      if (requireFull ? containsBox(b) : overlapsBox(b)) {
        hits.push({ kind: "node", id: n.id });
      }
    }
    for (const a of this.board.arrows) {
      const b = this.getElementBox("arrow", a);
      let ok = false;
      if (requireFull) {
        ok = containsBox(b);
      } else if (a.style === "elbow" || a.style === "curved") {
        const pts = a.style === "elbow" ? this.getElbowPoints(a) : this.getCurveGeometry(a).samples;
        for (let i = 1; i < pts.length; i++) {
          if (this.segmentIntersectsBox(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], box)) {
            ok = true;
            break;
          }
        }
      } else {
        ok = this.segmentIntersectsBox(a.x1, a.y1, a.x2, a.y2, box);
      }
      if (ok) hits.push({ kind: "arrow", id: a.id });
    }
    for (const s of this.board.strokes) {
      const b = this.getElementBox("stroke", s);
      if (!b) continue;
      let ok = false;
      if (requireFull) {
        ok = containsBox(b);
      } else if (overlapsBox(b) && s.points?.length) {
        if (s.points.length === 1) {
          const [px, py] = s.points[0];
          ok = px >= box.minX && px <= box.maxX && py >= box.minY && py <= box.maxY;
        } else {
          for (let i = 1; i < s.points.length; i++) {
            if (this.segmentIntersectsBox(s.points[i - 1][0], s.points[i - 1][1], s.points[i][0], s.points[i][1], box)) {
              ok = true;
              break;
            }
          }
        }
      }
      if (ok) hits.push({ kind: "stroke", id: s.id });
    }
    if (requireFull) {
      // Em seleção por cobertura (azul), um grupo só é selecionado se todos os seus membros estiverem cobertos
      const hitSet = new Set(hits.map(h => `${h.kind}:${h.id}`));
      const invalidGroups = new Set();
      for (const h of hits) {
        const item = this.findItem(h.kind, h.id);
        if (item?.groupId && !invalidGroups.has(item.groupId)) {
          const members = this.getGroupMembers(item.groupId);
          if (members.some(m => !hitSet.has(`${m.kind}:${m.id}`))) {
            invalidGroups.add(item.groupId);
          }
        }
      }
      return hits.filter(h => {
        const item = this.findItem(h.kind, h.id);
        return !item?.groupId || !invalidGroups.has(item.groupId);
      });
    }
    return this.expandGroupSelection(hits);
  },

  findItem(kind, id) {
    if (!this.board) return null;
    if (kind === "node") return this.board.nodes.find(n => n.id === id) || null;
    if (kind === "arrow") return this.board.arrows.find(a => a.id === id) || null;
    if (kind === "stroke") return this.board.strokes.find(s => s.id === id) || null;
    return null;
  },

  getGroupMembers(groupId) {
    if (!this.board || !groupId) return [];
    const out = [];
    for (const n of this.board.nodes) if (n.groupId === groupId) out.push({ kind: "node", id: n.id });
    for (const a of this.board.arrows) if (a.groupId === groupId) out.push({ kind: "arrow", id: a.id });
    for (const s of this.board.strokes) if (s.groupId === groupId) out.push({ kind: "stroke", id: s.id });
    return out;
  },

  expandGroupSelection(items) {
    const seen = new Set();
    const out = [];
    const add = (sel) => {
      const key = `${sel.kind}:${sel.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(sel);
      }
    };
    for (const sel of items) {
      add(sel);
      const item = this.findItem(sel.kind, sel.id);
      if (item?.groupId) {
        for (const m of this.getGroupMembers(item.groupId)) add(m);
      }
    }
    return out;
  },

  getSelectionGroupInfo() {
    const groupIds = new Set();
    let allGrouped = this.selectedItems.length > 1;
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (item?.groupId) groupIds.add(item.groupId);
      else allGrouped = false;
    }
    return {
      groupIds,
      isSingleGroup: allGrouped && groupIds.size === 1
    };
  },

  groupSelected() {
    if (this.selectedItems.length < 2 || !this.board) return;
    this.pushHistory();
    const gid = this.genId("grp");
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (item) item.groupId = gid;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Elementos agrupados.", "info");
  },

  ungroupSelected() {
    if (!this.selectedItems.length || !this.board) return;
    const { groupIds } = this.getSelectionGroupInfo();
    if (!groupIds.size) return;
    this.pushHistory();
    for (const gid of groupIds) {
      for (const m of this.getGroupMembers(gid)) {
        const item = this.findItem(m.kind, m.id);
        if (item) delete item.groupId;
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Grupo desfeito.", "info");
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
      strokes: []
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
        strokes: Array.isArray(rec.strokes) ? rec.strokes : []
      }
      : this.createEmptyBoard(boardId);
    APP.boardMemory[boardId] = this.board;
    this.clearSelection();
    this.editingNodeId = null;
    this.history = [];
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
        .filter(n => n.type === "image" && n.assetId && !this.assetCache.has(n.assetId))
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
    if (!this.board) return;
    this.board.updated_at = new Date().toISOString();
    APP.boardMemory[this.board.board_id] = this.board;
    if (!DB.available) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      try {
        await DB.saveBoard(this.board);
      } catch (e) {
        console.warn("Erro ao salvar lousa:", e);
      }
    }, 300);
  },

  pushHistory() {
    if (!this.board) return;
    const snapshot = JSON.stringify({
      nodes: this.board.nodes,
      arrows: this.board.arrows,
      strokes: this.board.strokes
    });
    if (this.history.length && this.history[this.history.length - 1] === snapshot) return;
    this.history.push(snapshot);
    if (this.history.length > 40) this.history.shift();
    this.updateToolbarUI();
  },

  undo() {
    if (!this.board || !this.history.length) return;
    const prev = JSON.parse(this.history.pop());
    this.board.nodes = prev.nodes || [];
    this.board.arrows = prev.arrows || [];
    this.board.strokes = prev.strokes || [];
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
  },

  genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  },

  isDarkMode() {
    return document.documentElement.classList.contains("dark");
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
          <div id="board-empty-hint" class="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div class="px-4 py-2.5 rounded-2xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm border border-dashed border-slate-300 dark:border-slate-700 text-center max-w-sm shadow-sm">
              <p class="text-xs font-medium text-slate-600 dark:text-slate-300">
                Clique com o botão direito (ou toque longo) na lousa para abrir o <strong>menu circular</strong> de formas, setas e desenho.
              </p>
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

          <!-- Indicador de zoom no canto inferior esquerdo com margem -->
          <div style="left: 0.5rem;" class="absolute bottom-4 z-30 flex items-center" onpointerdown="event.stopPropagation()">
            <button type="button" id="board-zoom-label" onclick="BoardEditor.resetView()" title="Resetar zoom e centralizar"
              class="inline-flex items-center gap-1 cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 shadow-md backdrop-blur-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              ${zoomPct}%
            </button>
          </div>

          <!-- Botões flutuantes da Lousa (JSON da lousa + Tela cheia + Configurações) -->
          <div class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5" onpointerdown="event.stopPropagation()">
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
      if (this.interaction || this.pinchState) this.onViewportPointerMove(e);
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
        this.radialPinchPointers.size === 0 && !e.target.closest("#board-context-menu")) {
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
        if (this.radialOpened && !e.target.closest("#board-context-menu")) {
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
      }
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;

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
      if (e.key === " ") {
        this.spaceHeld = false;
        this.updateViewportCursor();
      }
    });

    window.addEventListener("blur", () => {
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
    this.activeTool = tool;
    if (tool !== "select") {
      this.editingNodeId = null;
    }
    this.updateToolbarUI();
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
    if (tool === "draw") return `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>`;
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
  },

  closeSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    this.settingsOpen = false;
    if (pop) pop.classList.add("hidden");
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
      nodes.filter(n => n.type === "image" && n.assetId).map(n => n.assetId)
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
    } else if (Array.isArray(parsed.nodes) || Array.isArray(parsed.arrows) || Array.isArray(parsed.strokes)) {
      rawBoard = parsed;
    }

    if (!rawBoard || (!Array.isArray(rawBoard.nodes) && !Array.isArray(rawBoard.arrows) && !Array.isArray(rawBoard.strokes))) {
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
      strokes: Array.isArray(rawBoard.strokes) ? JSON.parse(JSON.stringify(rawBoard.strokes)) : []
    };

    this.board = nextBoard;
    APP.boardMemory[boardId] = nextBoard;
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

    this.setAlignGuidesHtml(html);
    return { sdx, sdy };
  },

  renderSettingsPopover() {
    const pop = document.getElementById("board-settings-popover");
    if (!pop) return;
    const switchClass = (on) =>
      `relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${on ? "bg-brand-600" : "bg-slate-300 dark:bg-slate-700"}`;
    const knobClass = (on) =>
      `pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${on ? "translate-x-4" : "translate-x-0"}`;

    pop.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações da Lousa</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Alinhamento e controle de visualização</div>
        </div>
        <button type="button" onclick="BoardEditor.closeSettingsPopover()" aria-label="Fechar"
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="p-3.5 space-y-3 max-h-[70vh] overflow-y-auto">
        <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Trava de zoom</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Impede alterar o zoom da lousa (roda, pinça e botões).</div>
          </div>
          <button type="button" role="switch" aria-checked="${this.zoomLocked}" onclick="BoardEditor.toggleZoomLock()" class="${switchClass(this.zoomLocked)}">
            <span class="${knobClass(this.zoomLocked)}"></span>
          </button>
        </div>

        <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Modo snap na lousa</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Move e redimensiona formas e setas em passos de ${this.SNAP_STEP}px.</div>
          </div>
          <button type="button" role="switch" aria-checked="${this.snapEnabled}" onclick="BoardEditor.toggleSnapMode()" class="${switchClass(this.snapEnabled)}">
            <span class="${knobClass(this.snapEnabled)}"></span>
          </button>
        </div>

        <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Linhas de alinhamento</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Exibe guias de topo, meio e base ao mover elementos.</div>
          </div>
          <button type="button" role="switch" aria-checked="${this.alignGuidesEnabled}" onclick="BoardEditor.toggleAlignGuides()" class="${switchClass(this.alignGuidesEnabled)}">
            <span class="${knobClass(this.alignGuidesEnabled)}"></span>
          </button>
        </div>

        <div class="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-2">
          <div>
            <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Fundo da lousa</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">Escolha o padrão e a superfície do quadro.</div>
          </div>
          <div class="grid grid-cols-3 gap-2">
            ${this.BACKGROUND_OPTIONS.map(opt => {
      const active = this.bgStyle === opt.id;
      return `
                <button type="button" onclick="BoardEditor.setBackgroundStyle('${opt.id}')"
                  class="group flex flex-col items-stretch gap-1 p-1.5 rounded-xl border text-left transition ${active
          ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40 ring-1 ring-brand-500/40'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'}">
                  <span data-board-bg="${opt.id}" class="board-bg-preview h-8 w-full rounded-lg border border-slate-200/80 dark:border-slate-700/80"></span>
                  <span class="text-[10.5px] font-semibold truncate text-center ${active ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}">${opt.label}</span>
                </button>
              `;
    }).join("")}
          </div>
        </div>

        <button type="button" onclick="BoardEditor.exportAsPng()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Exportar lousa como PNG</span>
        </button>
      </div>
    `;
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
      strokes.forEach(s => expand(this.getElementBox("stroke", s), Math.max(8, (s.width || 3) + 6)));

      if (!Number.isFinite(minX)) return;

      const pad = scope ? 36 : 48;
      const originX = Math.floor(minX - pad);
      const originY = Math.floor(minY - pad);
      const exportW = Math.max(scope ? 120 : 320, Math.ceil(maxX - minX + pad * 2));
      const exportH = Math.max(scope ? 120 : 240, Math.ceil(maxY - minY + pad * 2));

      stage = document.createElement("div");
      stage.className = "board-viewport board-export-stage";
      stage.setAttribute("data-board-bg", this.bgStyle || "dots");
      stage.style.cssText = `position:fixed; left:-99999px; top:0; width:${exportW}px; height:${exportH}px; overflow:hidden; pointer-events:none; background-size:24px 24px; background-position:${-originX}px ${-originY}px;`;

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
        stage.appendChild(svgClone);
      }

      document.body.appendChild(stage);

      const maxDim = 4096;
      const scale = Math.max(0.5, Math.min(2, maxDim / exportW, maxDim / exportH));
      const canvas = await window.html2canvas(stage, {
        backgroundColor: null,
        scale,
        useCORS: true,
        logging: false
      });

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

  openRadialMenuAt(clientX, clientY, page = "main") {
    clearTimeout(this.radialCloseTimer);
    const menu = document.getElementById("board-context-menu");
    if (!menu || APP.activeTab !== "board") return;
    this.contextMenuPage = page;
    this.contextMenuHoverId = null;
    this.radialOpened = true;

    const size = 224;
    const half = size / 2;
    const margin = 14;
    const cx = Math.min(Math.max(clientX, half + margin), window.innerWidth - half - margin);
    const cy = Math.min(Math.max(clientY, half + margin), window.innerHeight - half - margin);

    menu.style.left = `${Math.round(cx - half)}px`;
    menu.style.top = `${Math.round(cy - half)}px`;
    menu.classList.remove("hidden");
    menu.setAttribute("data-open", "false");
    this.renderRadialMenu();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.radialOpened) menu.setAttribute("data-open", "true");
      });
    });
  },

  closeRadialMenu() {
    const menu = document.getElementById("board-context-menu");
    this.radialOpened = false;
    this._radialOutsideTapId = null;
    this.contextMenuHoverId = null;
    this.contextMenuPage = "main";
    this.radialPinchPointers.clear();
    this.radialPinchState = null;
    if (!menu || menu.classList.contains("hidden")) return;
    if (menu.getAttribute("data-open") === "false") return;
    menu.setAttribute("data-open", "false");
    clearTimeout(this.radialCloseTimer);
    this.radialCloseTimer = setTimeout(() => {
      if (!this.radialOpened) {
        menu.classList.add("hidden");
        menu.innerHTML = "";
      }
    }, 220);
  },

  getRadialMenuItems() {
    let raw = [];
    if (this.contextMenuPage === "draw") {
      raw = this.STROKE_COLORS.map(c => ({
        id: `color:${c.id}`,
        label: `Cor: ${c.label}`,
        swatch: c.swatch,
        active: this.drawColorId === c.id
      }));
    } else if (this.contextMenuPage === "node-shape-edit") {
      const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(node);
      const pctText = noFill ? "0%" : `${Math.round(fillOpacity * 100)}%`;
      raw = [
        {
          id: "shape-fill-opacity",
          label: `Transparência do fundo • ${pctText} (role o mouse)`,
          active: !noFill && fillOpacity < 1,
          sizeBadge: pctText,
          icon: `<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16V4z" fill="currentColor" fill-opacity="0.35" stroke="none"/>`
        },
        {
          id: "shape-toggle-no-fill",
          label: noFill ? "Restaurar fundo" : "Tirar fundo (só contorno)",
          active: noFill,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><path stroke-linecap="round" d="M5 19L19 5"/>`
        },
        {
          id: "shape-toggle-dashed",
          label: dashedBorder ? "Contorno sólido" : "Contorno pontilhado",
          active: dashedBorder,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3.2 3.2"/>`
        },
        {
          id: "shape-toggle-no-border",
          label: noBorder ? "Mostrar contorno" : "Sem contorno (só dentro)",
          active: noBorder,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity="0.38" stroke="none"/>`
        }
      ];
    } else if (this.contextMenuPage === "node-text-edit") {
      const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
      const { align, valign, fontSize } = this.getNodeTextProps(node);
      const fsText = `${fontSize}px`;
      raw = [
        {
          id: "node-size",
          label: `Tamanho do texto • ${fsText} (role o mouse)`,
          active: true,
          sizeBadge: fsText,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5h16v2M12 5v14m-3 0h6"/>`
        },
        {
          id: "node-align:right",
          label: "Alinhar texto à direita",
          active: align === "right",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M10 10h10M6 14h14M12 18h8"/>`
        },
        {
          id: "node-valign:top",
          label: "Alinhar texto ao topo",
          active: valign === "top",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16M8 9h8M10 13h4"/>`
        },
        {
          id: "node-valign:bottom",
          label: "Alinhar texto embaixo",
          active: valign === "bottom",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M10 11h4M8 15h8M4 19h16"/>`
        },
        {
          id: "node-valign:middle",
          label: "Centralizar verticalmente",
          active: valign === "middle",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 12h16M8 7h8M8 17h8"/>`
        },
        {
          id: "node-align:center",
          label: "Centralizar texto",
          active: align === "center",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M7 10h10M5 14h14M8 18h8"/>`
        },
        {
          id: "node-align:left",
          label: "Alinhar texto à esquerda",
          active: align === "left",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 10h10M4 14h14M4 18h8"/>`
        }
      ];
    } else if (this.contextMenuPage === "arrow-edit") {
      const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
      const isDashed = !!(arr && (arr.dashed || arr.style === "dashed"));
      const isCurved = !!(arr && arr.style === "curved");
      const isNoHead = !!(arr && (arr.noHead || arr.style === "line"));
      raw = [
        {
          id: "arrow-add-point",
          label: "Adicionar ponto (90°)",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/>`
        },
        {
          id: "arrow-add-curve-point",
          label: "Adicionar ponto de curva",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 17c3-7 9-10 16-10"/><circle cx="11" cy="10" r="2.2" fill="currentColor"/>`
        },
        {
          id: "arrow-toggle-dashed",
          label: isDashed ? "Remover pontilhado" : "Tornar pontilhada",
          active: isDashed,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2.5 3.5" d="M5 19L17 7"/><path stroke-linecap="round" stroke-linejoin="round" d="M11 5h8v8"/>`
        },
        {
          id: "arrow-toggle-curved",
          label: isCurved ? "Tornar reta" : "Tornar curva",
          active: isCurved,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18C6 9 12 6 19 6m0 0l-4-3.5M19 6l-4 3.5"/>`
        },
        {
          id: "arrow-toggle-head",
          label: isNoHead ? "Adicionar cabeça da seta" : "Remover cabeça da seta",
          active: isNoHead,
          icon: isNoHead
            ? `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>`
            : `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5"/>`
        },
        {
          id: "arrow-edit-tail-text",
          label: typeof arr?.tailText === "string" || arr?.style === "labeled" ? "Editar texto da seta" : "Adicionar texto na ponta",
          active: !!(arr && (arr.style === "labeled" || (arr.tailText && arr.tailText.trim()))),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h10M9 7v10m4-5h7m0 0l-3-3m3 3l-3 3"/>`
        }
      ];
    } else if (this.contextMenuPage === "arrow") {
      raw = [
        {
          id: "arrow-style:solid",
          label: "Seta padrão",
          active: this.activeTool === "arrow" && this.arrowStyle === "solid",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>`
        },
        {
          id: "arrow-style:line",
          label: "Reta (sem cabeça)",
          active: this.activeTool === "arrow" && this.arrowStyle === "line",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5"/>`
        },
        {
          id: "arrow-style:dashed",
          label: "Seta pontilhada",
          active: this.activeTool === "arrow" && this.arrowStyle === "dashed",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2.5 3.5" d="M5 19L17 7"/><path stroke-linecap="round" stroke-linejoin="round" d="M11 5h8v8"/>`
        },
        {
          id: "arrow-style:elbow",
          label: "Seta em L (90°)",
          active: this.activeTool === "arrow" && this.arrowStyle === "elbow",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18V9a2 2 0 012-2h11m0 0l-4-4m4 4l-4 4"/>`
        },
        {
          id: "arrow-style:curved",
          label: "Seta curva",
          active: this.activeTool === "arrow" && this.arrowStyle === "curved",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18C6 9 12 6 19 6m0 0l-4-3.5M19 6l-4 3.5"/>`
        },
        {
          id: "arrow-style:labeled",
          label: "Seta com texto",
          active: this.activeTool === "arrow" && this.arrowStyle === "labeled",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h6M7 7v10m4-5h9m0 0l-3.5-3.5M19 12l-3.5 3.5"/>`
        }
      ];
    } else if (this.contextMenuPage === "shapes") {
      raw = [
        { id: "shape:postit", dragShape: "postit", label: "Post-it (arraste)", icon: `<rect x="4" y="4" width="16" height="16" rx="2.5" fill="#fef08a" stroke="#ca8a04" stroke-width="1.8"/><path d="M14 20v-4a1 1 0 011-1h5" stroke="#ca8a04" stroke-width="1.5" fill="none"/>` },
        { id: "shape:text", dragShape: "text", label: "Texto / Markdown (arraste)", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M12 6v12m-4 0h8"/>` },
        { id: "shape:rect", dragShape: "rect", label: "Retângulo (arraste)", icon: `<rect x="3" y="5" width="18" height="14" rx="3"/>` },
        { id: "shape:ellipse", dragShape: "ellipse", label: "Elipse (arraste)", icon: `<ellipse cx="12" cy="12" rx="8.5" ry="7"/>` },
        { id: "shape:diamond", dragShape: "diamond", label: "Losango (arraste)", icon: `<polygon points="12,3 21,12 12,21 3,12"/>` },
        { id: "page:flowchart", label: "Fluxograma (mais formas)", icon: `<rect x="3" y="3" width="7" height="5" rx="2.5"/><polygon points="17,10 22,14 17,18 12,14"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 8v6h5.5M17 18v3"/>` },
        { id: "shape-action:image", label: "Imagem (selecionar arquivo)", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M21 15l-5-5L5 20"/>` }
      ];
    } else if (this.contextMenuPage === "flowchart") {
      raw = [
        { id: "shape:pill", dragShape: "pill", label: "Início / Fim (arraste)", icon: `<rect x="3" y="7" width="18" height="10" rx="5"/>` },
        { id: "shape:rect", dragShape: "rect", label: "Processo (arraste)", icon: `<rect x="3" y="5" width="18" height="14" rx="2.5"/>` },
        { id: "shape:diamond", dragShape: "diamond", label: "Decisão (arraste)", icon: `<polygon points="12,3 21,12 12,21 3,12"/>` },
        { id: "shape:parallelogram", dragShape: "parallelogram", label: "Entrada / Saída (arraste)", icon: `<polygon points="6,5 21,5 18,19 3,19"/>` },
        { id: "shape:document", dragShape: "document", label: "Documento (arraste)", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 4h16v13q-4 3-8 0t-8 1Z"/>` },
        { id: "shape:database", dragShape: "database", label: "Banco de Dados (arraste)", icon: `<ellipse cx="12" cy="6.5" rx="7.5" ry="3"/><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 6.5v11c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-11"/>` },
        { id: "shape:hexagon", dragShape: "hexagon", label: "Preparação / Loop (arraste)", icon: `<polygon points="6.5,5 17.5,5 21.5,12 17.5,19 6.5,19 2.5,12"/>` }
      ];
    } else {
      const wText = `${this.formatDrawWidth(this.drawWidth)}px`;
      raw = [
        { id: "tool:select", label: "Selecionar", active: this.activeTool === "select", icon: this.getToolIconSvg("select") },
        { id: "tool:pan", label: "Mover tela", active: this.activeTool === "pan", icon: this.getToolIconSvg("pan") },
        { id: "page:arrow", label: "Setas", active: this.activeTool === "arrow", icon: this.getToolIconSvg("arrow") },
        { id: "tool:draw", label: `Desenho livre • ${wText} (role o mouse)`, active: this.activeTool === "draw", icon: this.getToolIconSvg("draw"), sizeBadge: wText },
        { id: "tool:erase", label: "Borracha (ou segure ~1s na lousa)", active: this.activeTool === "erase", icon: this.getToolIconSvg("erase") },
        { id: "page:draw", label: "Cor do traço", swatch: (this.STROKE_COLORS.find(c => c.id === this.drawColorId) || this.STROKE_COLORS[0]).swatch },
        { id: "page:shapes", label: "Formas (arrastar)", icon: `<rect x="4" y="4" width="7" height="7" rx="1.5"/><circle cx="16.5" cy="7.5" r="3.5"/><polygon points="12,13 18,20 6,20"/>` },
        { id: "undo", label: "Desfazer", disabled: !this.history.length, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 14l-4-4m0 0l4-4m-4 4h11a4 4 0 010 8h-1"/>` },
        { id: "clear-board", label: "Limpar lousa", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>` }
      ];
    }

    const step = (Math.PI * 2) / raw.length;
    return raw.map((it, idx) => ({
      ...it,
      angle: -Math.PI / 2 + idx * step
    }));
  },

  updateRadialHoverUI(hoverId) {
    this.contextMenuHoverId = hoverId;
    const menu = document.getElementById("board-context-menu");
    if (!menu) return;
    menu.querySelectorAll(".pdf-radial-item").forEach(btn => {
      btn.setAttribute("data-hovered", btn.dataset.itemId === hoverId ? "true" : "false");
    });
    const hubBtn = menu.querySelector(".pdf-radial-hub-btn");
    if (hubBtn) hubBtn.setAttribute("data-hovered", hoverId === "hub" ? "true" : "false");

    const cap = menu.querySelector(".pdf-radial-caption");
    if (!cap) return;
    let label = "";
    if (hoverId === "hub") {
      const ctxNode = this.contextMenuPage === "node-text-edit" ? this.board?.nodes.find(n => n.id === this.contextNodeId) : null;
      if (this.contextMenuPage === "node-text-edit" && this.isGeometricShapeNode(ctxNode)) {
        label = "Estilo da forma (fundo e contorno)";
      } else {
        label = (this.contextMenuPage === "main" || (this.contextMenuPage === "node-shape-edit" && !this._nodeShapeFromTextEdit) || this.contextMenuPage === "arrow-edit" || this.contextMenuPage === "node-text-edit")
          ? "Fechar menu"
          : "Voltar";
      }
    } else if (hoverId) {
      const item = this.getRadialMenuItems().find(it => it.id === hoverId);
      if (item) label = item.label;
    }
    cap.textContent = label;
    cap.setAttribute("data-visible", label ? "true" : "false");
  },

  handleRadialItemClick(itemId) {
    if (itemId === "hub") {
      if (this.contextMenuPage === "flowchart") {
        this.contextMenuPage = "shapes";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "node-shape-edit" && this._nodeShapeFromTextEdit) {
        this._nodeShapeFromTextEdit = false;
        this.contextMenuPage = "node-text-edit";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "node-text-edit") {
        const ctxNode = this.board?.nodes.find(n => n.id === this.contextNodeId);
        if (this.isGeometricShapeNode(ctxNode)) {
          this._nodeShapeFromTextEdit = true;
          this.contextMenuPage = "node-shape-edit";
          this.contextMenuHoverId = null;
          this.renderRadialMenu();
        } else {
          this.closeRadialMenu();
        }
      } else if (this.contextMenuPage !== "main" && this.contextMenuPage !== "arrow-edit" && this.contextMenuPage !== "node-text-edit" && this.contextMenuPage !== "node-shape-edit") {
        this.contextMenuPage = "main";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else {
        this.closeRadialMenu();
      }
      return;
    }
    if (itemId === "page:node-shape-edit") {
      this._nodeShapeFromTextEdit = true;
      this.contextMenuPage = "node-shape-edit";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId === "node-size" || itemId === "shape-fill-opacity") {
      return;
    }
    if (itemId === "shape-toggle-no-fill") {
      this.toggleContextNodeShapeProp("noFill");
      return;
    }
    if (itemId === "shape-toggle-dashed") {
      this.toggleContextNodeShapeProp("dashedBorder");
      return;
    }
    if (itemId === "shape-toggle-no-border") {
      this.toggleContextNodeShapeProp("noBorder");
      return;
    }
    if (itemId.startsWith("node-align:")) {
      this.setContextNodeTextProp("textAlign", itemId.slice(11));
      return;
    }
    if (itemId.startsWith("node-valign:")) {
      this.setContextNodeTextProp("textValign", itemId.slice(12));
      return;
    }
    if (itemId === "arrow-add-point") {
      this.addWaypointToContextArrow();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "arrow-add-curve-point") {
      this.addCurvePointToContextArrow();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-dashed") {
      this.toggleDashedOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-curved") {
      this.toggleCurvedOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-head") {
      this.toggleHeadOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-edit-tail-text") {
      const targetId = this.contextArrowId;
      this.closeRadialMenu();
      if (targetId) this.beginArrowTailEdit(targetId);
      return;
    }

    if (itemId.startsWith("tool:")) {
      this.setTool(itemId.slice(5));
      this.updateViewportCursor();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "page:arrow") {
      this.activeTool = "arrow";
      this.arrowStyle = "solid";
      this.contextMenuPage = "arrow";
      this.contextMenuHoverId = null;
      this.updateToolbarUI();
      return;
    }
    if (itemId.startsWith("arrow-style:")) {
      const st = itemId.slice(12);
      this.arrowStyle = ["dashed", "elbow", "curved", "line", "labeled"].includes(st) ? st : "solid";
      this.activeTool = "arrow";
      this.updateToolbarUI();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "shape-action:image") {
      const menu = document.getElementById("board-context-menu");
      let wp = null;
      if (menu) {
        const r = menu.getBoundingClientRect();
        wp = this.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
      }
      this.closeRadialMenu();
      this.triggerImageUpload(wp);
      return;
    }
    if (itemId === "page:draw") {
      this.contextMenuPage = "draw";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId === "page:shapes") {
      this.contextMenuPage = "shapes";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId === "page:flowchart") {
      this.contextMenuPage = "flowchart";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("color:")) {
      this.setDrawColor(itemId.slice(6));
      this.updateViewportCursor();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "width:dynamic") {
      this.activeTool = "draw";
      this.updateViewportCursor();
      return;
    }
    if (itemId === "toggle-palette") {
      this.togglePalette();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "undo") {
      this.undo();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "clear-board") {
      this.confirmClear();
      this.closeRadialMenu();
    }
  },

  formatDrawWidth(w) {
    return Number(Number(w || 3).toFixed(2)).toString();
  },

  canRadialPinchWidth() {
    return APP.activeTab === "board" && !!this.radialOpened && this.contextMenuPage === "main" && this.activeTool === "draw";
  },

  canRadialPinchNodeSize() {
    return APP.activeTab === "board" && !!this.radialOpened && this.contextMenuPage === "node-text-edit" && !!this.contextNodeId;
  },

  canRadialPinch() {
    return this.canRadialPinchWidth() || this.canRadialPinchNodeSize();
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
      ? Math.max(0.05, Math.min(1, node.fillOpacity))
      : 1;
    return {
      noFill: !!node?.noFill,
      noBorder: !!node?.noBorder,
      dashedBorder: !!node?.dashedBorder,
      fillOpacity
    };
  },

  toggleContextNodeShapeProp(prop) {
    const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
    if (!this.isGeometricShapeNode(node)) return;
    this.pushHistory();
    const next = !node[prop];
    node[prop] = next;
    if (prop === "noFill" && next) {
      node.noBorder = false;
    } else if (prop === "noBorder" && next) {
      node.noFill = false;
      node.dashedBorder = false;
    } else if (prop === "dashedBorder" && next) {
      node.noBorder = false;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.renderRadialMenu();
  },

  applyNodeFillOpacityUI(node, nextOpacity, captionHint = "role o mouse") {
    node.fillOpacity = nextOpacity;
    node.noFill = false;
    this.scheduleSave();
    const pal = this.resolveNodePalette(node.color);
    const el = document.querySelector(`[data-node-id="${node.id}"]`);
    if (el) {
      const svgShapes = el.querySelectorAll("[data-shape-svg-el]");
      if (svgShapes.length) {
        svgShapes.forEach(s => {
          s.setAttribute("fill", pal.bg);
          if (nextOpacity < 1) s.setAttribute("fill-opacity", nextOpacity.toFixed(2));
          else s.removeAttribute("fill-opacity");
        });
      } else {
        el.style.background = this.applyAlphaToCssColor(pal.bg, nextOpacity);
      }
    }
    const pctText = `${Math.round(nextOpacity * 100)}%`;
    const label = `Transparência do fundo • ${pctText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="shape-fill-opacity"]');
    if (btn) {
      btn.setAttribute("data-active", nextOpacity < 1 ? "true" : "false");
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = pctText;
    }
    const noFillBtn = document.querySelector('#board-context-menu [data-item-id="shape-toggle-no-fill"]');
    if (noFillBtn) noFillBtn.setAttribute("data-active", "false");
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "shape-fill-opacity" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onNodeFillOpacityWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
    if (!this.isGeometricShapeNode(node)) return;
    const cur = typeof node.fillOpacity === "number" ? node.fillOpacity : 1;
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    const next = Math.min(1, Math.max(0.05, Math.round((cur + delta) * 20) / 20));
    if (next === cur && !node.noFill) return;
    if (this._nodeWheelHistoryId !== node.id) {
      this.pushHistory();
      this._nodeWheelHistoryId = node.id;
    }
    clearTimeout(this._nodeWheelHistoryTimer);
    this._nodeWheelHistoryTimer = setTimeout(() => { this._nodeWheelHistoryId = null; }, 600);
    this.applyNodeFillOpacityUI(node, next, "role o mouse");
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

  setContextNodeTextProp(prop, value) {
    const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
    if (!node || node.type === "image") return;
    if (node[prop] === value) return;
    this.pushHistory();
    node[prop] = value;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.renderRadialMenu();
  },

  applyNodeFontSizeUI(node, nextSize, captionHint = "role o mouse") {
    node.fontSize = nextSize;
    this.scheduleSave();
    const contentEl = document.querySelector(`[data-node-id="${node.id}"] .board-node-content`);
    if (contentEl) contentEl.style.fontSize = `${nextSize}px`;
    const fsText = `${nextSize}px`;
    const label = `Tamanho do texto • ${fsText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="node-size"]');
    if (btn) {
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = fsText;
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "node-size" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onNodeFontSizeWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const node = this.board?.nodes.find(n => n.id === this.contextNodeId);
    if (!node || node.type === "image") return;
    const cur = typeof node.fontSize === "number" ? node.fontSize : 13;
    const delta = e.deltaY < 0 ? 1 : -1;
    const next = Math.min(72, Math.max(8, cur + delta));
    if (next === cur) return;
    if (this._nodeWheelHistoryId !== node.id) {
      this.pushHistory();
      this._nodeWheelHistoryId = node.id;
    }
    clearTimeout(this._nodeWheelHistoryTimer);
    this._nodeWheelHistoryTimer = setTimeout(() => { this._nodeWheelHistoryId = null; }, 600);
    this.applyNodeFontSizeUI(node, next, "role o mouse");
  },

  applyDrawWidthUI(next, captionHint = "role o mouse") {
    this.drawWidth = next;
    this.activeTool = "draw";
    this.updateViewportCursor();
    const wText = `${this.formatDrawWidth(next)}px`;
    const label = `Desenho livre • ${wText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="tool:draw"]');
    if (btn) {
      btn.setAttribute("data-active", "true");
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = wText;
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "tool:draw" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onDynamicWidthWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    const next = Math.min(24, Math.max(0.25, Math.round((this.drawWidth + delta) * 4) / 4));
    if (next === this.drawWidth) return;
    this.applyDrawWidthUI(next, "role o mouse");
  },

  renderRadialMenu() {
    const menu = document.getElementById("board-context-menu");
    if (!menu || menu.classList.contains("hidden")) return;

    const items = this.getRadialMenuItems();
    const radius = 78;
    const hoverShift = 8;
    const ctxNode = this.contextMenuPage === "node-text-edit" ? this.board?.nodes.find(n => n.id === this.contextNodeId) : null;
    const isTextShapeHub = this.contextMenuPage === "node-text-edit" && this.isGeometricShapeNode(ctxNode);
    const isSub = (this.contextMenuPage === "node-shape-edit" && this._nodeShapeFromTextEdit)
      || (this.contextMenuPage !== "main" && this.contextMenuPage !== "arrow-edit" && this.contextMenuPage !== "node-text-edit" && this.contextMenuPage !== "node-shape-edit");
    const hubIcon = isTextShapeHub
      ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 2.5"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.35"/></svg>`
      : isSub
        ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;

    const itemsHtml = items.map(it => {
      const rx = +(Math.cos(it.angle) * radius).toFixed(2);
      const ry = +(Math.sin(it.angle) * radius).toFixed(2);
      const rxh = +(Math.cos(it.angle) * (radius + hoverShift)).toFixed(2);
      const ryh = +(Math.sin(it.angle) * (radius + hoverShift)).toFixed(2);
      const inner = it.swatch
        ? `<span class="w-5 h-5 rounded-full border border-slate-900/20 shadow-sm" style="background:${it.swatch}"></span>`
        : it.badge
          ? `<span class="text-[9.5px] font-bold tracking-tight leading-none">${escapeHtml(it.badge)}</span>`
          : `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">${it.icon}</svg>${it.sizeBadge ? `<span data-draw-width-badge class="absolute -bottom-1 -right-1.5 px-1 py-[1px] rounded-full text-[8.5px] font-bold leading-none bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border border-white/80 dark:border-slate-900 shadow-sm pointer-events-none">${escapeHtml(it.sizeBadge)}</span>` : ""}`;

      return `
        <button type="button" data-item-id="${it.id}" data-swatch="${it.swatch ? 'true' : 'false'}"
          data-active="${it.active ? 'true' : 'false'}"
          data-hovered="${this.contextMenuHoverId === it.id ? 'true' : 'false'}"
          ${it.disabled ? "disabled" : ""}
          ${it.dragShape ? `onpointerdown="BoardEditor.startPaletteDrag(event, '${it.dragShape}')"` : ""}
          ${it.id === "tool:draw" ? `onwheel="BoardEditor.onDynamicWidthWheel(event)"` : ""}
          ${it.id === "node-size" ? `onwheel="BoardEditor.onNodeFontSizeWheel(event)"` : ""}
          ${it.id === "shape-fill-opacity" ? `onwheel="BoardEditor.onNodeFillOpacityWheel(event)"` : ""}
          onmouseenter="BoardEditor.updateRadialHoverUI('${it.id}')"
          onclick="event.stopPropagation(); ${it.dragShape ? "" : `BoardEditor.handleRadialItemClick('${it.id}')`}"
          title="${escapeHtml(it.label)}" aria-label="${escapeHtml(it.label)}"
          style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px; ${it.dragShape ? "touch-action:none; cursor:grab;" : ""}"
          class="pdf-radial-item">
          ${inner}
        </button>
      `;
    }).join("");

    menu.innerHTML = `
      <div class="pdf-radial-ring" onclick="if(BoardEditor.contextMenuHoverId && BoardEditor.contextMenuHoverId !== 'hub') BoardEditor.handleRadialItemClick(BoardEditor.contextMenuHoverId);"></div>
      ${itemsHtml}
      <div class="pdf-radial-hub">
        <button type="button" class="pdf-radial-hub-btn" data-hovered="${this.contextMenuHoverId === 'hub' ? 'true' : 'false'}"
          onmouseenter="BoardEditor.updateRadialHoverUI('hub')"
          onclick="event.stopPropagation(); BoardEditor.handleRadialItemClick('hub')"
          title="${isSub ? 'Voltar' : 'Fechar menu'}" aria-label="${isSub ? 'Voltar' : 'Fechar menu'}">
          ${hubIcon}
        </button>
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>
    `;
  },

  updateViewportCursor() {
    const vp = document.getElementById("board-viewport");
    if (!vp) return;
    if (this.interaction?.mode === "pan") vp.style.cursor = "grabbing";
    else if (this.activeTool === "pan" || this.spaceHeld) vp.style.cursor = "grab";
    else if (this.activeTool === "erase") vp.style.cursor = "cell";
    else if (this.activeTool === "draw" || this.activeTool === "arrow") vp.style.cursor = "crosshair";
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
    const step = 24 * zoom;
    vp.style.backgroundSize = `${step}px ${step}px`;
    vp.style.backgroundPosition = `${panX}px ${panY}px`;
    this.renderZoomLabel();
    this.positionContextBar();
  },

  zoomAtPoint(newZoom, clientX, clientY) {
    if (this.zoomLocked) return;
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const clamped = Math.min(3.5, Math.max(0.2, newZoom));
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
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    this.zoomAtPoint(this.board.viewport.zoom * factor, e.clientX, e.clientY);
  },

  /* -------------------- ARRASTAR FORMA DO MENU ESQUERDO -------------------- */
  startPaletteDrag(e, shapeType) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const def = this.SHAPE_DEFS[shapeType];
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
      const def = this.SHAPE_DEFS[d.shapeType];
      const ghost = document.createElement("div");
      ghost.className = "board-drag-ghost rounded-xl border-2 border-brand-500 bg-white/90 dark:bg-slate-900/90 flex items-center justify-center text-xs font-semibold text-brand-700 dark:text-brand-300";
      const zoom = this.board?.viewport?.zoom || 1;
      const gw = Math.max(90, Math.min(220, def.defaultW * zoom * 0.72));
      const gh = Math.max(36, Math.min(160, def.defaultH * zoom * 0.72));
      ghost.style.width = `${gw}px`;
      ghost.style.height = `${gh}px`;
      ghost.textContent = `${def.label} (${def.defaultW}×${def.defaultH})`;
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
    const def = this.SHAPE_DEFS[shapeType];
    this.pushHistory();

    if (shapeType === "arrow") {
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

    this.activeTool = "select";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
  },

  clearPaletteGhost() {
    if (this.paletteDrag?.ghostEl) {
      this.paletteDrag.ghostEl.remove();
    }
    this.paletteDrag = null;
  },

  /* -------------------- INTERAÇÕES NA LOUSA (POINTERS) -------------------- */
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
    const hitNodeEl = e.target.closest("[data-node-id]");
    const hitSelectedItem = hasSelection && (
      (hitArrowEl && this.isItemSelected("arrow", hitArrowEl.dataset.arrowId)) ||
      (hitStrokeEl && this.isItemSelected("stroke", hitStrokeEl.dataset.strokeId)) ||
      (hitNodeEl && this.isItemSelected("node", hitNodeEl.dataset.nodeId))
    );
    const bypassPanForSelection = hasSelection && !this.spaceHeld && e.button !== 1 && e.button !== 2 && (hitSelectedHandle || hitSelectedItem);

    const isPanTrigger =
      !bypassPanForSelection && (
        this.activeTool === "pan" ||
        this.spaceHeld ||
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
      if (vp && vpRect.width > 0 && vpRect.height > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
      return;
    }

    if (this.activeTool === "arrow") {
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

    const nodeEl = e.target.closest("[data-node-id]");
    if (nodeEl) {
      this.beginSelectionDrag(e, "node", nodeEl.dataset.nodeId);
      return;
    }

    // Clique em área vazia com ferramenta Selecionar: região de seleção (azul da direita->esquerda, amarela da esquerda->direita)
    if (!e.shiftKey && this.selectedItems.length) {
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
      additive: !!e.shiftKey,
      baseSelection: e.shiftKey ? [...this.selectedItems] : [],
      moved: false
    };
  },

  beginSelectionDrag(e, kind, id) {
    const unit = this.expandGroupSelection([{ kind, id }]);
    if (e.shiftKey) {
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
      moved: false
    };
  },

  hideMarqueeEl() {
    const box = document.getElementById("board-marquee");
    if (box) box.classList.add("hidden");
  },

  updateMarqueeVisual(it) {
    const box = document.getElementById("board-marquee");
    const vp = document.getElementById("board-viewport");
    if (!box || !vp) return;
    const p1 = this.worldToScreen(it.startWx, it.startWy);
    const p2 = this.worldToScreen(it.endWx, it.endWy);
    const left = Math.min(p1.x, p2.x);
    const top = Math.min(p1.y, p2.y);
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);
    const isBlueWindow = it.endWx < it.startWx;

    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;
    box.style.border = isBlueWindow ? "1.5px solid #2563eb" : "1.5px dashed #eab308";
    box.style.background = isBlueWindow ? "rgba(37, 99, 235, 0.14)" : "rgba(234, 179, 8, 0.16)";
    box.classList.remove("hidden");
  },

  syncSelectionDOMClasses() {
    const single = this.getSingleSelected();
    const handleNodeId = single?.kind === "node" && this.editingNodeId !== single.id ? single.id : null;

    document.querySelectorAll("#board-nodes > .board-node[data-node-id]").forEach(el => {
      const id = el.dataset.nodeId;
      const isSel = this.isItemSelected("node", id);
      el.classList.toggle("is-selected", isSel);

      const shouldHaveHandles = id === handleNodeId;
      const existingHandles = el.querySelectorAll(".board-resize-handle");
      if (shouldHaveHandles && existingHandles.length === 0) {
        const frag = document.createDocumentFragment();
        for (const h of this.RESIZE_HANDLES) {
          const hd = document.createElement("div");
          hd.setAttribute("data-resize-handle", h.dir);
          hd.setAttribute("data-node-id", id);
          hd.setAttribute("style", h.style);
          hd.className = "board-resize-handle";
          frag.appendChild(hd);
        }
        el.appendChild(frag);
      } else if (!shouldHaveHandles && existingHandles.length > 0) {
        existingHandles.forEach(h => h.remove());
      }
    });

    const emptyHint = document.getElementById("board-empty-hint");
    if (emptyHint && this.board) {
      const isEmpty = !this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length;
      emptyHint.classList.toggle("hidden", !isEmpty);
    }
    this.renderSvgLayer();
    this.renderContextBar();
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
      this.eraseAtClient(e.clientX, e.clientY, it);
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
      const boundChanged = this.syncBoundArrows();
      if (it.origArrows.length || it.origStrokes.length || boundChanged) {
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
      const minW = this.snapEnabled ? 48 : 64;
      const minH = this.snapEnabled ? 48 : 44;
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
        if (selArrow && (it.rightClickArrowId === selArrow.id || this.isPointNearArrow(wp, selArrow, 24 / zoom))) {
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
        const arrow = {
          id: this.genId("arr"),
          x1: Math.round(it.x1),
          y1: Math.round(it.y1),
          x2: Math.round(it.x2),
          y2: Math.round(it.y2),
          colorId: it.colorId,
          style: it.arrowStyle === "line" ? "solid" : (it.arrowStyle || "solid"),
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
        this.board.arrows.push(arrow);
        this.setSingleSelected("arrow", arrow.id);
        this.scheduleSave();
        this.syncSelectionDOMClasses();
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
      this.updateToolbarUI();
    }
  },

  getArrowRenderEnd(x1, y1, x2, y2, strokeWidth = 2.5) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return { x2, y2 };
    // Marker viewBox 0..10 com refX=5.0, ponta em 9.4 e markerWidth=6.2 -> ponta fica 4.4 * 0.62 * strokeWidth à frente do fim da linha
    const tipOffset = Math.min(len * 0.5, 4.4 * 0.62 * strokeWidth);
    return {
      x2: Number((x2 - (dx / len) * tipOffset).toFixed(2)),
      y2: Number((y2 - (dy / len) * tipOffset).toFixed(2))
    };
  },

  /* -------------------- RENDERIZAÇÃO DOS NÓS, SETAS E TRAÇOS -------------------- */
  renderSvgLayer() {
    const svg = document.getElementById("board-svg");
    if (!svg || !this.board) return;
    const single = this.getSingleSelected();

    const defsHtml = `<defs>${this.STROKE_COLORS.map(c => {
      const hex = this.isDarkMode() ? c.dark : c.light;
      return `
        <marker id="board-arrow-${c.id}" viewBox="0 0 10 10" refX="5.0" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0.5 1.4 L 9.4 5 L 0.5 8.6 L 2.3 5 Z" fill="${hex}" />
        </marker>`;
    }).join("")}</defs>`;

    const strokesHtml = this.board.strokes.map(s => {
      const hex = this.resolveStrokeHex(s.colorId);
      const isSel = this.isItemSelected("stroke", s.id);
      const d = this.buildSmoothPath(s.points);
      return `
        <g data-stroke-id="${s.id}" style="cursor:move; pointer-events:stroke;">
          <path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(14, (s.width || 3) + 10)}" stroke-linecap="round" stroke-linejoin="round" />
          ${isSel ? `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="${(s.width || 3) + 5}" stroke-opacity="0.35" stroke-linecap="round" stroke-linejoin="round" />` : ""}
          <path d="${d}" fill="none" stroke="${hex}" stroke-width="${s.width || 3}" stroke-linecap="round" stroke-linejoin="round" />
        </g>`;
    }).join("");

    const arrowsHtml = this.board.arrows.map(a => {
      const hex = this.resolveStrokeHex(a.colorId || "ink");
      const isSel = this.isItemSelected("arrow", a.id);
      const showEndpoints = single?.kind === "arrow" && single.id === a.id;
      const sw = a.width || 2.5;
      const isDashed = !!(a.dashed || a.style === "dashed");
      const noHead = !!(a.noHead || a.style === "line");
      const markerAttr = noHead ? "" : `marker-end="url(#board-arrow-${a.colorId || "ink"})"`;
      const tailG = this.getArrowTailLabelGeometry(a);
      const tailBg = this.isDarkMode() ? "#0f172a" : "#ffffff";
      const tailBorder = tailG?.hasText ? hex : (this.isDarkMode() ? "#475569" : "#94a3b8");
      const tailTextColor = tailG?.hasText ? hex : (this.isDarkMode() ? "#94a3b8" : "#64748b");
      const tailHtml = tailG ? `
        <g data-arrow-tail-edit="${a.id}" data-arrow-id="${a.id}" ondblclick="event.stopPropagation(); BoardEditor.beginArrowTailEdit('${a.id}')" style="cursor:text; pointer-events:all;">
          <rect x="${tailG.minX}" y="${tailG.minY}" width="${tailG.boxW}" height="${tailG.boxH}" rx="7"
            fill="${tailBg}" fill-opacity="0.96" stroke="${tailBorder}" stroke-width="${tailG.hasText ? 1.4 : 1.2}"
            ${tailG.hasText ? "" : 'stroke-dasharray="4 3"'} />
          <text x="${tailG.tx}" y="${tailG.ty}" text-anchor="middle" dominant-baseline="central"
            fill="${tailTextColor}" font-size="12" font-weight="${tailG.hasText ? '600' : '500'}"
            font-style="${tailG.hasText ? 'normal' : 'italic'}"
            font-family="system-ui, -apple-system, sans-serif">${escapeHtml(tailG.displayText)}</text>
        </g>` : "";
      if (a.style === "elbow") {
        const pts = this.getElbowPoints(a);
        const fullPtsStr = pts.map(p => `${p[0]},${p[1]}`).join(" ");
        const renderPtsStr = noHead ? fullPtsStr : this.getElbowRenderPointsStr(pts, sw);
        const hasWaypoints = Array.isArray(a.waypoints) && a.waypoints.length > 0;
        const axis = a.elbowAxis || (Math.abs(a.y2 - a.y1) > Math.abs(a.x2 - a.x1) ? "v" : "h");
        const hx = (pts[1][0] + pts[2][0]) / 2;
        const hy = (pts[1][1] + pts[2][1]) / 2;
        const midHandlesHtml = hasWaypoints
          ? a.waypoints.map((w, idx) => `<circle data-arrow-waypoint="${idx}" data-arrow-id="${a.id}" cx="${w.x}" cy="${w.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`).join("")
          : `<rect data-arrow-elbow="${a.id}" x="${hx - 5}" y="${hy - 5}" width="10" height="10" rx="2" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:${axis === "v" ? "ns-resize" : "ew-resize"}; pointer-events:all;" />`;
        return `
          <g>
            <polyline data-arrow-id="${a.id}" points="${fullPtsStr}" fill="none" stroke="transparent" stroke-width="18" stroke-linejoin="round" style="cursor:move; pointer-events:stroke;" />
            ${isSel ? `<polyline points="${renderPtsStr}" fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="8" stroke-linejoin="round" stroke-linecap="butt" pointer-events="none" />` : ""}
            <polyline data-arrow-id="${a.id}" points="${renderPtsStr}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="butt" ${isDashed ? 'stroke-dasharray="7 5"' : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
            ${showEndpoints ? `
              <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
              ${midHandlesHtml}
              <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ` : ""}
            ${tailHtml}
          </g>`;
      }
      if (a.style === "curved") {
        const g = this.getCurveGeometry(a, sw);
        const curvePathD = noHead ? g.fullD : g.renderD;
        const curveHandlesHtml = g.handles.map(h => h.kind === "point"
          ? `<circle data-arrow-curvepoint="${h.idx}" data-arrow-id="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
          : `<circle data-arrow-curve="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
        ).join("");
        return `
          <g>
            <path data-arrow-id="${a.id}" d="${g.fullD}" fill="none" stroke="transparent" stroke-width="18" style="cursor:move; pointer-events:stroke;" />
            ${isSel ? `<path d="${curvePathD}" fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="8" stroke-linecap="butt" pointer-events="none" />` : ""}
            <path data-arrow-id="${a.id}" d="${curvePathD}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="butt" ${isDashed ? 'stroke-dasharray="7 5"' : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
            ${showEndpoints ? `
              <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
              ${curveHandlesHtml}
              <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ` : ""}
            ${tailHtml}
          </g>`;
      }
      const rc = noHead ? { x2: a.x2, y2: a.y2 } : this.getArrowRenderEnd(a.x1, a.y1, a.x2, a.y2, sw);
      return `
        <g>
          <line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${a.x2}" y2="${a.y2}" stroke="transparent" stroke-width="18" style="cursor:move; pointer-events:stroke;" />
          ${isSel ? `<line x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="#2563eb" stroke-opacity="0.3" stroke-width="8" stroke-linecap="butt" pointer-events="none" />` : ""}
          <line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="${hex}" stroke-width="${sw}" stroke-linecap="butt" ${isDashed ? 'stroke-dasharray="7 5"' : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
          ${showEndpoints ? `
            <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
          ` : ""}
          ${tailHtml}
        </g>`;
    }).join("");

    let groupOutlinesHtml = "";
    const renderedGroupIds = new Set();
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item?.groupId || renderedGroupIds.has(item.groupId)) continue;
      renderedGroupIds.add(item.groupId);
      const members = this.getGroupMembers(item.groupId);
      if (members.length < 2) continue;
      let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
      for (const m of members) {
        const mi = this.findItem(m.kind, m.id);
        const b = mi ? this.getElementBox(m.kind, mi) : null;
        if (!b) continue;
        gMinX = Math.min(gMinX, b.minX);
        gMinY = Math.min(gMinY, b.minY);
        gMaxX = Math.max(gMaxX, b.maxX);
        gMaxY = Math.max(gMaxY, b.maxY);
      }
      if (Number.isFinite(gMinX)) {
        groupOutlinesHtml += `<rect x="${gMinX - 8}" y="${gMinY - 8}" width="${(gMaxX - gMinX) + 16}" height="${(gMaxY - gMinY) + 16}" rx="10" fill="none" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none" />`;
      }
    }

    svg.innerHTML = defsHtml + groupOutlinesHtml + strokesHtml + arrowsHtml + `<g id="board-anchor-overlay" pointer-events="none">${this.anchorPreviewHtml || ""}</g><g id="board-guides-overlay" pointer-events="none">${this.alignGuidesHtml || ""}</g>`;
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
        shapeStyles = `background:${isNeutral ? "transparent" : pal.bg}; border:${isNeutral ? "1.5px dashed rgba(148,163,184,0.45)" : `1.5px solid ${pal.border}`}; color:${pal.text}; border-radius:10px;`;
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

      const { align, valign, fontSize } = this.getNodeTextProps(n);
      const justifyMap = { top: "flex-start", middle: "center", bottom: "flex-end" };
      const mt = valign === "middle" || valign === "bottom" ? "auto" : "0";
      const mb = valign === "middle" || valign === "top" ? "auto" : "0";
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
              style="display:flex; flex-direction:column; justify-content:${justifyMap[valign] || "flex-start"}; text-align:${align}; font-size:${fontSize}px;">
              <div class="w-full${hasText && isMdNode ? " board-md" : ""}" style="margin-top:${mt}; margin-bottom:${mb};">${renderedContent}</div>
            </div>
          `}
          ${showHandles && !isEditing ? handles.map(h => `
            <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
          `).join("") : ""}
        </div>
      `;
    }).join("");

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

    this.renderContextBar();
  },

  beginNodeEdit(nodeId, force = false) {
    if (!force && Date.now() < (this._suppressNextNodeDblClickUntil || 0)) return;
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type === "image") return;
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
      html = `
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
        } else {
          html = `
            ${Object.entries(this.COLORS).map(([key, c]) => `
              <button type="button" onclick="BoardEditor.setSelectedColor('${key}')" title="${c.label}"
                class="w-4 h-4 rounded-full border ${node.color === key ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-slate-300 dark:border-slate-600'}"
                style="background:${c.swatch};"></button>
            `).join("")}
            <div class="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></div>
            <button type="button" onclick="BoardEditor.beginNodeEdit('${node.id}')" title="Editar texto / LaTeX"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Editar</button>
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

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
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

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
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
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  copySelected() {
    if (!this.board || !this.selectedItems.length) return;
    const expanded = this.expandGroupSelection(this.selectedItems);
    const nodes = [];
    const arrows = [];
    const strokes = [];

    for (const sel of expanded) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item) continue;
      const clone = JSON.parse(JSON.stringify(item));
      if (sel.kind === "node") nodes.push(clone);
      else if (sel.kind === "arrow") arrows.push(clone);
      else if (sel.kind === "stroke") strokes.push(clone);
    }

    const totalCount = nodes.length + arrows.length + strokes.length;
    if (!totalCount) return;

    this.clipboard = {
      nodes,
      arrows,
      strokes,
      totalCount,
      pasteCount: 0
    };
    this.clipboardPreferBoard = true;
    showToast(
      totalCount === 1 ? "1 elemento copiado." : `${totalCount} elementos copiados.`,
      "info"
    );
  },

  pasteFromClipboard() {
    if (!this.board || !this.clipboard || !this.clipboard.totalCount) return;
    this.pushHistory();
    this.clipboard.pasteCount += 1;
    const offset = 28 * this.clipboard.pasteCount;

    const nodeIdMap = new Map();
    const groupIdMap = new Map();
    const mapGroupId = (oldGid) => {
      if (!oldGid) return undefined;
      if (!groupIdMap.has(oldGid)) groupIdMap.set(oldGid, this.genId("grp"));
      return groupIdMap.get(oldGid);
    };

    const newSelection = [];

    for (const src of this.clipboard.nodes) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = this.genId("node");
      nodeIdMap.set(src.id, newId);
      copy.id = newId;
      copy.x = Math.round((copy.x || 0) + offset);
      copy.y = Math.round((copy.y || 0) + offset);
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.nodes.push(copy);
      newSelection.push({ kind: "node", id: newId });
    }

    for (const src of this.clipboard.arrows) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = this.genId("arr");
      copy.id = newId;
      copy.x1 = Math.round((copy.x1 || 0) + offset);
      copy.y1 = Math.round((copy.y1 || 0) + offset);
      copy.x2 = Math.round((copy.x2 || 0) + offset);
      copy.y2 = Math.round((copy.y2 || 0) + offset);
      if (Array.isArray(copy.waypoints)) {
        copy.waypoints = copy.waypoints.map(w => ({ x: Math.round(w.x + offset), y: Math.round(w.y + offset) }));
      }
      if (Array.isArray(copy.curvePoints)) {
        copy.curvePoints = copy.curvePoints.map(p => ({ x: Math.round(p.x + offset), y: Math.round(p.y + offset) }));
      }
      if (copy.startBind?.nodeId) {
        if (nodeIdMap.has(copy.startBind.nodeId)) {
          copy.startBind.nodeId = nodeIdMap.get(copy.startBind.nodeId);
        } else {
          delete copy.startBind;
        }
      }
      if (copy.endBind?.nodeId) {
        if (nodeIdMap.has(copy.endBind.nodeId)) {
          copy.endBind.nodeId = nodeIdMap.get(copy.endBind.nodeId);
        } else {
          delete copy.endBind;
        }
      }
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.arrows.push(copy);
      newSelection.push({ kind: "arrow", id: newId });
    }

    for (const src of this.clipboard.strokes) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = this.genId("stk");
      copy.id = newId;
      if (Array.isArray(copy.points)) {
        copy.points = copy.points.map(([px, py]) => [Number((px + offset).toFixed(1)), Number((py + offset).toFixed(1))]);
      }
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.strokes.push(copy);
      newSelection.push({ kind: "stroke", id: newId });
    }

    this.selectedItems = this.expandGroupSelection(newSelection);
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast(
      newSelection.length === 1 ? "1 elemento colado." : `${newSelection.length} elementos colados.`,
      "success"
    );
  },

  duplicateSelected() {
    const single = this.getSingleSelected();
    if (single?.kind !== "node") return;
    const src = this.board.nodes.find(item => item.id === single.id);
    if (!src) return;
    this.pushHistory();
    const copy = { ...src, id: this.genId("node"), x: src.x + 28, y: src.y + 28 };
    this.board.nodes.push(copy);
    this.setSingleSelected("node", copy.id);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  deleteSelected() {
    if (!this.selectedItems.length || !this.board) return;
    this.pushHistory();
    const nodeIds = new Set(this.selectedItems.filter(s => s.kind === "node").map(s => s.id));
    const arrowIds = new Set(this.selectedItems.filter(s => s.kind === "arrow").map(s => s.id));
    const strokeIds = new Set(this.selectedItems.filter(s => s.kind === "stroke").map(s => s.id));
    if (nodeIds.size) this.board.nodes = this.board.nodes.filter(n => !nodeIds.has(n.id));
    if (arrowIds.size) this.board.arrows = this.board.arrows.filter(a => !arrowIds.has(a.id));
    if (strokeIds.size) this.board.strokes = this.board.strokes.filter(s => !strokeIds.has(s.id));
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
  },

  confirmClear() {
    if (!this.board) return;
    if (!this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length) {
      showToast("A lousa já está vazia.", "info");
      return;
    }
    this.pushHistory();
    this.board.nodes = [];
    this.board.arrows = [];
    this.board.strokes = [];
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Lousa limpa (use Desfazer para restaurar).", "info");
  }
};
