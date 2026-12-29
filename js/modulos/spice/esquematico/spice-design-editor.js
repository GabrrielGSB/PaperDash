/* =========================================================================
   SPICE Studio — spice-design-editor.js
   Janela flutuante arrastável e redimensionável de edição CAD de símbolos
   de componentes, REUTILIZANDO explicitamente os métodos CAD da Lousa
   (js/modulos/lousa/desenho-tecnico/board-cad.js e js/modulos/lousa/edicao/board-custom-shapes.js)
   em um cadHost isolado (sem alterar a Lousa do usuário).
   Exposto em window.SpiceDesignEditor (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const PORT_GRID = 20;
  const ROLE_META = {
    input: { label: "Entrada", color: "#2563eb" },
    output: { label: "Saída", color: "#16a34a" },
    config: { label: "Config.", color: "#d97706" }
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const genId = (p) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const esc = (v) => escapeHtml(v);

  function snapToGrid(v, grid = PORT_GRID) {
    const g = Math.max(1, Number(grid) || PORT_GRID);
    return (Math.round((Number(v) || 0) / g) * g) || 0;
  }

  function hasBoardCadReady() {
    const be = root.BoardEditor;
    return !!(be && typeof be.computeArcFrom3Points === "function" && typeof be.buildCadShapeSvgMarkup === "function");
  }

  async function ensureBoardCadLoaded() {
    if (hasBoardCadReady()) return true;
    const loader = typeof root.loadScriptOnce === "function" ? root.loadScriptOnce : null;
    if (!loader) return false;
    try {
      if (!root.BoardEditor) await loader("./js/modulos/lousa/board-editor.js");
      if (!root.BoardEditor?.computeCustomElementsTightBounds) {
        await loader("./js/modulos/lousa/edicao/board-custom-shapes.js");
      }
      if (!root.BoardEditor?.computeArcFrom3Points || !root.BoardEditor?.buildCadShapeSvgMarkup) {
        await loader("./js/modulos/lousa/desenho-tecnico/board-cad.js");
      }
    } catch (e) {
      console.warn("SpiceDesignEditor: falha ao carregar CAD da Lousa:", e);
    }
    return hasBoardCadReady();
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /* Host isolado que reutiliza os métodos CAD reais de BoardEditor sem mutar BoardEditor.board */
  function createCadHost(initialShapes, snapStep = 10) {
    const be = root.BoardEditor || {};
    const host = {
      board: {
        cadShapes: (Array.isArray(initialShapes) ? clone(initialShapes) : []).map((s, idx) => ({
          id: s.id || `cad_${idx}_${Date.now().toString(36).slice(-3)}`,
          cadKind: s.cadKind || s.kind || "line",
          width: Number(s.strokeWidth ?? s.width ?? 2),
          colorId: "ink",
          dashed: !!s.dashed,
          ...s
        })),
        nodes: [],
        arrows: [],
        strokes: [],
        viewport: { panX: 0, panY: 0, zoom: 1 }
      },
      cadOrtho: false,
      cadOsnap: {
        enabled: true,
        endpoint: true,
        midpoint: true,
        center: true,
        intersection: true,
        perpendicular: true
      },
      cadPolygonSides: 6,
      cadDraft: null,
      cadHoverSnap: null,
      drawColorId: "ink",
      drawWidth: 2,
      snapEnabled: true,
      snapStep,
      snap(v) { return snapToGrid(v, this.snapStep); },
      _cadRound(v) { return Math.round((Number(v) || 0) * 100) / 100; },
      _parseCadNumeric(str) {
        if (typeof str !== "string") return null;
        const trimmed = str.trim().replace(",", ".");
        if (!trimmed || trimmed === "-" || trimmed === "+" || trimmed === "." || trimmed === "-." || trimmed === "+.") return null;
        const num = Number(trimmed);
        return Number.isFinite(num) ? num : null;
      },
      _intersectSegments: be._intersectSegments
        ? be._intersectSegments.bind(null)
        : (s1, s2) => {
          const [x1, y1, x2, y2] = s1;
          const [x3, y3, x4, y4] = s2;
          const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
          if (Math.abs(denom) < 1e-6) return null;
          const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
          const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
          if (t < -1e-4 || t > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
          return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
        },
      pointToSegmentDist,
      resolveStrokeHex: () => "currentColor",
      isDarkMode: () => typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
      genId
    };

    const delegated = [
      "computeArcFrom3Points",
      "sampleCadArcPoints",
      "computeRegularPolygonPoints",
      "getCadShapeSegments",
      "getCadShapeBox",
      "translateCadShape",
      "cloneCadShape",
      "isPointNearCadShape",
      "findCadSnapPoint",
      "applyCadOrtho",
      "computeCadDraftGeometry",
      "buildCadShapeSvgMarkup",
      "_renderCadSnapMarker",
      "renderCadOverlaySvg",
      "computeCustomElementsTightBounds"
    ];
    for (const m of delegated) {
      if (typeof be[m] === "function") {
        host[m] = be[m].bind(host);
      }
    }
    return host;
  }

  let activeWin = null;
  const frame = () => root.SpiceModelCodeEditor.frame; // a moldura das janelas de modelo

  function closeExisting(origin) {
    const win = activeWin;
    if (!win) return;
    activeWin = null;
    win._cleanup?.();
    win.removeAttribute("id");
    win.style.pointerEvents = "none";
    const motion = frame().fly(win, origin, true);
    if (motion) motion.onfinish = () => win.remove(); else win.remove();
  }

  const CAD_TOOLS = [
    { id: "select", label: "Selecionar", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 4l6 15 2.4-6.2L19.6 10.4 5 4z"/>` },
    { id: "cad:line", label: "Linha (CAD)", icon: `<line x1="5" y1="19" x2="19" y2="5" stroke-linecap="round"/><circle cx="5" cy="19" r="1.8" fill="currentColor"/><circle cx="19" cy="5" r="1.8" fill="currentColor"/>` },
    { id: "cad:polyline", label: "Polilinha (Enter finaliza, C fecha)", icon: `<polyline points="4,17 9,7 15,15 20,6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4" cy="17" r="1.4" fill="currentColor"/><circle cx="20" cy="6" r="1.4" fill="currentColor"/>` },
    { id: "cad:rect", label: "Retângulo 2 Pontos", icon: `<rect x="5" y="6" width="14" height="12" rx="0.5"/><circle cx="5" cy="6" r="1.5" fill="currentColor"/><circle cx="19" cy="18" r="1.5" fill="currentColor"/>` },
    { id: "cad:circle", label: "Círculo (Centro + Raio)", icon: `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>` },
    { id: "cad:arc", label: "Arco 3 Pontos", icon: `<path stroke-linecap="round" d="M5 17a9 9 0 0114 0"/><circle cx="5" cy="17" r="1.4" fill="currentColor"/><circle cx="12" cy="8.5" r="1.4" fill="currentColor"/><circle cx="19" cy="17" r="1.4" fill="currentColor"/>` },
    { id: "cad:polygon", label: "Polígono Regular", icon: `<polygon points="12,3.5 19.4,7.8 19.4,16.2 12,20.5 4.6,16.2 4.6,7.8" stroke-linejoin="round"/>` },
    { id: "cad:dimension", label: "Cota / Medição", icon: `<path stroke-linecap="round" d="M4 16h16M4 12v8M20 12v8M8 10h8"/>` }
  ];

  async function open(item, opts = {}) {
    if (!item || !root.SpiceModelsExplorer) return null;
    const origin = frame().openerRect();
    await ensureBoardCadLoaded();
    const { BTN, svgIcon } = frame(), SMALL = `${BTN} is-small`, ICON = SMALL.replace(" is-wide", "");
    const EXP = root.SpiceModelsExplorer;
    const freshItem = EXP.findItem(item.id) || item;
    closeExisting();

    let savedName = freshItem.name || "NOVO_DESIGN";
    const cadHost = createCadHost(freshItem.shapes || [], 10);
    let ports = EXP.normalizeDesignPorts(freshItem.ports || []);
    let labelAnchor = freshItem.labelAnchor ? clone(freshItem.labelAnchor) : { x: 24, y: -4, anchor: "start" };
    let valueAnchor = freshItem.valueAnchor ? clone(freshItem.valueAnchor) : { x: 24, y: 9, anchor: "start" };

    let activeTool = "select"; // select | cad:* | port:input | port:output | port:config | anchor:label | anchor:value
    let selectedShapeId = null;
    let selectedPortId = null;
    let draggingState = null; // { kind: "shape"|"port"|"anchor"|"pan", ... }
    let previewGridMode = false;
    let dirty = false;
    // Símbolos grandes já abrem inteiros na tela
    let zoom = Math.min(2.6, 200 / Math.max(...ports.map(p => Math.max(Math.abs(p.x), Math.abs(p.y))), 1));
    let panX = 0;
    let panY = 0;
    const undoStack = [];
    const redoStack = [];

    const snapshot = () => JSON.stringify({
      shapes: cadHost.board.cadShapes,
      ports,
      labelAnchor,
      valueAnchor
    });

    const pushUndo = () => {
      const s = snapshot();
      if (undoStack[undoStack.length - 1] === s) return;
      undoStack.push(s);
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0;
    };

    const restoreSnapshot = (s) => {
      try {
        const d = JSON.parse(s);
        cadHost.board.cadShapes = d.shapes || [];
        ports = d.ports || [];
        labelAnchor = d.labelAnchor || { x: 24, y: -4, anchor: "start" };
        valueAnchor = d.valueAnchor || { x: 24, y: 9, anchor: "start" };
        selectedShapeId = null;
        selectedPortId = null;
        markDirty(true);
        renderCanvas();
        renderPortsList();
      } catch (_) { }
    };

    const win = document.createElement("div");
    win.id = "spice-design-editor-win";
    win.className = "spice-float-win spice-examples-win spice-code-ed-win spice-design-ed-win";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", `Editor de Design — ${savedName}`);

    win.innerHTML = `
      <div class="spice-float-head spice-design-ed-head">
        <div class="files-win-title spice-code-ed-title">
          ${svgIcon('<path d="M4 20l4-1 11-11a2 2 0 0 0-3-3L5 16zM13.500 6.500l4 4"/>')}<span>Design</span>
          <input type="text" class="spice-code-ed-name-inp" data-role="name-inp" value="${esc(savedName)}" aria-label="Nome do design" spellcheck="false" autocomplete="off" />
          <span class="files-win-module">SPICE</span>
          <span class="spice-code-ed-dirty hidden" data-role="dirty">● alterado</span>
        </div>
        <button type="button" class="files-win-close" data-role="head-close" title="Fechar janela" aria-label="Fechar janela"></button>
      </div>

      <div class="spice-design-ed-toolbar">
        <div class="spice-design-ed-toolgroup" data-role="cad-tools">
          ${CAD_TOOLS.map(t => `
            <button type="button" class="${ICON}${t.id === activeTool ? " is-active" : ""}" data-tool="${t.id}" title="${esc(t.label)}" aria-label="${esc(t.label)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${t.icon}</svg>
            </button>
          `).join("")}
        </div>
        <div class="spice-design-ed-sep"></div>
        <div class="spice-design-ed-toolgroup">
          <button type="button" class="${SMALL} spice-design-port-btn is-input" data-tool="port:input" title="Adicionar Porta de Entrada (grade 20px)"><i></i>Entrada</button>
          <button type="button" class="${SMALL} spice-design-port-btn is-output" data-tool="port:output" title="Adicionar Porta de Saída (grade 20px)"><i></i>Saída</button>
          <button type="button" class="${SMALL} spice-design-port-btn is-config" data-tool="port:config" title="Adicionar Porta de Configuração (grade 20px)"><i></i>Config</button>
        </div>
        <div class="spice-design-ed-sep"></div>
        <div class="spice-design-ed-toolgroup">
          <button type="button" class="${SMALL}" data-tool="anchor:label" title="Posicionar âncora do nome (ex: R1)">R1</button>
          <button type="button" class="${SMALL}" data-tool="anchor:value" title="Posicionar âncora do valor (ex: 1k)">1k</button>
          <button type="button" class="${ICON}" data-role="del-sel" title="Excluir elemento selecionado (Delete)" aria-label="Excluir">${svgIcon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>')}</button>
        </div>
        <div class="spice-design-ed-toolgroup">
          <button type="button" class="${ICON}" data-role="undo" title="Desfazer (Ctrl+Z)" aria-label="Desfazer">${svgIcon('<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4"/>')}</button>
          <button type="button" class="${ICON}" data-role="redo" title="Refazer (Ctrl+Y)" aria-label="Refazer">${svgIcon('<path d="M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h4"/>')}</button>
          <button type="button" class="${SMALL}" data-role="ortho" title="Só linhas retas, na horizontal e na vertical (F8)">Ortho</button>
          <button type="button" class="${SMALL} is-active" data-role="osnap" title="Grudar nas pontas e nos centros do desenho">Osnap</button>
          <select class="spice-design-ed-sel" data-role="snap-step" data-menu-min="110" title="Passo da grade ao desenhar">
            <option value="5">Grade 5</option>
            <option value="10" selected>Grade 10</option>
            <option value="20">Grade 20</option>
          </select>
        </div>
      </div>

      <div class="spice-design-ed-body">
        <div class="spice-design-ed-canvas-wrap" data-role="canvas-wrap">
          <svg class="spice-design-ed-svg" data-role="svg" tabindex="0">
            <defs>
              <pattern id="spice-des-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" stroke-opacity="0.1" stroke-width="0.6"/>
                <circle cx="0" cy="0" r="1.2" fill="currentColor" fill-opacity="0.28"/>
              </pattern>
            </defs>
            <g data-role="world">
              <rect x="-2000" y="-2000" width="4000" height="4000" fill="url(#spice-des-grid)"/>
              <line x1="-2000" y1="0" x2="2000" y2="0" stroke="#6366f1" stroke-opacity="0.28" stroke-width="0.7" stroke-dasharray="3 3"/>
              <line x1="0" y1="-2000" x2="0" y2="2000" stroke="#6366f1" stroke-opacity="0.28" stroke-width="0.7" stroke-dasharray="3 3"/>
              <g data-layer="shapes"></g>
              <g data-layer="cad-overlay"></g>
              <g data-layer="anchors"></g>
              <g data-layer="ports"></g>
            </g>
          </svg>
          <div class="spice-design-hud hidden" data-role="hud"></div>
        </div>

        <aside class="spice-design-ed-side">
          <div class="spice-code-ed-sec-title">Portas</div>
          <div class="spice-design-side-warn hidden" data-role="pin-warn"></div>
          <div class="spice-design-ports-list" data-role="ports-list"></div>
          <div class="spice-design-port-editor hidden" data-role="port-editor"></div>
          <div class="spice-design-side-preview">
            <div class="spice-code-ed-sec-title">Tamanho real</div>
            <div class="spice-design-mini-preview" data-role="mini-preview"></div>
          </div>
        </aside>
      </div>

      <div class="spice-code-ed-foot">
        <div class="spice-design-ed-foot-left">
          <button type="button" class="${SMALL}" data-role="test-grid">Testar encaixe na grade</button>
          <span class="spice-code-ed-hint" data-role="coords">X: 0  Y: 0</span>
        </div>
        <div class="spice-code-ed-btns">
          <button type="button" class="${SMALL}" data-role="exit">Sair</button>
          <button type="button" class="${SMALL}" data-active="true" data-role="save">Salvar</button>
        </div>
      </div>
    `;

    document.body.appendChild(win);
    activeWin = win;

    const nameInp = win.querySelector('[data-role="name-inp"]');
    const dirtyBadge = win.querySelector('[data-role="dirty"]');
    const canvasWrap = win.querySelector('[data-role="canvas-wrap"]');
    const svg = win.querySelector('[data-role="svg"]');
    const world = win.querySelector('[data-role="world"]');
    const layerShapes = win.querySelector('[data-layer="shapes"]');
    const layerOverlay = win.querySelector('[data-layer="cad-overlay"]');
    const layerAnchors = win.querySelector('[data-layer="anchors"]');
    const layerPorts = win.querySelector('[data-layer="ports"]');
    const hudEl = win.querySelector('[data-role="hud"]');
    const coordsEl = win.querySelector('[data-role="coords"]');
    const portsListEl = win.querySelector('[data-role="ports-list"]');
    const portEditorEl = win.querySelector('[data-role="port-editor"]');
    const pinWarnEl = win.querySelector('[data-role="pin-warn"]');
    const miniPreviewEl = win.querySelector('[data-role="mini-preview"]');
    const orthoBtn = win.querySelector('[data-role="ortho"]');
    const osnapBtn = win.querySelector('[data-role="osnap"]');
    const snapSel = win.querySelector('[data-role="snap-step"]');

    frame().settle(win, 940, 620, 580, 400);
    if (typeof initCustomSelects === "function") initCustomSelects(win.querySelector(".spice-design-ed-toolbar")); // a lista do app

    function markDirty(next) {
      dirty = !!next;
      dirtyBadge.classList.toggle("hidden", !dirty);
    }

    function setTool(tool) {
      activeTool = tool;
      cadHost.cadDraft = null;
      cadHost.cadHoverSnap = null;
      hudEl.classList.add("hidden");
      win.querySelectorAll("[data-tool]").forEach(b => {
        b.classList.toggle("is-active", b.dataset.tool === tool);
      });
      svg.style.cursor = tool === "select" ? "default" : "crosshair";
      renderCanvas();
    }

    function applyViewport() {
      // client*, e não a medida na tela, que muda durante a animação de abrir
      const cx = (canvasWrap.clientWidth || 560) / 2 + panX;
      const cy = (canvasWrap.clientHeight || 400) / 2 + panY;
      cadHost.board.viewport = { panX: cx, panY: cy, zoom };
      world.setAttribute("transform", `translate(${cx},${cy}) scale(${zoom})`);
    }

    function clientToWorld(clientX, clientY) {
      const r = svg.getBoundingClientRect();
      const cx = (r.width || 560) / 2 + panX;
      const cy = (r.height || 400) / 2 + panY;
      return {
        x: (clientX - r.left - cx) / zoom,
        y: (clientY - r.top - cy) / zoom
      };
    }

    function resolveCadPoint(clientX, clientY, origin = null, shiftKey = false) {
      const raw = clientToWorld(clientX, clientY);
      const snap = cadHost.findCadSnapPoint
        ? cadHost.findCadSnapPoint(raw.x, raw.y, { origin, tolScreen: 12 })
        : null;
      if (snap) return { x: snap.x, y: snap.y, snap };
      const base = { x: cadHost.snap(raw.x), y: cadHost.snap(raw.y) };
      const pt = (origin && cadHost.applyCadOrtho) ? cadHost.applyCadOrtho(origin, base, shiftKey) : base;
      return { x: pt.x, y: pt.y, snap: null };
    }

    function updateHud() {
      const d = cadHost.cadDraft;
      if (!d) {
        hudEl.classList.add("hidden");
        return;
      }
      const geom = cadHost.computeCadDraftGeometry?.();
      let txt = "";
      if ((d.tool === "cad:line" || d.tool === "cad:polyline" || d.tool === "cad:dimension") && geom) {
        const l = d.inputBuf0 !== "" ? d.inputBuf0 : geom.len.toFixed(1);
        const a = d.inputBuf1 !== "" ? d.inputBuf1 : geom.angleDeg.toFixed(1);
        txt = `L: ${l}px  ∠: ${a}°${d.tool === "cad:polyline" ? `  (${d.points.length} pts · C fecha)` : ""}`;
      } else if (d.tool === "cad:rect" && geom) {
        txt = `L: ${d.inputBuf0 !== "" ? d.inputBuf0 : geom.w.toFixed(1)}px  A: ${d.inputBuf1 !== "" ? d.inputBuf1 : geom.h.toFixed(1)}px`;
      } else if ((d.tool === "cad:circle" || d.tool === "cad:polygon") && geom) {
        txt = `R: ${d.inputBuf0 !== "" ? d.inputBuf0 : geom.r.toFixed(1)}px`;
      } else if (d.tool === "cad:arc") {
        txt = d.points.length === 1 ? "Arco 2/3: ponto na curva" : "Arco 3/3: ponto final";
      }
      if (cadHost.cadOrtho || d.shiftKey) txt += "  [ORTHO]";
      if (d.snap) txt += `  [${d.snap.kind.toUpperCase()}]`;
      hudEl.textContent = txt;
      hudEl.classList.toggle("hidden", !txt);
    }

    function renderMiniPreview() {
      const body = EXP.compileDesignSvg(cadHost.board.cadShapes);
      const dots = ports.map(p => {
        const col = ROLE_META[p.role]?.color || "#64748b";
        return `<circle cx="${p.x}" cy="${p.y}" r="3.4" fill="${col}"/>`;
      }).join("");
      miniPreviewEl.innerHTML = `<svg viewBox="${root.SpiceSymbols?.fitViewBox?.(ports, 56) || "-56 -56 112 112"}" width="96" height="96">${body}${dots}</svg>`;
    }

    function renderCanvas() {
      applyViewport();
      // Formas CAD (usando BoardEditor.buildCadShapeSvgMarkup quando disponível)
      const shapesMarkup = cadHost.board.cadShapes.map(s => {
        const isSel = s.id === selectedShapeId;
        if (cadHost.buildCadShapeSvgMarkup && !["path", "text"].includes(s.cadKind || s.kind)) {
          return cadHost.buildCadShapeSvgMarkup(
            { ...s, cadKind: s.cadKind || s.kind, width: Number(s.strokeWidth ?? s.width ?? 2) },
            { forBoard: true, isSelected: isSel, overrideStrokeHex: isSel ? "#4f46e5" : "currentColor" }
          );
        }
        const single = EXP.compileDesignSvg([s]);
        return `<g data-cad-id="${esc(s.id)}" style="cursor:pointer;color:${isSel ? "#4f46e5" : "inherit"}">${single}</g>`;
      }).join("");
      layerShapes.innerHTML = shapesMarkup;

      // Overlay CAD (rascunho + OSNAP)
      if (cadHost.renderCadOverlaySvg) {
        layerOverlay.innerHTML = cadHost.renderCadOverlaySvg();
      } else {
        layerOverlay.innerHTML = "";
      }

      // Âncoras de rótulo
      layerAnchors.innerHTML = `
        <g data-anchor="label" transform="translate(${labelAnchor.x},${labelAnchor.y})" style="cursor:grab;opacity:${previewGridMode ? 1 : 0.72}">
          <text font-size="6.5" font-weight="700" fill="#6366f1" font-family="ui-monospace,monospace">R1</text>
        </g>
        <g data-anchor="value" transform="translate(${valueAnchor.x},${valueAnchor.y})" style="cursor:grab;opacity:${previewGridMode ? 1 : 0.72}">
          <text font-size="5.5" fill="#64748b" font-family="ui-monospace,monospace">1k</text>
        </g>
      `;

      // Portas tipadas
      layerPorts.innerHTML = ports.map((p, idx) => {
        const col = ROLE_META[p.role]?.color || "#64748b";
        const isSel = p.id === selectedPortId;
        const onGrid = (p.x % PORT_GRID === 0) && (p.y % PORT_GRID === 0);
        return `
          <g data-port-id="${esc(p.id)}" transform="translate(${p.x},${p.y})" style="cursor:grab">
            ${previewGridMode ? `<circle r="8" fill="none" stroke="${onGrid ? "#16a34a" : "#dc2626"}" stroke-width="0.9" stroke-dasharray="2 1.5"/>` : ""}
            ${isSel ? `<circle r="6.8" fill="none" stroke="${col}" stroke-width="1.4" opacity="0.7"/>` : ""}
            ${p.role === "config"
              ? `<rect x="-3.6" y="-3.6" width="7.2" height="7.2" transform="rotate(45)" fill="${col}" stroke="#fff" stroke-width="1"/>`
              : `<circle r="4.2" fill="${col}" stroke="#fff" stroke-width="1.2"/>`}
            <text y="-6.5" text-anchor="middle" font-size="5.2" font-weight="700" fill="${col}" font-family="ui-monospace,monospace">${idx}:${esc(p.name)}</text>
          </g>
        `;
      }).join("");

      renderMiniPreview();
    }

    function renderPortEditor() {
      const p = ports.find(x => x.id === selectedPortId);
      if (!p) {
        portEditorEl.classList.add("hidden");
        portEditorEl.innerHTML = "";
        return;
      }
      portEditorEl.classList.remove("hidden");
      portEditorEl.innerHTML = `
        <div class="spice-code-ed-sec-title">Editar Porta</div>
        <label class="spice-design-field"><span>Nome</span><input type="text" data-pe="name" value="${esc(p.name)}" /></label>
        <label class="spice-design-field"><span>Tipo</span>
          <select data-pe="role" class="w-full">
            <option value="input" ${p.role === "input" ? "selected" : ""}>Entrada (azul)</option>
            <option value="output" ${p.role === "output" ? "selected" : ""}>Saída (verde)</option>
            <option value="config" ${p.role === "config" ? "selected" : ""}>Configuração (âmbar)</option>
          </select>
        </label>
        ${p.role === "config" ? `<label class="spice-design-field"><span>Valor padrão</span><input type="text" data-pe="defaultValue" value="${esc(p.defaultValue || "")}" placeholder="ex: 2.5" /></label>` : ""}
        <div class="spice-code-ed-hint">Posição (grade 20px): X=${p.x}, Y=${p.y}</div>
      `;
      const nameE = portEditorEl.querySelector('[data-pe="name"]');
      const roleE = portEditorEl.querySelector('[data-pe="role"]');
      const defE = portEditorEl.querySelector('[data-pe="defaultValue"]');
      if (typeof initCustomSelects === "function") initCustomSelects(portEditorEl);
      nameE.onkeydown = (e) => e.stopPropagation();
      nameE.oninput = () => {
        p.name = nameE.value.trim() || p.name;
        markDirty(true);
        renderPortsList();
        renderCanvas();
      };
      roleE.onchange = () => {
        pushUndo();
        p.role = roleE.value;
        markDirty(true);
        renderPortsList();
        renderPortEditor();
        renderCanvas();
      };
      if (defE) {
        defE.onkeydown = (e) => e.stopPropagation();
        defE.oninput = () => {
          p.defaultValue = defE.value;
          markDirty(true);
        };
      }
    }

    function renderPortsList() {
      const curName = nameInp.value.trim() || savedName;
      const codeItem = EXP.findModelCodeByName(curName);
      if (codeItem && codeItem.spiceKind === "subckt" && Array.isArray(codeItem.extractedPins) && codeItem.extractedPins.length !== ports.length) {
        pinWarnEl.classList.remove("hidden");
        pinWarnEl.textContent = `⚠ .subckt "${codeItem.name}" declara ${codeItem.extractedPins.length} pino(s), mas este design tem ${ports.length} porta(s).`;
      } else {
        pinWarnEl.classList.add("hidden");
      }

      if (!ports.length) {
        portsListEl.innerHTML = `<div class="spice-code-ed-hint">Nenhuma porta ainda. Use Entrada, Saída ou Config, na barra de cima.</div>`;
        return;
      }

      portsListEl.innerHTML = ports.map((p, idx) => {
        const meta = ROLE_META[p.role] || ROLE_META.input;
        return `
          <div class="spice-design-port-row${p.id === selectedPortId ? " is-selected" : ""}" data-row-id="${esc(p.id)}">
            <span class="spice-design-port-dot" style="background:${meta.color}"></span>
            <span class="spice-design-port-lbl"><strong>${idx}:</strong> ${esc(p.name)} <small>(${meta.label})</small></span>
            <div class="spice-design-port-btns">
              <button type="button" data-act="up" ${idx === 0 ? "disabled" : ""} title="Subir ordem">↑</button>
              <button type="button" data-act="down" ${idx === ports.length - 1 ? "disabled" : ""} title="Descer ordem">↓</button>
              <button type="button" data-act="del" title="Remover">✕</button>
            </div>
          </div>
        `;
      }).join("");

      portsListEl.querySelectorAll(".spice-design-port-row").forEach(row => {
        const pid = row.dataset.rowId;
        const idx = ports.findIndex(x => x.id === pid);
        row.onclick = () => {
          selectedPortId = pid;
          selectedShapeId = null;
          renderPortsList();
          renderPortEditor();
          renderCanvas();
        };
        row.querySelector('[data-act="up"]').onclick = (e) => {
          e.stopPropagation();
          if (idx <= 0) return;
          pushUndo();
          [ports[idx - 1], ports[idx]] = [ports[idx], ports[idx - 1]];
          ports.forEach((p, i) => { p.order = i; });
          markDirty(true);
          renderPortsList();
          renderCanvas();
        };
        row.querySelector('[data-act="down"]').onclick = (e) => {
          e.stopPropagation();
          if (idx >= ports.length - 1) return;
          pushUndo();
          [ports[idx + 1], ports[idx]] = [ports[idx], ports[idx + 1]];
          ports.forEach((p, i) => { p.order = i; });
          markDirty(true);
          renderPortsList();
          renderCanvas();
        };
        row.querySelector('[data-act="del"]').onclick = (e) => {
          e.stopPropagation();
          pushUndo();
          ports = ports.filter(p => p.id !== pid);
          ports.forEach((p, i) => { p.order = i; });
          if (selectedPortId === pid) selectedPortId = null;
          markDirty(true);
          renderPortsList();
          renderPortEditor();
          renderCanvas();
        };
      });
    }

    function commitShape(payload) {
      pushUndo();
      const s = {
        id: genId("cad"),
        colorId: "ink",
        width: 2,
        strokeWidth: 2,
        dashed: false,
        ...payload
      };
      cadHost.board.cadShapes.push(s);
      cadHost.cadDraft = null;
      cadHost.cadHoverSnap = null;
      selectedShapeId = s.id;
      hudEl.classList.add("hidden");
      markDirty(true);
      renderCanvas();
    }

    function finishPolyline(closed = false) {
      const d = cadHost.cadDraft;
      if (!d || d.tool !== "cad:polyline") return;
      const pts = (d.points || []).map(p => [cadHost._cadRound(p.x), cadHost._cadRound(p.y)]);
      if (pts.length < 2 || (closed && pts.length < 3)) {
        cadHost.cadDraft = null;
        hudEl.classList.add("hidden");
        renderCanvas();
        return;
      }
      commitShape({ cadKind: "polyline", kind: "polyline", points: pts, closed: !!closed });
    }

    /* ---------------- Eventos de mouse / teclado ---------------- */
    svg.addEventListener("pointerdown", (e) => {
      svg.focus({ preventScroll: true });
      if (e.button === 1) {
        e.preventDefault();
        draggingState = { kind: "pan", startX: e.clientX, startY: e.clientY, origPanX: panX, origPanY: panY };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;

      const raw = clientToWorld(e.clientX, e.clientY);

      // Inserir porta tipada (sempre snap em grade 20px)
      if (activeTool.startsWith("port:")) {
        const role = activeTool.slice(5);
        pushUndo();
        const px = snapToGrid(raw.x, PORT_GRID);
        const py = snapToGrid(raw.y, PORT_GRID);
        const nextIdx = ports.length;
        const p = {
          id: genId("p"),
          name: role === "input" ? `IN${nextIdx + 1}` : (role === "output" ? `OUT${nextIdx + 1}` : `CFG${nextIdx + 1}`),
          role,
          order: nextIdx,
          x: px,
          y: py,
          side: Math.abs(px) >= Math.abs(py) ? (px < 0 ? "left" : "right") : (py < 0 ? "top" : "bottom")
        };
        ports.push(p);
        selectedPortId = p.id;
        selectedShapeId = null;
        markDirty(true);
        renderPortsList();
        renderPortEditor();
        renderCanvas();
        return;
      }

      // Posicionar âncora de rótulo
      if (activeTool === "anchor:label" || activeTool === "anchor:value") {
        pushUndo();
        const target = { x: Math.round(raw.x), y: Math.round(raw.y), anchor: raw.x < 0 ? "end" : "start" };
        if (activeTool === "anchor:label") labelAnchor = target;
        else valueAnchor = target;
        markDirty(true);
        setTool("select");
        return;
      }

      // Ferramentas CAD da Lousa
      if (activeTool.startsWith("cad:")) {
        const d = cadHost.cadDraft;
        const origin = (d && d.points.length)
          ? (activeTool === "cad:rect" || activeTool === "cad:circle" || activeTool === "cad:polygon"
            ? d.points[0]
            : d.points[d.points.length - 1])
          : null;
        const pt = resolveCadPoint(e.clientX, e.clientY, origin, e.shiftKey);

        if (!d) {
          cadHost.cadDraft = {
            tool: activeTool,
            points: [{ x: pt.x, y: pt.y }],
            cursor: { x: pt.x, y: pt.y },
            snap: pt.snap,
            inputField: 0,
            inputBuf0: "",
            inputBuf1: "",
            shiftKey: !!e.shiftKey
          };
          updateHud();
          renderCanvas();
          return;
        }

        d.cursor = { x: pt.x, y: pt.y };
        d.snap = pt.snap;
        const geom = cadHost.computeCadDraftGeometry?.();

        if (activeTool === "cad:line" || activeTool === "cad:dimension") {
          const tgt = geom?.target || pt;
          if (Math.hypot(tgt.x - geom.p0.x, tgt.y - geom.p0.y) >= 0.5) {
            const k = activeTool === "cad:dimension" ? "dimension" : "line";
            commitShape({ cadKind: k, kind: k, x1: geom.p0.x, y1: geom.p0.y, x2: tgt.x, y2: tgt.y });
          }
          return;
        }
        if (activeTool === "cad:polyline") {
          const tgt = geom?.target || pt;
          const first = d.points[0];
          if (d.points.length >= 3 && Math.hypot(tgt.x - first.x, tgt.y - first.y) <= 2) {
            finishPolyline(true);
            return;
          }
          d.points.push({ x: tgt.x, y: tgt.y });
          d.inputBuf0 = "";
          d.inputBuf1 = "";
          d.inputField = 0;
          updateHud();
          renderCanvas();
          return;
        }
        if (activeTool === "cad:rect" && geom && geom.w >= 0.5 && geom.h >= 0.5) {
          commitShape({ cadKind: "rect", kind: "rect", x: geom.x, y: geom.y, w: geom.w, h: geom.h });
          return;
        }
        if (activeTool === "cad:circle" && geom && geom.r >= 0.5) {
          commitShape({ cadKind: "circle", kind: "circle", cx: geom.center.x, cy: geom.center.y, r: geom.r });
          return;
        }
        if (activeTool === "cad:polygon" && geom && geom.r >= 0.5) {
          commitShape({ cadKind: "polygon", kind: "polygon", cx: geom.center.x, cy: geom.center.y, r: geom.r, sides: geom.sides, rotation: geom.rotation, points: geom.points });
          return;
        }
        if (activeTool === "cad:arc") {
          if (d.points.length === 1) {
            d.points.push({ x: pt.x, y: pt.y });
            updateHud();
            renderCanvas();
          } else if (d.points.length >= 2) {
            const arc = cadHost.computeArcFrom3Points(d.points[0], d.points[1], pt);
            commitShape({ cadKind: "arc", kind: "arc", ...arc });
          }
          return;
        }
        return;
      }

      // Modo seleção: porta, âncora ou forma CAD
      const portEl = e.target.closest?.("[data-port-id]");
      if (portEl) {
        const pid = portEl.dataset.portId;
        const p = ports.find(x => x.id === pid);
        if (p) {
          selectedPortId = pid;
          selectedShapeId = null;
          draggingState = { kind: "port", id: pid, origX: p.x, origY: p.y, moved: false };
          svg.setPointerCapture(e.pointerId);
          renderPortsList();
          renderPortEditor();
          renderCanvas();
          return;
        }
      }

      const anchorEl = e.target.closest?.("[data-anchor]");
      if (anchorEl) {
        const ak = anchorEl.dataset.anchor;
        draggingState = { kind: "anchor", key: ak, moved: false };
        svg.setPointerCapture(e.pointerId);
        return;
      }

      const shapeEl = e.target.closest?.("[data-cad-id]");
      if (shapeEl) {
        const sid = shapeEl.dataset.cadId;
        const s = cadHost.board.cadShapes.find(x => x.id === sid);
        if (s) {
          selectedShapeId = sid;
          selectedPortId = null;
          draggingState = { kind: "shape", id: sid, lastX: raw.x, lastY: raw.y, moved: false };
          svg.setPointerCapture(e.pointerId);
          renderPortsList();
          renderPortEditor();
          renderCanvas();
          return;
        }
      }

      // Clique no vazio
      selectedShapeId = null;
      selectedPortId = null;
      draggingState = { kind: "pan", startX: e.clientX, startY: e.clientY, origPanX: panX, origPanY: panY };
      svg.setPointerCapture(e.pointerId);
      renderPortsList();
      renderPortEditor();
      renderCanvas();
    });

    svg.addEventListener("pointermove", (e) => {
      const raw = clientToWorld(e.clientX, e.clientY);
      coordsEl.textContent = `X: ${Math.round(raw.x)}  Y: ${Math.round(raw.y)}`;

      if (draggingState) {
        if (draggingState.kind === "pan") {
          panX = draggingState.origPanX + (e.clientX - draggingState.startX);
          panY = draggingState.origPanY + (e.clientY - draggingState.startY);
          applyViewport();
          return;
        }
        if (draggingState.kind === "port") {
          const p = ports.find(x => x.id === draggingState.id);
          if (p) {
            const nx = snapToGrid(raw.x, PORT_GRID);
            const ny = snapToGrid(raw.y, PORT_GRID);
            if (nx !== p.x || ny !== p.y) {
              if (!draggingState.moved) { pushUndo(); draggingState.moved = true; }
              p.x = nx;
              p.y = ny;
              markDirty(true);
              renderCanvas();
              renderPortEditor();
            }
          }
          return;
        }
        if (draggingState.kind === "anchor") {
          if (!draggingState.moved) { pushUndo(); draggingState.moved = true; }
          const next = { x: Math.round(raw.x), y: Math.round(raw.y), anchor: raw.x < 0 ? "end" : "start" };
          if (draggingState.key === "label") labelAnchor = next;
          else valueAnchor = next;
          markDirty(true);
          renderCanvas();
          return;
        }
        if (draggingState.kind === "shape") {
          const s = cadHost.board.cadShapes.find(x => x.id === draggingState.id);
          if (s && cadHost.translateCadShape) {
            const sx = cadHost.snap(raw.x);
            const sy = cadHost.snap(raw.y);
            const lx = cadHost.snap(draggingState.lastX);
            const ly = cadHost.snap(draggingState.lastY);
            if (sx !== lx || sy !== ly) {
              if (!draggingState.moved) { pushUndo(); draggingState.moved = true; }
              cadHost.translateCadShape(s, sx - lx, sy - ly);
              draggingState.lastX = raw.x;
              draggingState.lastY = raw.y;
              markDirty(true);
              renderCanvas();
            }
          }
          return;
        }
      }

      if (activeTool.startsWith("cad:")) {
        const d = cadHost.cadDraft;
        const origin = (d && d.points.length)
          ? (activeTool === "cad:rect" || activeTool === "cad:circle" || activeTool === "cad:polygon"
            ? d.points[0]
            : d.points[d.points.length - 1])
          : null;
        const pt = resolveCadPoint(e.clientX, e.clientY, origin, e.shiftKey);
        cadHost.cadHoverSnap = pt.snap;
        if (d) {
          d.cursor = { x: pt.x, y: pt.y };
          d.snap = pt.snap;
          d.shiftKey = !!e.shiftKey;
          updateHud();
        }
        renderCanvas();
      }
    });

    const endDrag = () => { draggingState = null; };
    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);

    svg.addEventListener("dblclick", (e) => {
      if (cadHost.cadDraft?.tool === "cad:polyline") {
        finishPolyline(false);
        return;
      }
      const portEl = e.target.closest?.("[data-port-id]");
      if (portEl) {
        selectedPortId = portEl.dataset.portId;
        renderPortEditor();
        portEditorEl.querySelector('[data-pe="name"]')?.focus();
      }
    });

    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      zoom = Math.min(8, Math.max(0.8, zoom * factor));
      applyViewport();
    }, { passive: false });

    function onKeyDown(e) {
      if (!win.isConnected) return;
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable)) return;
      if (e.key === "F8") {
        e.preventDefault();
        e.stopPropagation();
        cadHost.cadOrtho = !cadHost.cadOrtho;
        orthoBtn.classList.toggle("is-active", cadHost.cadOrtho);
        updateHud();
        return;
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        if (cadHost.cadDraft) { cadHost.cadDraft = null; hudEl.classList.add("hidden"); renderCanvas(); }
        else setTool("select");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        doSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.stopPropagation();
        if (undoStack.length) {
          redoStack.push(snapshot());
          restoreSnapshot(undoStack.pop());
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        e.stopPropagation();
        if (redoStack.length) {
          undoStack.push(snapshot());
          restoreSnapshot(redoStack.pop());
        }
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && (selectedShapeId || selectedPortId) && !(cadHost.cadDraft && (cadHost.cadDraft.inputBuf0 || cadHost.cadDraft.inputBuf1))) {
        e.preventDefault();
        e.stopPropagation();
        deleteSelected();
        return;
      }
      if (cadHost.cadDraft) {
        // Medida digitada: números vão para o campo atual (Tab troca comprimento/ângulo, largura/altura);
        // o traço segue o valor digitado e o clique seguinte confirma a forma
        const d = cadHost.cadDraft;
        const campo = d.inputField === 1 ? "inputBuf1" : "inputBuf0";
        if (/^[0-9.,+\-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "+" || e.key === "-") d[campo] = e.key + d[campo].replace(/^[+\-]/, "");
          else if (e.key === "." || e.key === ",") { if (!/[.,]/.test(d[campo])) d[campo] += e.key; }
          else d[campo] += e.key;
          updateHud();
          renderCanvas();
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          d.inputField = d.inputField === 1 ? 0 : 1;
          updateHud();
          return;
        }
        if (e.key === "Backspace" && d[campo]) {
          e.preventDefault();
          e.stopPropagation();
          d[campo] = d[campo].slice(0, -1);
          updateHud();
          renderCanvas();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          if (cadHost.cadDraft.tool === "cad:polyline") finishPolyline(false);
          return;
        }
        if ((e.key === "c" || e.key === "C") && cadHost.cadDraft.tool === "cad:polyline" && cadHost.cadDraft.points.length >= 3) {
          e.preventDefault();
          e.stopPropagation();
          finishPolyline(true);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown, true);

    function deleteSelected() {
      if (selectedShapeId) {
        pushUndo();
        cadHost.board.cadShapes = cadHost.board.cadShapes.filter(x => x.id !== selectedShapeId);
        selectedShapeId = null;
        markDirty(true);
        renderCanvas();
      } else if (selectedPortId) {
        pushUndo();
        ports = ports.filter(x => x.id !== selectedPortId);
        ports.forEach((p, i) => { p.order = i; });
        selectedPortId = null;
        markDirty(true);
        renderPortsList();
        renderPortEditor();
        renderCanvas();
      }
    }

    function doSave() {
      const nextName = nameInp.value.trim() || savedName;
      const cleanPorts = EXP.normalizeDesignPorts(ports);
      const shapesToSave = cadHost.board.cadShapes.map(s => {
        const cp = clone(s);
        cp.kind = cp.cadKind || cp.kind;
        return cp;
      });
      const svgBody = EXP.compileDesignSvg(shapesToSave);
      const updated = EXP.updateModelDesign(freshItem.id, {
        name: nextName,
        shapes: shapesToSave,
        ports: cleanPorts,
        labelAnchor,
        valueAnchor,
        svgBody
      });
      if (!updated) return false;
      savedName = updated.name;
      ports = updated.ports;
      nameInp.value = savedName;
      markDirty(false);
      renderPortsList();
      renderCanvas();
      opts.onSave?.(updated);
      if (typeof root.showToast === "function") {
        root.showToast(`Design "${savedName}" salvo!`, "success");
      }
      return true;
    }

    function requestClose() {
      if (!dirty) {
        closeExisting(origin);
        opts.onClose?.();
        return;
      }
      root.SpiceModelCodeEditor.confirmClose({
        title: `Fechar "${nameInp.value.trim() || savedName}"`,
        onSave: () => {
          doSave();
          closeExisting(origin);
          opts.onClose?.();
        },
        onDiscard: () => {
          closeExisting(origin);
          opts.onClose?.();
        }
      });
    }

    /* ---------------- Bindings da UI ---------------- */
    win.querySelectorAll("[data-tool]").forEach(btn => {
      btn.onclick = () => setTool(btn.dataset.tool);
    });
    orthoBtn.onclick = () => {
      cadHost.cadOrtho = !cadHost.cadOrtho;
      orthoBtn.classList.toggle("is-active", cadHost.cadOrtho);
      updateHud();
    };
    osnapBtn.onclick = () => {
      cadHost.cadOsnap.enabled = !cadHost.cadOsnap.enabled;
      osnapBtn.classList.toggle("is-active", cadHost.cadOsnap.enabled);
    };
    snapSel.onchange = () => {
      cadHost.snapStep = Number(snapSel.value) || 10;
    };
    win.querySelector('[data-role="undo"]').onclick = () => {
      if (undoStack.length) { redoStack.push(snapshot()); restoreSnapshot(undoStack.pop()); }
    };
    win.querySelector('[data-role="redo"]').onclick = () => {
      if (redoStack.length) { undoStack.push(snapshot()); restoreSnapshot(redoStack.pop()); }
    };
    win.querySelector('[data-role="del-sel"]').onclick = deleteSelected;
    win.querySelector('[data-role="test-grid"]').onclick = (e) => {
      previewGridMode = !previewGridMode;
      e.currentTarget.classList.toggle("is-active", previewGridMode);
      renderCanvas();
    };
    win.querySelector('[data-role="save"]').onclick = doSave;
    win.querySelector('[data-role="exit"]').onclick = requestClose;
    win.querySelector('[data-role="head-close"]').onclick = requestClose;
    nameInp.onkeydown = (e) => e.stopPropagation();
    nameInp.oninput = () => { markDirty(true); renderPortsList(); };

    const resized = new ResizeObserver(applyViewport); // o desenho continua no meio
    resized.observe(canvasWrap);
    win._cleanup = () => {
      resized.disconnect();
      window.removeEventListener("keydown", onKeyDown, true);
    };

    renderPortsList();
    renderPortEditor();
    renderCanvas();
    frame().fly(win, origin, false);
    setTimeout(() => svg.focus({ preventScroll: true }), 20);

    return { close: requestClose, save: doSave, win };
  }

  const api = {
    PORT_GRID,
    snapToGrid,
    ensureBoardCadLoaded,
    createCadHost,
    open,
    close: () => closeExisting()
  };
  root.SpiceDesignEditor = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
