/* =========================================================================
   SPICE Studio — spice-schematic.js
   Editor de Esquemático 2D em SVG (grade GRID = 20px):
   pan/zoom, paleta de símbolos, rotação/espelhamento, fios ortogonais,
   junções T automáticas, undo/redo, edição inline e sonda (onProbe).
   Exposto em window.SpiceSchematic.
========================================================================= */
(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const S = () => root.SpiceSymbols;
  const G = () => (S() ? S().GRID : 20);
  const snap = (v) => (S() ? S().snapToGrid(v) : Math.round(v / 20) * 20);
  const ptKey = (x, y) => `${x},${y}`;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function mount(container, opts = {}) {
    if (!container || !S()) return null;
    const onChange = typeof opts.onChange === "function" ? opts.onChange : () => { };
    const onProbe = typeof opts.onProbe === "function" ? opts.onProbe : null;
    const onSimulateSelection = typeof opts.onSimulateSelection === "function" ? opts.onSimulateSelection : null;

    container.innerHTML = `
      <div class="spice-sch-wrap">
        <div class="spice-sch-stage" data-role="stage">
          <div class="spice-wire-badge hidden" data-role="wire-badge">Modo Fio (W) · Esc para sair</div>
          <svg class="spice-sch-svg" data-role="svg" tabindex="0">
            <defs>
              <pattern id="spice-sch-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="0" cy="0" r="1" fill="currentColor" opacity="0.28"></circle>
              </pattern>
            </defs>
            <rect data-role="bg-grid" width="100%" height="100%" fill="url(#spice-sch-grid)"></rect>
            <g data-role="world">
              <g data-layer="wires"></g>
              <g data-layer="junctions"></g>
              <g data-layer="comps"></g>
              <g data-layer="preview"></g>
              <g data-layer="sim-selection"></g>
            </g>
          </svg>

          <!-- Janela flutuante de configurações do Esquemático SPICE -->
          <div data-role="settings-popover"
            style="bottom: 4.75rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="hidden absolute right-4 z-40 w-72 sm:w-80 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          </div>

          <!-- Botões flutuantes do Esquemático SPICE (Tela cheia + Configurações) -->
          <div data-role="settings-fab-wrap" class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5">
            <div class="flex flex-col items-center gap-2">
              <button type="button" data-role="fullscreen-fab"
                title="Tela cheia do SPICE Studio"
                aria-label="Tela cheia do SPICE Studio"
                aria-pressed="false"
                class="board-fullscreen-btn">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
              </button>
              <button type="button" data-role="settings-fab"
                title="Configurações do esquemático"
                aria-label="Configurações do esquemático"
                aria-expanded="false"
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

    const el = (q) => container.querySelector(q);
    const stageEl = el('[data-role="stage"]');
    const svg = el('[data-role="svg"]');
    const bgGrid = el('[data-role="bg-grid"]');
    const world = el('[data-role="world"]');
    const layerWires = el('[data-layer="wires"]');
    const layerJunctions = el('[data-layer="junctions"]');
    const layerComps = el('[data-layer="comps"]');
    const layerPreview = el('[data-layer="preview"]');
    const layerSimSel = el('[data-layer="sim-selection"]');
    const wireBadgeEl = el('[data-role="wire-badge"]');
    const settingsPopEl = el('[data-role="settings-popover"]');
    const settingsFabWrapEl = el('[data-role="settings-fab-wrap"]');
    const fullscreenFabEl = el('[data-role="fullscreen-fab"]');
    const settingsFabEl = el('[data-role="settings-fab"]');

    let spiceFullscreen = false;
    function getFullscreenIconHtml() {
      return spiceFullscreen
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
    }
    function toggleSpiceFullscreen(forceState) {
      spiceFullscreen = typeof forceState === "boolean" ? forceState : !spiceFullscreen;
      const shell = document.getElementById("spice-studio-shell");
      if (shell) shell.classList.toggle("is-spice-fullscreen", spiceFullscreen);
      if (fullscreenFabEl) {
        fullscreenFabEl.innerHTML = getFullscreenIconHtml();
        const lbl = spiceFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do SPICE Studio";
        fullscreenFabEl.title = lbl;
        fullscreenFabEl.setAttribute("aria-label", spiceFullscreen ? "Sair da tela cheia" : "Tela cheia do SPICE Studio");
        fullscreenFabEl.setAttribute("aria-pressed", spiceFullscreen ? "true" : "false");
      }
      setTimeout(() => { root.SpiceStudio?.onLayoutResize?.(); }, 30);
    }
    if (fullscreenFabEl) {
      fullscreenFabEl.addEventListener("pointerdown", (e) => e.stopPropagation());
      fullscreenFabEl.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleSpiceFullscreen();
      });
    }

    const state = {
      components: Array.isArray(opts.data?.components) ? clone(opts.data.components) : [],
      wires: Array.isArray(opts.data?.wires) ? clone(opts.data.wires) : [],
      vp: { x: 80, y: 60, zoom: 1 },
      tool: "select",    // select | wire | place
      placingKind: null,
      placingRot: 0,
      selectedId: null,
      selectedWireId: null,
      selectedCompIds: new Set(),
      selectedWireIds: new Set(),
      clipboard: null,
      pasteCount: 0,
      movingLabel: null, // { compId, kind: "name" | "value", origOffset }
      simSelectionActive: false,
      wireStart: null,
      cursorWorld: { x: 0, y: 0 },
      drag: null,        // { type: "pan"|"comp", ... }
      spaceDown: false,
      undoStack: [],
      redoStack: []
    };

    const pushUndo = () => {
      const snapStr = JSON.stringify({ components: state.components, wires: state.wires });
      const last = state.undoStack[state.undoStack.length - 1];
      if (last && JSON.stringify(last) === snapStr) return;
      state.undoStack.push(JSON.parse(snapStr));
      if (state.undoStack.length > 50) state.undoStack.shift();
      state.redoStack = [];
    };

    const notify = () => onChange(getData());

    function nextRefDes(prefix) {
      if (!prefix) return `${Date.now().toString(36).slice(-3)}`;
      let i = 1;
      const used = new Set(state.components.map(c => c.id));
      while (used.has(prefix + i)) i++;
      return prefix + i;
    }

    function clientToWorld(clientX, clientY) {
      const r = svg.getBoundingClientRect();
      return {
        x: (clientX - r.left - state.vp.x) / state.vp.zoom,
        y: (clientY - r.top - state.vp.y) / state.vp.zoom
      };
    }

    function applyViewport() {
      world.setAttribute("transform", `translate(${state.vp.x},${state.vp.y}) scale(${state.vp.zoom})`);
      const pat = svg.querySelector("#spice-sch-grid");
      const showGrid = state.vp.zoom >= 0.45;
      bgGrid.style.display = showGrid ? "" : "none";
      if (pat && showGrid) {
        const g = G() * state.vp.zoom;
        pat.setAttribute("width", String(g));
        pat.setAttribute("height", String(g));
        pat.setAttribute("x", String(state.vp.x % g));
        pat.setAttribute("y", String(state.vp.y % g));
      }
      renderSimSelection();
    }

    function syncPrimarySelection() {
      state.selectedId = state.selectedCompIds.size ? Array.from(state.selectedCompIds)[state.selectedCompIds.size - 1] : null;
      state.selectedWireId = state.selectedWireIds.size ? Array.from(state.selectedWireIds)[state.selectedWireIds.size - 1] : null;
    }

    function clearSimSelection() {
      state.simSelectionActive = false;
      renderSimSelection();
    }

    function clearSelection() {
      state.selectedCompIds.clear();
      state.selectedWireIds.clear();
      state.simSelectionActive = false;
      syncPrimarySelection();
      renderSimSelection();
    }

    function hasSelection() {
      return state.selectedCompIds.size > 0 || state.selectedWireIds.size > 0;
    }

    function getComponentBounds(c) {
      let minX = c.x, maxX = c.x, minY = c.y, maxY = c.y;
      const pins = S().getPinsWorld(c);
      for (const p of pins) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = 12;
      return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
    }

    function getSelectionBounds(pad = 16) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let hasAny = false;
      for (const cid of state.selectedCompIds) {
        const c = state.components.find(x => x.id === cid);
        if (!c) continue;
        const b = getComponentBounds(c);
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
        hasAny = true;
      }
      for (const wid of state.selectedWireIds) {
        const w = state.wires.find(x => x.id === wid);
        if (!w || !Array.isArray(w.points)) continue;
        for (const [px, py] of w.points) {
          minX = Math.min(minX, px);
          minY = Math.min(minY, py);
          maxX = Math.max(maxX, px);
          maxY = Math.max(maxY, py);
          hasAny = true;
        }
      }
      if (!hasAny) return null;
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }

    function getSelectedData() {
      return clone({
        components: state.components.filter(c => state.selectedCompIds.has(c.id)),
        wires: state.wires.filter(w => state.selectedWireIds.has(w.id))
      });
    }

    const simSelBarEl = document.createElement("div");
    simSelBarEl.className = "spice-sim-sel-bar hidden";
    simSelBarEl.innerHTML = `
      <button type="button" data-role="sim-sel-run" class="spice-sim-sel-run" title="Simular apenas os elementos selecionados">▶ Simular seleção</button>
      <button type="button" data-role="sim-sel-close" class="spice-sim-sel-close" title="Fechar contorno" aria-label="Fechar contorno">×</button>
    `;
    simSelBarEl.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    simSelBarEl.addEventListener("wheel", (ev) => ev.stopPropagation());
    simSelBarEl.querySelector('[data-role="sim-sel-run"]').onclick = (ev) => {
      ev.stopPropagation();
      const selectedData = getSelectedData();
      if (onSimulateSelection && selectedData.components.length) {
        onSimulateSelection(selectedData);
      }
    };
    simSelBarEl.querySelector('[data-role="sim-sel-close"]').onclick = (ev) => {
      ev.stopPropagation();
      clearSimSelection();
    };
    stageEl.appendChild(simSelBarEl);

    function renderSimSelection() {
      if (!layerSimSel || !simSelBarEl) return;
      layerSimSel.innerHTML = "";
      if (!state.simSelectionActive || state.selectedCompIds.size === 0) {
        simSelBarEl.classList.add("hidden");
        return;
      }
      const b = getSelectionBounds(16);
      if (!b) {
        simSelBarEl.classList.add("hidden");
        return;
      }
      layerSimSel.appendChild(svgEl("rect", {
        x: b.minX,
        y: b.minY,
        width: b.maxX - b.minX,
        height: b.maxY - b.minY,
        rx: 10,
        ry: 10,
        class: "spice-sim-sel-rect"
      }));

      const stageW = stageEl.clientWidth || 400;
      const stageH = stageEl.clientHeight || 300;
      const rawCx = state.vp.x + ((b.minX + b.maxX) / 2) * state.vp.zoom;
      const rawTop = state.vp.y + b.minY * state.vp.zoom - 10;
      const rawBot = state.vp.y + b.maxY * state.vp.zoom + 10;
      const cx = Math.min(Math.max(88, rawCx), Math.max(88, stageW - 88));
      const placeBelow = rawTop < 42;
      const y = placeBelow ? Math.min(Math.max(12, rawBot), Math.max(12, stageH - 42)) : rawTop;

      simSelBarEl.style.left = `${Math.round(cx)}px`;
      simSelBarEl.style.top = `${Math.round(y)}px`;
      simSelBarEl.style.transform = placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)";
      simSelBarEl.classList.remove("hidden");
    }

    function wireFullyInsideBox(w, x0, y0, x1, y1) {
      const pts = w.points || [];
      if (!pts.length) return false;
      for (const [px, py] of pts) {
        if (px < x0 || px > x1 || py < y0 || py > y1) return false;
      }
      return true;
    }

    function wireIntersectsBox(w, x0, y0, x1, y1) {
      const pts = w.points || [];
      for (const [px, py] of pts) {
        if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return true;
      }
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const minX = Math.min(ax, bx), maxX = Math.max(ax, bx);
        const minY = Math.min(ay, by), maxY = Math.max(ay, by);
        if (maxX >= x0 && minX <= x1 && maxY >= y0 && minY <= y1) {
          // Segmento é ortogonal (Manhattan) ou intercepta a caixa
          if (ax === bx && ax >= x0 && ax <= x1) return true;
          if (ay === by && ay >= y0 && ay <= y1) return true;
        }
      }
      return false;
    }

    function renderWiresAndJunctions() {
      layerWires.innerHTML = "";
      layerJunctions.innerHTML = "";
      const count = new Map();
      const bump = (x, y) => {
        const k = ptKey(x, y);
        count.set(k, (count.get(k) || 0) + 1);
      };

      for (const w of state.wires) {
        const pts = w.points || [];
        const isSel = state.selectedWireIds.has(w.id);
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const line = svgEl("line", {
            x1: x0, y1: y0, x2: x1, y2: y1,
            stroke: isSel ? "#4f46e5" : "currentColor",
            "stroke-width": isSel ? 3 : 2,
            "stroke-linecap": "round",
            class: `spice-sch-wire${isSel ? " is-selected" : ""}`
          });
          const hit = svgEl("line", {
            x1: x0, y1: y0, x2: x1, y2: y1,
            stroke: "transparent",
            "stroke-width": 12,
            "stroke-linecap": "round",
            style: "cursor:pointer;"
          });
          hit.addEventListener("pointerdown", (e) => {
            if (state.tool !== "select" || state.spaceDown || e.button !== 0) return;
            e.stopPropagation();
            if (e.shiftKey) {
              if (state.selectedWireIds.has(w.id)) state.selectedWireIds.delete(w.id);
              else state.selectedWireIds.add(w.id);
            } else {
              state.selectedCompIds.clear();
              state.selectedWireIds.clear();
              state.selectedWireIds.add(w.id);
            }
            syncPrimarySelection();
            svg.focus({ preventScroll: true });
            renderAll();
          });
          if (onProbe) {
            hit.addEventListener("click", (e) => {
              if (state.tool === "select") { e.stopPropagation(); onProbe({ type: "wire", wire: w, x: x0, y: y0 }); }
            });
          }
          layerWires.appendChild(line);
          layerWires.appendChild(hit);
          bump(x0, y0);
          bump(x1, y1);
        }
      }
      for (const c of state.components) {
        for (const p of S().getPinsWorld(c)) bump(p.x, p.y);
      }
      for (const [k, n] of count.entries()) {
        if (n >= 3) {
          const [x, y] = k.split(",").map(Number);
          layerJunctions.appendChild(svgEl("circle", { cx: x, cy: y, r: 3.5, fill: "currentColor" }));
        }
      }
    }

    const justAddedIds = new Set();
    let radialDrag = null;

    function markAdded(id) {
      justAddedIds.add(id);
      setTimeout(() => justAddedIds.delete(id), 260);
    }

    function spawnExitAnimations(removedComps) {
      if (!removedComps || !removedComps.length) return;
      for (const c of removedComps) {
        const sym = S().getSymbol(c.kind);
        if (!sym) continue;
        const outer = svgEl("g", { transform: `translate(${c.x},${c.y})`, "pointer-events": "none" });
        const anim = svgEl("g", { class: "spice-comp-anim is-exiting" });
        const body = svgEl("g", {
          transform: `rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`
        });
        body.innerHTML = sym.svgBody;
        anim.appendChild(body);
        outer.appendChild(anim);
        world.appendChild(outer);
        setTimeout(() => outer.remove(), 180);
      }
    }

    // Menu de contexto do componente (botão direito)
    const ctxMenu = document.createElement("div");
    ctxMenu.className = "spice-comp-ctx-menu";
    ctxMenu.style.cssText = "position:fixed;z-index:1300;display:none;min-width:190px;padding:6px;border-radius:10px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;box-shadow:0 12px 32px rgba(15,23,42,0.22);font-size:12px;";
    container.appendChild(ctxMenu);

    function closeCtxMenu() {
      ctxMenu.style.display = "none";
      ctxMenu.innerHTML = "";
    }

    function labelOffsetKey(kind) {
      return kind === "value" ? "valueOffset" : "labelOffset";
    }

    function getLabelPosition(c, kind) {
      if (c.kind === "sim_control") {
        if (kind === "value") {
          return c.valueOffset
            ? { x: c.valueOffset.x, y: c.valueOffset.y, anchor: "middle" }
            : { x: 0, y: 34, anchor: "middle" };
        }
        return c.labelOffset
          ? { x: c.labelOffset.x, y: c.labelOffset.y, anchor: "middle" }
          : { x: 0, y: -27, anchor: "middle" };
      }
      const lo = S().getLabelOffset(c);
      if (kind === "value") {
        return c.valueOffset
          ? { x: c.valueOffset.x, y: c.valueOffset.y, anchor: "middle" }
          : { x: lo.x, y: lo.y + 13, anchor: lo.anchor };
      }
      return c.labelOffset
        ? { x: c.labelOffset.x, y: c.labelOffset.y, anchor: "middle" }
        : { x: lo.x, y: lo.y, anchor: lo.anchor };
    }

    function applySimControlDirectiveText(c, rawText) {
      const text = String(rawText || "").trim();
      if (!text) return false;
      const toks = text.split(/\s+/);
      const cmd = toks[0].toLowerCase();
      if (cmd === ".tran") {
        c.analysisType = "tran";
        c.tstep = toks[1] || c.tstep || "10u";
        c.tstop = toks[2] || c.tstop || "5m";
        const rest = toks.slice(3);
        const hasUic = rest.some(t => t.toLowerCase() === "uic");
        const nums = rest.filter(t => t.toLowerCase() !== "uic");
        c.tstart = nums[0] || "";
        c.tmax = nums[1] || "";
        c.uic = hasUic;
        return true;
      }
      if (cmd === ".ac") {
        c.analysisType = "ac";
        if (toks[1]) c.acSweep = toks[1].toLowerCase();
        if (toks[2]) c.acPoints = toks[2];
        if (toks[3]) c.fstart = toks[3];
        if (toks[4]) c.fstop = toks[4];
        return true;
      }
      if (cmd === ".dc") {
        c.analysisType = "dc";
        if (toks[1]) c.dcSource = toks[1];
        if (toks[2] !== undefined) c.dcStart = toks[2];
        if (toks[3] !== undefined) c.dcStop = toks[3];
        if (toks[4]) c.dcStep = toks[4];
        return true;
      }
      if (cmd === ".op") {
        c.analysisType = "op";
        return true;
      }
      return false;
    }

    let activeInlineEditor = null;
    let pendingLabelClick = null;

    function closeInlineEditor(commitChanges = false) {
      if (activeInlineEditor) {
        activeInlineEditor.finish(commitChanges);
      }
    }

    function openInlineLabelEditor(c, kind = "value") {
      if (!c || c.kind === "ground" || !stageEl) return;
      closeInlineEditor(true);
      closeCtxMenu();
      closeRadialMenu();
      closeSettingsPopover();

      const isNetLabel = c.kind === "net_label";
      const isSimCtrlVal = c.kind === "sim_control" && kind !== "name";
      const isNameEdit = kind === "name" && !isNetLabel;
      const field = isNetLabel
        ? "name"
        : (isNameEdit ? "id" : ("value" in c ? "value" : ("model" in c ? "model" : "subckt")));
      const initialVal = isSimCtrlVal
        ? getSimControlSummary(c)
        : (isNetLabel ? (c.name || "") : String(c[field] ?? ""));

      const pos = getLabelPosition(c, isNetLabel ? "name" : kind);
      const rawSx = state.vp.x + (c.x + pos.x) * state.vp.zoom;
      const rawSy = state.vp.y + (c.y + pos.y) * state.vp.zoom;
      const maxW = Math.max(72, stageEl.clientWidth - 36);
      const maxH = Math.max(40, stageEl.clientHeight - 20);
      const sx = Math.min(Math.max(36, rawSx), maxW);
      const sy = Math.min(Math.max(20, rawSy), maxH);
      const dark = document.documentElement.classList.contains("dark");

      const input = document.createElement("input");
      input.type = "text";
      input.value = initialVal;
      input.setAttribute("aria-label", isNameEdit ? `Editar nome de ${c.id}` : `Editar valor de ${c.id}`);
      const estW = Math.max(64, Math.min(220, (initialVal.length + 3) * 8));
      input.style.cssText = [
        "position:absolute",
        `left:${Math.round(sx)}px`,
        `top:${Math.round(sy)}px`,
        `transform:translate(${pos.anchor === "start" ? "0" : "-50%"}, -50%)`,
        `width:${estW}px`,
        "min-width:64px",
        "max-width:220px",
        "z-index:50",
        "padding:2px 6px",
        "border-radius:6px",
        "border:1.5px solid #4f46e5",
        `background:${dark ? "#0f172a" : "#ffffff"}`,
        `color:${dark ? "#f8fafc" : "#0f172a"}`,
        "font-family:ui-monospace,SFMono-Regular,Menlo,monospace",
        "font-size:12px",
        "line-height:1.3",
        "outline:none",
        "box-shadow:0 6px 18px rgba(15,23,42,0.22)"
      ].join(";");

      const stopEvt = (ev) => ev.stopPropagation();
      input.addEventListener("pointerdown", stopEvt);
      input.addEventListener("mousedown", stopEvt);
      input.addEventListener("click", stopEvt);
      input.addEventListener("wheel", stopEvt);

      let done = false;
      const finish = (commit) => {
        if (done) return;
        done = true;
        activeInlineEditor = null;
        const nextVal = input.value.trim();
        input.remove();

        if (!commit) return;

        if (isNetLabel) {
          if (nextVal && nextVal !== (c.name || "")) {
            pushUndo();
            c.name = nextVal;
            renderAll();
            notify();
          }
          return;
        }

        if (isNameEdit) {
          if (!nextVal || nextVal === c.id) return;
          const dup = state.components.some(x => x !== c && x.id === nextVal);
          if (dup) {
            if (typeof root.showToast === "function") {
              root.showToast("Já existe um componente com esse nome.", "error");
            }
            return;
          }
          const oldId = c.id;
          pushUndo();
          if (state.selectedCompIds.has(oldId)) {
            state.selectedCompIds.delete(oldId);
            state.selectedCompIds.add(nextVal);
          }
          c.id = nextVal;
          syncPrimarySelection();
          renderAll();
          notify();
          return;
        }

        if (isSimCtrlVal) {
          if (nextVal !== initialVal) {
            pushUndo();
            const ok = applySimControlDirectiveText(c, nextVal);
            if (!ok && typeof root.showToast === "function") {
              root.showToast("Use .tran, .ac, .dc ou .op (ex.: .tran 1u 10m).", "error");
            }
            renderAll();
            notify();
          }
          return;
        }

        if (nextVal !== String(c[field] ?? "")) {
          pushUndo();
          c[field] = nextVal;
          renderAll();
          notify();
        }
      };

      input.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          finish(false);
        }
      });
      input.addEventListener("blur", () => finish(true));
      input.addEventListener("input", () => {
        const w = Math.max(64, Math.min(220, (input.value.length + 3) * 8));
        input.style.width = `${w}px`;
      });

      activeInlineEditor = { input, finish };
      stageEl.appendChild(input);
      input.focus();
      input.select();
    }

    function cancelMoveLabel() {
      if (!state.movingLabel) return;
      const { compId, kind, origOffset } = state.movingLabel;
      const mc = state.components.find(x => x.id === compId);
      if (mc) mc[labelOffsetKey(kind)] = origOffset;
      state.movingLabel = null;
      renderAll();
    }

    function startMoveLabel(c, kind = "name") {
      if (!c) return;
      closeCtxMenu();
      closeRadialMenu();
      closeInlineEditor(true);
      const key = labelOffsetKey(kind);
      state.movingLabel = {
        compId: c.id,
        kind,
        origOffset: c[key] ? { x: c[key].x, y: c[key].y } : null
      };
      renderComponents();
    }

    function commitMoveLabel(clientX, clientY) {
      if (!state.movingLabel) return;
      const { compId, kind, origOffset } = state.movingLabel;
      const mc = state.components.find(x => x.id === compId);
      if (mc) {
        const w = clientToWorld(clientX, clientY);
        const key = labelOffsetKey(kind);
        const finalOffset = { x: Math.round(w.x - mc.x), y: Math.round(w.y - mc.y) };
        mc[key] = origOffset;
        pushUndo();
        mc[key] = finalOffset;
        notify();
      }
      state.movingLabel = null;
      setTool("select");
      renderAll();
    }

    function bindLabelPointerEvents(textEl, c, kind) {
      textEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || state.tool !== "select" || state.spaceDown || state.movingLabel) return;
        e.stopPropagation();
        e.preventDefault();
        if (pendingLabelClick && pendingLabelClick.kind === kind && pendingLabelClick.id === c.id) {
          clearTimeout(pendingLabelClick.timer);
          pendingLabelClick = null;
          startMoveLabel(c, kind);
          return;
        }
        if (pendingLabelClick) {
          clearTimeout(pendingLabelClick.timer);
          pendingLabelClick = null;
        }
        const timer = setTimeout(() => {
          pendingLabelClick = null;
          openInlineLabelEditor(c, kind);
        }, 230);
        pendingLabelClick = { kind, id: c.id, timer };
      });
    }

    function openCompCtxMenu(c, clientX, clientY) {
      const dark = document.documentElement.classList.contains("dark");
      ctxMenu.style.background = dark ? "#0f172a" : "#ffffff";
      ctxMenu.style.color = dark ? "#e2e8f0" : "#0f172a";
      ctxMenu.style.borderColor = dark ? "#334155" : "#cbd5e1";

      const valLabel = c.kind === "net_label" || c.kind === "ground" ? "" : (c.value || c.model || c.subckt || "");
      const btnCss = `display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:inherit;cursor:pointer;text-align:left;font-size:12px;`;
      const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      ctxMenu.innerHTML = `
        <div style="padding:4px 8px 6px;border-bottom:1px solid ${dark ? "#1e293b" : "#e2e8f0"};margin-bottom:4px;">
          <div style="font-weight:700;">${esc(c.id)}</div>
          ${c.kind !== "ground" ? `<div style="font-size:11px;opacity:0.78;margin-top:2px;">Valor: <code>${esc(valLabel || c.name || "—")}</code></div>` : ""}
        </div>
        ${c.kind !== "ground" ? `<button type="button" data-ctx="edit" style="${btnCss}"><span>Editar valor</span><span style="opacity:0.65;">${esc(valLabel || c.name || "")}</span></button>` : ""}
        ${c.kind !== "ground" ? `<button type="button" data-ctx="toggle-name" style="${btnCss}"><span>${c.hideName ? "Mostrar nome" : "Ocultar nome"}</span></button>` : ""}
        ${c.kind !== "ground" && c.kind !== "net_label" ? `<button type="button" data-ctx="toggle-val" style="${btnCss}"><span>${c.hideValue ? "Mostrar valor" : "Ocultar valor"}</span></button>` : ""}
      `;

      ctxMenu.querySelectorAll("button").forEach(b => {
        b.onmouseenter = () => { b.style.background = dark ? "#1e293b" : "#f1f5f9"; };
        b.onmouseleave = () => { b.style.background = "transparent"; };
      });
      const bEdit = ctxMenu.querySelector('[data-ctx="edit"]');
      if (bEdit) bEdit.onclick = () => { closeCtxMenu(); editComponent(c); };
      const bName = ctxMenu.querySelector('[data-ctx="toggle-name"]');
      if (bName) bName.onclick = () => { pushUndo(); c.hideName = !c.hideName; closeCtxMenu(); renderAll(); notify(); };
      const bVal = ctxMenu.querySelector('[data-ctx="toggle-val"]');
      if (bVal) bVal.onclick = () => { pushUndo(); c.hideValue = !c.hideValue; closeCtxMenu(); renderAll(); notify(); };

      ctxMenu.style.display = "block";
      const mw = ctxMenu.offsetWidth || 200;
      const mh = ctxMenu.offsetHeight || 160;
      ctxMenu.style.left = Math.min(window.innerWidth - mw - 8, Math.max(8, clientX)) + "px";
      ctxMenu.style.top = Math.min(window.innerHeight - mh - 8, Math.max(8, clientY)) + "px";
    }

    function onDocPointerDown(e) {
      if (ctxMenu.style.display !== "none" && !ctxMenu.contains(e.target)) closeCtxMenu();
    }
    document.addEventListener("pointerdown", onDocPointerDown, true);

    // Detecta duplo clique manualmente porque renderAll() recria os nós SVG no 1º pointerdown
    let lastClick = { type: "", id: "", time: 0 };

    // Área extra de clique ao redor dos componentes (em px no espaço do esquemático)
    const COMP_HIT_PAD = 3;

    function renderComponents() {
      layerComps.innerHTML = "";
      for (const c of state.components) {
        const sym = S().getSymbol(c.kind);
        if (!sym) continue;
        const selected = state.selectedCompIds.has(c.id);
        const g = svgEl("g", {
          transform: `translate(${c.x},${c.y})`,
          class: `spice-sch-comp ${selected ? "is-selected" : ""}`,
          "data-id": c.id
        });
        const hb = getComponentBounds(c);
        g.appendChild(svgEl("rect", {
          x: hb.minX - c.x - COMP_HIT_PAD,
          y: hb.minY - c.y - COMP_HIT_PAD,
          width: (hb.maxX - hb.minX) + COMP_HIT_PAD * 2,
          height: (hb.maxY - hb.minY) + COMP_HIT_PAD * 2,
          fill: "transparent",
          "pointer-events": "all",
          style: "cursor:pointer;"
        }));
        const animWrap = svgEl("g", {
          class: `spice-comp-anim${justAddedIds.has(c.id) ? " is-entering" : ""}`
        });
        const body = svgEl("g", {
          transform: `rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`
        });
        body.innerHTML = sym.svgBody;
        animWrap.appendChild(body);
        g.appendChild(animWrap);

        // Pinos clicáveis (colore portas tipadas ao selecionar ou em modo fio)
        const showRoleColors = selected || state.tool === "wire";
        const roleColors = { input: "#2563eb", output: "#16a34a", config: "#d97706" };
        for (const p of sym.pins) {
          const w = S().pinToWorld(c, p);
          const roleFill = (showRoleColors && p.role && roleColors[p.role]) ? roleColors[p.role] : (selected ? "#2563eb" : "currentColor");
          g.appendChild(svgEl("circle", {
            cx: w.x - c.x, cy: w.y - c.y, r: showRoleColors && p.role ? 3.5 : 3,
            fill: roleFill, opacity: showRoleColors && p.role ? 0.9 : 0.55
          }));
        }

        // Labels (não ficam de cabeça para baixo)
        const namePos = getLabelPosition(c, "name");
        const valPos = getLabelPosition(c, "value");
        const topLabel = c.kind === "ground" ? "" : (c.kind === "net_label" ? (c.name || "NET") : c.id);
        const valLabel = c.kind === "net_label" || c.kind === "ground"
          ? ""
          : (c.kind === "sim_control" ? getSimControlSummary(c) : (c.value || c.model || c.subckt || ""));
        if (topLabel && !c.hideName) {
          const isMoving = state.movingLabel?.compId === c.id && state.movingLabel?.kind === "name";
          const t1 = svgEl("text", {
            x: namePos.x, y: namePos.y, "text-anchor": namePos.anchor,
            class: "spice-sch-lbl",
            style: `cursor:pointer;user-select:none;${isMoving ? "fill:#4f46e5;font-weight:700;" : ""}`
          });
          t1.textContent = topLabel;
          bindLabelPointerEvents(t1, c, "name");
          g.appendChild(t1);
        }
        if (valLabel && !c.hideValue) {
          const isMovingVal = state.movingLabel?.compId === c.id && state.movingLabel?.kind === "value";
          const t2 = svgEl("text", {
            x: valPos.x, y: valPos.y, "text-anchor": valPos.anchor,
            class: "spice-sch-val",
            style: `cursor:pointer;user-select:none;${isMovingVal ? "fill:#4f46e5;font-weight:700;" : ""}`
          });
          t2.textContent = valLabel;
          bindLabelPointerEvents(t2, c, "value");
          g.appendChild(t2);
        }

        g.addEventListener("pointerdown", (e) => {
          if (state.tool !== "select" || state.spaceDown || e.button !== 0) return;
          e.stopPropagation();
          const isLabelTarget = e.target.classList?.contains("spice-sch-lbl") || e.target.classList?.contains("spice-sch-val");
          if (!isLabelTarget) {
            const now = Date.now();
            if (lastClick.type === "body" && lastClick.id === c.id && now - lastClick.time < 420) {
              lastClick = { type: "", id: "", time: 0 };
              editComponent(c);
              return;
            }
            lastClick = { type: "body", id: c.id, time: now };
          }
          if (e.shiftKey) {
            if (state.selectedCompIds.has(c.id)) state.selectedCompIds.delete(c.id);
            else state.selectedCompIds.add(c.id);
            syncPrimarySelection();
            svg.focus({ preventScroll: true });
            renderAll();
            return;
          }
          if (!state.selectedCompIds.has(c.id)) {
            state.selectedCompIds.clear();
            state.selectedWireIds.clear();
            state.selectedCompIds.add(c.id);
          }
          syncPrimarySelection();
          const compOrigins = new Map();
          for (const cid of state.selectedCompIds) {
            const comp = state.components.find(x => x.id === cid);
            if (comp) compOrigins.set(cid, { x: comp.x, y: comp.y });
          }
          const wireOrigins = new Map();
          for (const wid of state.selectedWireIds) {
            const w = state.wires.find(x => x.id === wid);
            if (w) wireOrigins.set(wid, (w.points || []).map(p => [p[0], p[1]]));
          }
          state.drag = {
            type: "comp",
            id: c.id,
            startWorld: clientToWorld(e.clientX, e.clientY),
            compOrigins,
            wireOrigins,
            lastDx: 0,
            lastDy: 0,
            moved: false
          };
          svg.focus({ preventScroll: true });
          svg.setPointerCapture(e.pointerId);
          renderAll();
        });
        g.addEventListener("dblclick", (e) => {
          if (e.target.classList?.contains("spice-sch-lbl") || e.target.classList?.contains("spice-sch-val")) return;
          e.stopPropagation();
          editComponent(c);
        });
        layerComps.appendChild(g);
      }
    }

    function renderPreview() {
      layerPreview.innerHTML = "";
      if (state.drag?.type === "marquee") {
        const s = state.drag.startWorld;
        const c = state.drag.curWorld;
        const isCrossing = c.x < s.x; // direita -> esquerda: crossing (verde tracejado)
        const x = Math.min(s.x, c.x);
        const y = Math.min(s.y, c.y);
        const w = Math.abs(c.x - s.x);
        const h = Math.abs(c.y - s.y);
        const z = state.vp.zoom || 1;
        const attrs = {
          x, y, width: w, height: h,
          rx: 3 / z,
          fill: isCrossing ? "rgba(16, 185, 129, 0.14)" : "rgba(79, 70, 229, 0.12)",
          stroke: isCrossing ? "#10b981" : "#4f46e5",
          "stroke-width": 1.5 / z,
          "pointer-events": "none"
        };
        if (isCrossing) attrs["stroke-dasharray"] = `${4 / z} ${3 / z}`;
        layerPreview.appendChild(svgEl("rect", attrs));
        return;
      }
      if (radialDrag && radialDrag.moved) {
        const sym = S().getSymbol(radialDrag.kind);
        if (!sym) return;
        const g = svgEl("g", {
          transform: `translate(${state.cursorWorld.x},${state.cursorWorld.y}) rotate(${radialDrag.rot})`,
          opacity: 0.6, "pointer-events": "none"
        });
        g.innerHTML = sym.svgBody;
        layerPreview.appendChild(g);
        return;
      }
      if (state.tool === "place" && state.placingKind) {
        const sym = S().getSymbol(state.placingKind);
        if (!sym) return;
        const g = svgEl("g", {
          transform: `translate(${state.cursorWorld.x},${state.cursorWorld.y}) rotate(${state.placingRot})`,
          opacity: 0.55, "pointer-events": "none"
        });
        g.innerHTML = sym.svgBody;
        layerPreview.appendChild(g);
      } else if (state.tool === "wire" && state.wireStart) {
        const [x0, y0] = state.wireStart;
        const x1 = state.cursorWorld.x, y1 = state.cursorWorld.y;
        const pts = `${x0},${y0} ${x1},${y0} ${x1},${y1}`;
        layerPreview.appendChild(svgEl("polyline", {
          points: pts, fill: "none", stroke: "#4f46e5", "stroke-width": 2, "stroke-dasharray": "5 3"
        }));
      } else if (state.tool === "wire") {
        layerPreview.appendChild(svgEl("circle", {
          cx: state.cursorWorld.x, cy: state.cursorWorld.y, r: 4,
          fill: "none", stroke: "#4f46e5", "stroke-width": 2, "pointer-events": "none"
        }));
      }
    }

    function renderAll() {
      applyViewport();
      renderWiresAndJunctions();
      renderComponents();
      renderPreview();
      renderSimSelection();
    }

    function setTool(tool) {
      state.tool = tool;
      if (tool !== "wire") state.wireStart = null;
      if (tool !== "place") state.placingKind = null;
      container.querySelectorAll("[data-tool]").forEach(b => b.classList.toggle("is-active", b.dataset.tool === tool));
      if (wireBadgeEl) wireBadgeEl.classList.toggle("hidden", tool !== "wire");
      svg.style.cursor = tool === "wire" ? "crosshair" : "";
      renderPreview();
    }

    function getSimControlSummary(c) {
      const type = String(c?.analysisType || "tran").toLowerCase();
      if (type === "tran") return `.tran ${c.tstep || "10u"} ${c.tstop || "5m"}${c.uic ? " uic" : ""}`;
      if (type === "ac") return `.ac ${c.acSweep || "dec"} ${c.acPoints || "40"} ${c.fstart || "1"} ${c.fstop || "100k"}`;
      if (type === "dc") return `.dc ${c.dcSource || "V1"} ${c.dcStart ?? "0"} ${c.dcStop ?? "5"} ${c.dcStep || "0.1"}`;
      return ".op";
    }

    function openSimControlModal(c) {
      const dark = document.documentElement.classList.contains("dark");
      const bg = dark ? "#0f172a" : "#ffffff";
      const fg = dark ? "#e2e8f0" : "#0f172a";
      const bd = dark ? "#334155" : "#cbd5e1";
      const inpBg = dark ? "#1e293b" : "#f8fafc";
      const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      const overlay = document.createElement("div");
      overlay.style.cssText = "position:fixed;inset:0;z-index:1400;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.55);padding:12px;";
      overlay.innerHTML = `
        <div style="width:min(460px,95vw);max-height:90vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:12px;border:1px solid ${bd};background:${bg};color:${fg};box-shadow:0 20px 50px rgba(0,0,0,0.3);font-size:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ${bd};padding-bottom:8px;">
            <strong style="font-size:14px;">Controle de Simulação (${esc(c.id)})</strong>
            <button type="button" data-sc="close" class="spice-btn">✕</button>
          </div>

          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="font-weight:600;">Tipo de Análise</span>
            <select data-sc="analysisType" style="padding:6px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};">
              <option value="tran" ${c.analysisType === "tran" || !c.analysisType ? "selected" : ""}>Transiente (.tran)</option>
              <option value="ac" ${c.analysisType === "ac" ? "selected" : ""}>Frequência / Bode (.ac)</option>
              <option value="dc" ${c.analysisType === "dc" ? "selected" : ""}>Varredura DC (.dc)</option>
              <option value="op" ${c.analysisType === "op" ? "selected" : ""}>Ponto de Operação (.op)</option>
            </select>
          </label>

          <div data-sc-sec="tran" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Passo (tstep)</span><input data-sc="tstep" value="${esc(c.tstep || "10u")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Tempo final (tstop)</span><input data-sc="tstop" value="${esc(c.tstop || "5m")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Início (tstart)</span><input data-sc="tstart" value="${esc(c.tstart || "")}" placeholder="0" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Passo máx (tmax)</span><input data-sc="tmax" value="${esc(c.tmax || "")}" placeholder="auto" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="grid-column:1 / -1;display:flex;align-items:center;gap:6px;"><input type="checkbox" data-sc="uic" ${c.uic ? "checked" : ""}> <span>Usar condições iniciais (<code>uic</code>)</span></label>
          </div>

          <div data-sc-sec="ac" style="display:none;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Varredura</span>
              <select data-sc="acSweep" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};">
                <option value="dec" ${(c.acSweep || "dec") === "dec" ? "selected" : ""}>Década (dec)</option>
                <option value="oct" ${c.acSweep === "oct" ? "selected" : ""}>Oitava (oct)</option>
                <option value="lin" ${c.acSweep === "lin" ? "selected" : ""}>Linear (lin)</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Pontos</span><input data-sc="acPoints" value="${esc(c.acPoints || "40")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Freq. inicial (fstart)</span><input data-sc="fstart" value="${esc(c.fstart || "1")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Freq. final (fstop)</span><input data-sc="fstop" value="${esc(c.fstop || "100k")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
          </div>

          <div data-sc-sec="dc" style="display:none;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Fonte</span><input data-sc="dcSource" value="${esc(c.dcSource || "V1")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Passo</span><input data-sc="dcStep" value="${esc(c.dcStep || "0.1")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Início</span><input data-sc="dcStart" value="${esc(c.dcStart ?? "0")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
            <label style="display:flex;flex-direction:column;gap:3px;"><span>Fim</span><input data-sc="dcStop" value="${esc(c.dcStop ?? "5")}" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};"></label>
          </div>

          <div data-sc-sec="op" style="display:none;padding:8px;border-radius:6px;border:1px dashed ${bd};opacity:0.85;">
            Calcula o ponto de operação em corrente contínua (<code>.op</code>).
          </div>

          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="font-weight:600;">Convergência / Solver (<code>.options</code>)</span>
            <select data-sc="convergence" style="padding:6px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};">
              <option value="standard" ${(c.convergence || "standard") === "standard" ? "selected" : ""}>Analógico padrão (trap, reltol=1e-3)</option>
              <option value="power" ${c.convergence === "power" ? "selected" : ""}>Chaveamento / Potência (gear, maxord=2)</option>
              <option value="precision" ${c.convergence === "precision" ? "selected" : ""}>Alta precisão (trap, reltol=1e-5)</option>
              <option value="custom" ${c.convergence === "custom" ? "selected" : ""}>Personalizado</option>
              <option value="none" ${c.convergence === "none" ? "selected" : ""}>Nenhuma (.options omitida)</option>
            </select>
          </label>

          <label data-sc-custom style="display:${c.convergence === "custom" ? "flex" : "none"};flex-direction:column;gap:3px;">
            <span>Opções personalizadas</span>
            <input data-sc="customOptions" value="${esc(c.customOptions || "")}" placeholder="method=gear reltol=1e-3" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};font-family:monospace;">
          </label>

          <label style="display:flex;flex-direction:column;gap:3px;">
            <span style="font-weight:600;">Diretivas extras (opcional)</span>
            <textarea data-sc="extraDirectives" rows="2" placeholder=".param Rload=100&#10;.temp 27" style="padding:5px 8px;border-radius:6px;border:1px solid ${bd};background:${inpBg};color:${fg};font-family:monospace;resize:vertical;">${esc(c.extraDirectives || "")}</textarea>
          </label>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
            <button type="button" data-sc="cancel" class="spice-btn">Cancelar</button>
            <button type="button" data-sc="save" class="spice-btn spice-btn-primary">Aplicar</button>
          </div>
        </div>
      `;

      const typeSel = overlay.querySelector('[data-sc="analysisType"]');
      const convSel = overlay.querySelector('[data-sc="convergence"]');
      const customWrap = overlay.querySelector('[data-sc-custom]');
      const syncSecs = () => {
        const t = typeSel.value;
        overlay.querySelectorAll("[data-sc-sec]").forEach(el => {
          el.style.display = el.dataset.scSec === t ? (t === "op" ? "block" : "grid") : "none";
        });
        customWrap.style.display = convSel.value === "custom" ? "flex" : "none";
      };
      typeSel.onchange = syncSecs;
      convSel.onchange = syncSecs;
      syncSecs();

      const close = () => overlay.remove();
      overlay.querySelector('[data-sc="close"]').onclick = close;
      overlay.querySelector('[data-sc="cancel"]').onclick = close;
      overlay.onclick = (e) => { if (e.target === overlay) close(); };

      overlay.querySelector('[data-sc="save"]').onclick = () => {
        pushUndo();
        const get = (k) => overlay.querySelector(`[data-sc="${k}"]`);
        c.analysisType = get("analysisType").value;
        c.tstep = get("tstep").value.trim() || "10u";
        c.tstop = get("tstop").value.trim() || "5m";
        c.tstart = get("tstart").value.trim();
        c.tmax = get("tmax").value.trim();
        c.uic = !!get("uic").checked;
        c.acSweep = get("acSweep").value;
        c.acPoints = get("acPoints").value.trim() || "40";
        c.fstart = get("fstart").value.trim() || "1";
        c.fstop = get("fstop").value.trim() || "100k";
        c.dcSource = get("dcSource").value.trim() || "V1";
        c.dcStart = get("dcStart").value.trim();
        c.dcStop = get("dcStop").value.trim();
        c.dcStep = get("dcStep").value.trim() || "0.1";
        c.convergence = get("convergence").value;
        c.customOptions = get("customOptions").value.trim();
        c.extraDirectives = get("extraDirectives").value.trim();
        close();
        renderAll();
        notify();
      };

      document.body.appendChild(overlay);
    }

    function editComponent(c) {
      if (!c || c.kind === "ground") return;
      if (c.kind === "sim_control") { openSimControlModal(c); return; }
      openInlineLabelEditor(c, c.kind === "net_label" ? "name" : "value");
    }

    function rotateSelected() {
      if (radialDrag) { radialDrag.rot = (radialDrag.rot + 90) % 360; renderPreview(); return; }
      if (state.tool === "place") { state.placingRot = (state.placingRot + 90) % 360; renderPreview(); return; }
      if (!state.selectedCompIds.size) return;
      pushUndo();
      for (const cid of state.selectedCompIds) {
        const c = state.components.find(x => x.id === cid);
        if (c) c.rot = ((c.rot || 0) + 90) % 360;
      }
      renderAll(); notify();
    }

    function flipSelectedX() {
      if (!state.selectedCompIds.size) return;
      pushUndo();
      for (const cid of state.selectedCompIds) {
        const c = state.components.find(x => x.id === cid);
        if (c) c.flipX = !c.flipX;
      }
      renderAll(); notify();
    }

    function deleteSelected() {
      if (!hasSelection()) return;
      pushUndo();
      if (state.selectedCompIds.size) {
        const removed = state.components.filter(c => state.selectedCompIds.has(c.id));
        spawnExitAnimations(removed);
        state.components = state.components.filter(c => !state.selectedCompIds.has(c.id));
      }
      if (state.selectedWireIds.size) {
        state.wires = state.wires.filter(w => !state.selectedWireIds.has(w.id));
      }
      clearSelection();
      renderAll(); notify();
    }

    function copySelected() {
      if (!hasSelection()) return;
      const comps = state.components.filter(c => state.selectedCompIds.has(c.id));
      const wires = state.wires.filter(w => state.selectedWireIds.has(w.id));
      if (!comps.length && !wires.length) return;
      state.clipboard = clone({ components: comps, wires });
      state.pasteCount = 0;
    }

    function pasteClipboard() {
      if (!state.clipboard) return;
      const { components = [], wires = [] } = state.clipboard;
      if (!components.length && !wires.length) return;
      pushUndo();
      state.pasteCount += 1;
      const delta = G() * state.pasteCount;
      clearSelection();

      for (const orig of components) {
        const sym = S().getSymbol(orig.kind);
        const copy = clone(orig);
        if (orig.kind === "ground") {
          copy.id = `GND_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 4)}`;
        } else if (orig.kind === "net_label") {
          copy.id = `LBL_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 4)}`;
        } else {
          copy.id = nextRefDes(sym?.prefix || "U");
        }
        copy.x = (copy.x || 0) + delta;
        copy.y = (copy.y || 0) + delta;
        markAdded(copy.id);
        state.components.push(copy);
        state.selectedCompIds.add(copy.id);
      }

      for (const orig of wires) {
        const copy = clone(orig);
        copy.id = `w_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 5)}`;
        copy.points = (copy.points || []).map(([px, py]) => [px + delta, py + delta]);
        state.wires.push(copy);
        state.selectedWireIds.add(copy.id);
      }

      syncPrimarySelection();
      renderAll();
      notify();
    }

    function undo() {
      if (!state.undoStack.length) return;
      state.redoStack.push(clone({ components: state.components, wires: state.wires }));
      const prev = state.undoStack.pop();
      state.components = prev.components;
      state.wires = prev.wires;
      clearSelection();
      renderAll(); notify();
    }

    function redo() {
      if (!state.redoStack.length) return;
      state.undoStack.push(clone({ components: state.components, wires: state.wires }));
      const next = state.redoStack.pop();
      state.components = next.components;
      state.wires = next.wires;
      clearSelection();
      renderAll(); notify();
    }

    // Navegação estilo Board: mouse + toque (pan com botão do meio/direito/espaço/fundo vazio + pinça 2 dedos)
    svg.style.touchAction = "none";
    const activePointers = new Map();
    let pinchState = null;
    let rightPanMoved = false;

    function getPinchMetrics() {
      const pts = Array.from(activePointers.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      return {
        dist: Math.max(1, Math.hypot(dx, dy)),
        mx: (pts[0].x + pts[1].x) / 2,
        my: (pts[0].y + pts[1].y) / 2
      };
    }

    function setPanCursor(grabbing) {
      svg.style.cursor = grabbing ? "grabbing" : "";
    }

    // Menu circular radial (botão direito no vazio, estilo Lousa com submenus por categoria)
    const SPICE_RADIAL_STORAGE_KEY = "paperdash-spice-radial-menu-config-v2";
    const SPICE_RADIAL_CATEGORIES = [
      {
        pageId: "passives",
        category: "Passivos",
        label: "Passivos",
        shortLabel: "Pass.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 12h3l2-5 3 10 3-10 2 5h5"/>`
      },
      {
        pageId: "sources",
        category: "Fontes",
        label: "Fontes",
        shortLabel: "Fontes",
        icon: `<circle cx="12" cy="12" r="8"/><path stroke-linecap="round" d="M12 7.5v3.5m-1.75-1.75h3.5M10.25 15.5h3.5"/>`
      },
      {
        pageId: "semis",
        category: "Semicondutores",
        label: "Semicondutores",
        shortLabel: "Semi.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 12h4m8 0h4M8 7l8 5-8 5V7zm8 0v10"/>`
      },
      {
        pageId: "control",
        category: "Controle",
        label: "Controle",
        shortLabel: "Ctrl.",
        icon: `<polygon points="12,4 20,12 12,20 4,12" stroke-linejoin="round"/><path stroke-linecap="round" d="M10 12h4"/>`
      },
      {
        pageId: "analog",
        category: "Analógico",
        label: "Analógico",
        shortLabel: "Anal.",
        icon: `<polygon points="5,5 5,19 19,12" stroke-linejoin="round"/><path stroke-linecap="round" d="M8 9.5h2.5M9.25 8.25v2.5M8 14.5h2.5"/>`
      },
      {
        pageId: "conn",
        category: "Conexões",
        label: "Conexões",
        shortLabel: "Conex.",
        icon: `<path stroke-linecap="round" d="M12 5v7M7 12h10M9 15.5h6M10.5 19h3"/>`
      }
    ];
    const DEFAULT_RADIAL_IDS = [
      ...SPICE_RADIAL_CATEGORIES.map(cat => `page:${cat.pageId}`),
      "__wire__"
    ];
    const SPICE_EDITABLE_PAGES = [
      { id: "main", label: "Menu Principal" },
      ...SPICE_RADIAL_CATEGORIES.map(cat => ({ id: cat.pageId, label: cat.label })),
      { id: "subckts", label: "Subcircuitos" }
    ];
    const RADIAL_SHORT_LABELS = {
      resistor: "R",
      capacitor: "C",
      inductor: "L",
      transformer: "K",
      vsource: "V",
      isource: "I",
      diode: "D",
      zener: "DZ",
      bjt_npn: "NPN",
      bjt_pnp: "PNP",
      mos_n: "MOS",
      mos_p: "PMOS",
      sw_v: "SW",
      e_src: "E",
      g_src: "G",
      opamp_ideal: "OpAmp",
      ground: "GND",
      net_label: "Nó",
      __wire__: "Fio"
    };

    const escapeAttr = (s) => String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

    let spiceRadialConfigCache = null;

    function loadSpiceRadialConfig() {
      if (spiceRadialConfigCache) return spiceRadialConfigCache;
      try {
        const raw = localStorage.getItem(SPICE_RADIAL_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === "object" && parsed.sections && typeof parsed.sections === "object") {
          spiceRadialConfigCache = parsed;
          return spiceRadialConfigCache;
        }
      } catch (_) { }
      spiceRadialConfigCache = {
        sections: {
          main: {
            items: [...DEFAULT_RADIAL_IDS],
            maxItems: 12
          }
        }
      };
      return spiceRadialConfigCache;
    }

    function saveSpiceRadialConfig(cfg) {
      const clean = cfg && typeof cfg === "object" && cfg.sections
        ? cfg
        : { sections: { main: { items: [...DEFAULT_RADIAL_IDS], maxItems: 12 } } };
      spiceRadialConfigCache = JSON.parse(JSON.stringify(clean));
      try {
        localStorage.setItem(SPICE_RADIAL_STORAGE_KEY, JSON.stringify(spiceRadialConfigCache));
      } catch (_) { }
    }

    function buildSpiceRadialCatalog() {
      const topList = [];
      const map = new Map();
      const byPage = new Map();
      for (const cat of SPICE_RADIAL_CATEGORIES) byPage.set(cat.pageId, []);
      byPage.set("subckts", []);

      for (const cat of SPICE_RADIAL_CATEGORIES) {
        const iconSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${cat.icon}</svg>`;
        const pageItem = {
          id: `page:${cat.pageId}`,
          kind: `page:${cat.pageId}`,
          pageId: cat.pageId,
          label: cat.label,
          shortLabel: cat.shortLabel,
          iconSvg,
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="text-[8px] font-semibold leading-none">${escapeAttr(cat.shortLabel)}</span></span>`
        };
        topList.push(pageItem);
        map.set(pageItem.id, pageItem);
      }

      const syms = Object.values(S().SYMBOLS || {});
      for (const sym of syms) {
        const shortLabel = RADIAL_SHORT_LABELS[sym.kind] || sym.prefix || sym.label.slice(0, 4);
        const iconSvg = `<svg width="20" height="20" viewBox="-50 -50 100 100" aria-hidden="true">${sym.svgBody}</svg>`;
        const item = {
          id: sym.kind,
          kind: sym.kind,
          label: sym.label,
          shortLabel,
          category: sym.category,
          iconSvg,
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="text-[8.5px] font-semibold leading-none">${escapeAttr(shortLabel)}</span></span>`
        };
        map.set(item.id, item);
        const catDef = SPICE_RADIAL_CATEGORIES.find(c => c.category === sym.category);
        if (catDef) {
          byPage.get(catDef.pageId).push(item);
        } else if (sym.isCustom || sym.category === "Subcircuitos") {
          byPage.get("subckts").push(item);
        }
      }

      if (byPage.get("subckts").length) {
        const subIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path stroke-linecap="round" d="M8 9h8M8 13h5"/></svg>`;
        const subPageItem = {
          id: "page:subckts",
          kind: "page:subckts",
          pageId: "subckts",
          label: "Subcircuitos",
          shortLabel: "Subckt",
          iconSvg: subIcon,
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${subIcon}<span class="text-[8px] font-semibold leading-none">Subckt</span></span>`
        };
        topList.push(subPageItem);
        map.set(subPageItem.id, subPageItem);
      }

      const wireSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 18V10h16V6"/></svg>`;
      const wireItem = {
        id: "__wire__",
        kind: "__wire__",
        label: "Desenhar fio (W)",
        shortLabel: RADIAL_SHORT_LABELS.__wire__,
        iconSvg: wireSvg,
        rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${wireSvg}<span class="text-[8.5px] font-semibold leading-none">${escapeAttr(RADIAL_SHORT_LABELS.__wire__)}</span></span>`
      };
      topList.push(wireItem);
      map.set(wireItem.id, wireItem);

      return { topList, map, byPage };
    }

    function getDefaultSpicePageItems(pageId, catalog = null) {
      const cat = catalog || buildSpiceRadialCatalog();
      if (pageId === "main") {
        return DEFAULT_RADIAL_IDS.map(id => cat.map.get(id)).filter(Boolean);
      }
      return cat.byPage.get(pageId) || [];
    }

    function getActiveRadialItems(pageId = "main") {
      const cat = buildSpiceRadialCatalog();
      const cfg = loadSpiceRadialConfig();
      const sec = cfg.sections?.[pageId];
      const defaults = getDefaultSpicePageItems(pageId, cat);
      const ids = Array.isArray(sec?.items) ? sec.items.slice() : defaults.map(it => it.id);
      if (pageId === "main" && cat.byPage.get("subckts")?.length && !ids.includes("page:subckts")) {
        ids.push("page:subckts");
      }
      if (pageId !== "main") {
        for (const def of defaults) {
          if (def.id && !ids.includes(def.id)) {
            const sym = S().getSymbol(def.id);
            if (sym?.isCustom) ids.push(def.id);
          }
        }
      }
      const maxN = Number(sec?.maxItems);
      const limit = Number.isFinite(maxN) && maxN >= 3 ? Math.min(16, Math.round(maxN)) : 12;
      return ids.map(id => cat.map.get(id)).filter(Boolean).slice(0, limit);
    }

    const radialEl = document.createElement("div");
    radialEl.className = "spice-radial-menu hidden";
    radialEl.setAttribute("role", "menu");
    radialEl.setAttribute("aria-label", "Inserir componente");
    container.appendChild(radialEl);

    let settingsOpen = false;
    let radialPage = "main";
    let radialPageStack = [];
    let radialOrigin = { clientX: 0, clientY: 0, sx: 0, sy: 0 };

    function closeSettingsPopover() {
      settingsOpen = false;
      if (settingsPopEl) settingsPopEl.classList.add("hidden");
      if (settingsFabEl) settingsFabEl.setAttribute("aria-expanded", "false");
    }

    function openSpiceRadialMenuEditor() {
      closeRadialMenu();
      closeSettingsPopover();
      if (!root.RadialMenuEditor || typeof root.RadialMenuEditor.open !== "function") {
        if (typeof root.showToast === "function") {
          root.showToast("Editor do menu circular indisponível.", "error");
        }
        return;
      }
      const cat = buildSpiceRadialCatalog();
      root.RadialMenuEditor.open({
        editablePages: SPICE_EDITABLE_PAGES,
        loadConfig: loadSpiceRadialConfig,
        saveConfig: saveSpiceRadialConfig,
        getDefaultPageItems: (pageId) => getDefaultSpicePageItems(pageId, cat),
        getCatalogMap: () => cat.map,
        getSidebarTopItems: () => cat.topList,
        getSidebarChildren: (parentId) => {
          if (String(parentId || "").startsWith("page:")) {
            return cat.byPage.get(parentId.slice(5)) || [];
          }
          return [];
        },
        allowAddSubmenu: true,
        ariaLabel: "Editor do Menu Circular do SPICE"
      });
    }

    function readSpicePrefs() {
      try { return JSON.parse(localStorage.getItem("paperdash_spice_prefs_v1")) || {}; } catch (e) { return {}; }
    }
    function writeSpicePrefs(patch) {
      try { localStorage.setItem("paperdash_spice_prefs_v1", JSON.stringify({ ...readSpicePrefs(), ...patch })); } catch (e) { /* sem storage */ }
    }

    function renderSettingsPopover() {
      if (!settingsPopEl) return;
      const curTimeout = Number.isFinite(Number(readSpicePrefs().simTimeoutSec))
        ? Math.max(0, Number(readSpicePrefs().simTimeoutSec))
        : 20;
      const presets = [
        { label: "10s", val: 10 },
        { label: "20s", val: 20 },
        { label: "60s", val: 60 },
        { label: "120s", val: 120 },
        { label: "Sem limite", val: 0 }
      ];
      settingsPopEl.innerHTML = `
        <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações do SPICE Studio</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">Simulação e menu circular</div>
          </div>
          <button type="button" data-role="settings-close" aria-label="Fechar"
            class="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        <div class="p-3.5 space-y-3 max-h-[70vh] overflow-y-auto">
          <div class="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Tempo máximo de simulação (s)</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Limite até erro de timeout (0 = sem limite).</div>
              </div>
              <input type="number" min="0" max="600" step="5" data-role="settings-timeout" value="${curTimeout}"
                class="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-right text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500">
            </div>
            <div class="flex flex-wrap gap-1">
              ${presets.map(p => `<button type="button" data-timeout-preset="${p.val}"
                class="px-2 py-0.5 rounded-md text-[11px] font-medium border ${curTimeout === p.val ? "bg-brand-600 text-white border-brand-600" : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400"}">${p.label}</button>`).join("")}
            </div>
          </div>

          <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">Menu circular</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Personalize a ordem, visibilidade e limite de ícones.</div>
            </div>
            <button type="button" data-role="settings-edit-radial"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shrink-0 transition">
              Editar
            </button>
          </div>
        </div>
      `;
      const closeBtn = settingsPopEl.querySelector('[data-role="settings-close"]');
      if (closeBtn) closeBtn.onclick = closeSettingsPopover;
      const editBtn = settingsPopEl.querySelector('[data-role="settings-edit-radial"]');
      if (editBtn) editBtn.onclick = openSpiceRadialMenuEditor;

      const timeoutInp = settingsPopEl.querySelector('[data-role="settings-timeout"]');
      const saveTimeout = (rawVal) => {
        const num = Number(rawVal);
        const clamped = Number.isFinite(num) ? Math.min(600, Math.max(0, Math.round(num))) : 20;
        writeSpicePrefs({ simTimeoutSec: clamped });
        renderSettingsPopover();
      };
      if (timeoutInp) {
        timeoutInp.onchange = () => saveTimeout(timeoutInp.value);
      }
      settingsPopEl.querySelectorAll("[data-timeout-preset]").forEach(btn => {
        btn.onclick = () => saveTimeout(btn.dataset.timeoutPreset);
      });
    }

    function openSettingsPopover() {
      if (!settingsPopEl) return;
      closeRadialMenu();
      settingsOpen = true;
      settingsPopEl.classList.remove("hidden");
      if (settingsFabEl) settingsFabEl.setAttribute("aria-expanded", "true");
      renderSettingsPopover();
    }

    function toggleSettingsPopover() {
      if (settingsOpen) closeSettingsPopover();
      else openSettingsPopover();
    }

    if (settingsFabEl) {
      settingsFabEl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleSettingsPopover();
      });
    }
    const stopPropagation = (ev) => ev.stopPropagation();
    if (settingsPopEl) {
      settingsPopEl.addEventListener("pointerdown", stopPropagation);
      settingsPopEl.addEventListener("wheel", stopPropagation);
    }
    if (settingsFabWrapEl) {
      settingsFabWrapEl.addEventListener("pointerdown", stopPropagation);
      settingsFabWrapEl.addEventListener("wheel", stopPropagation);
    }

    function onGlobalPointerDown(ev) {
      if (!settingsOpen) return;
      if (settingsPopEl?.contains(ev.target) || settingsFabWrapEl?.contains(ev.target)) return;
      closeSettingsPopover();
    }
    window.addEventListener("pointerdown", onGlobalPointerDown, true);

    function closeRadialMenu() {
      radialPage = "main";
      radialPageStack = [];
      radialEl.setAttribute("data-open", "false");
      radialEl.classList.add("hidden");
    }

    function renderRadialMenuPage(pageId = "main", animateOpen = false) {
      const { sx, sy } = radialOrigin;
      const radius = 78;
      const hoverShift = 8;
      const items = getActiveRadialItems(pageId);
      const cfg = loadSpiceRadialConfig();
      const sec = cfg.sections?.[pageId];
      const nextSecId = sec?.nextSectionId && cfg.sections?.[sec.nextSectionId] ? sec.nextSectionId : null;
      const isSub = pageId !== "main";

      radialEl.innerHTML = "";

      const ring = document.createElement("div");
      ring.className = "pdf-radial-ring";
      radialEl.appendChild(ring);

      const caption = document.createElement("div");
      caption.className = "pdf-radial-caption";
      caption.setAttribute("data-visible", "false");

      const setHoverCaption = (text) => {
        caption.textContent = text || "";
        caption.setAttribute("data-visible", text ? "true" : "false");
      };

      const hubWrap = document.createElement("div");
      hubWrap.className = "pdf-radial-hub";
      if (nextSecId) hubWrap.style.gap = "6px";

      const hubBtn = document.createElement("button");
      hubBtn.type = "button";
      hubBtn.className = "pdf-radial-hub-btn";
      if (nextSecId) { hubBtn.style.width = "34px"; hubBtn.style.height = "34px"; }
      const hubTitle = isSub ? "Voltar" : "Fechar menu";
      hubBtn.title = hubTitle;
      hubBtn.setAttribute("aria-label", hubTitle);
      hubBtn.setAttribute("data-hovered", "false");
      hubBtn.innerHTML = isSub
        ? `<svg class="w-4 h-4 pointer-events-none" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
        : `<svg class="w-4 h-4 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;
      hubBtn.addEventListener("pointerenter", () => {
        hubBtn.setAttribute("data-hovered", "true");
        setHoverCaption(hubTitle);
      });
      hubBtn.addEventListener("pointerleave", () => {
        hubBtn.setAttribute("data-hovered", "false");
        setHoverCaption("");
      });
      hubBtn.onclick = (ev) => {
        ev.stopPropagation();
        if (isSub) {
          const prev = radialPageStack.pop() || "main";
          radialPage = prev;
          renderRadialMenuPage(prev, false);
        } else {
          closeRadialMenu();
        }
      };
      hubWrap.appendChild(hubBtn);

      if (nextSecId) {
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "pdf-radial-hub-btn";
        nextBtn.style.width = "34px";
        nextBtn.style.height = "34px";
        const nextTitle = cfg.sections?.[nextSecId]?.label || "Próximo submenu";
        nextBtn.title = nextTitle;
        nextBtn.setAttribute("aria-label", nextTitle);
        nextBtn.setAttribute("data-hovered", "false");
        nextBtn.innerHTML = `<svg class="w-4 h-4 pointer-events-none" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>`;
        nextBtn.addEventListener("pointerenter", () => {
          nextBtn.setAttribute("data-hovered", "true");
          setHoverCaption(nextTitle);
        });
        nextBtn.addEventListener("pointerleave", () => {
          nextBtn.setAttribute("data-hovered", "false");
          setHoverCaption("");
        });
        nextBtn.onclick = (ev) => {
          ev.stopPropagation();
          radialPageStack.push(pageId);
          radialPage = nextSecId;
          renderRadialMenuPage(nextSecId, false);
        };
        hubWrap.appendChild(nextBtn);
      }

      radialEl.appendChild(hubWrap);

      const count = Math.max(1, items.length);
      items.forEach((item, i) => {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        const rx = +(Math.cos(angle) * radius).toFixed(2);
        const ry = +(Math.sin(angle) * radius).toFixed(2);
        const rxh = +(Math.cos(angle) * (radius + hoverShift)).toFixed(2);
        const ryh = +(Math.sin(angle) * (radius + hoverShift)).toFixed(2);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pdf-radial-item spice-radial-item";
        btn.dataset.itemId = item.id;
        btn.setAttribute("data-hovered", "false");
        btn.style.setProperty("--rx", rx + "px");
        btn.style.setProperty("--ry", ry + "px");
        btn.style.setProperty("--rx-hover", rxh + "px");
        btn.style.setProperty("--ry-hover", ryh + "px");
        const isPage = String(item.id || "").startsWith("page:");
        const sym = (!isPage && item.kind !== "__wire__") ? S().getSymbol(item.kind) : null;
        const label = isPage ? item.label : (sym ? sym.label : "Desenhar fio (W)");
        btn.title = label;
        btn.setAttribute("aria-label", label);
        const iconSvg = isPage
          ? item.iconSvg
          : (sym
            ? `<svg width="24" height="24" viewBox="-50 -50 100 100" aria-hidden="true">${sym.svgBody}</svg>`
            : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 18V10h16V6"/></svg>`);
        btn.innerHTML = `${iconSvg}<span>${escapeAttr(item.shortLabel)}</span>`;
        btn.addEventListener("pointerenter", () => {
          btn.setAttribute("data-hovered", "true");
          setHoverCaption(label);
        });
        btn.addEventListener("pointerleave", () => {
          btn.setAttribute("data-hovered", "false");
          setHoverCaption("");
        });
        if (isPage) {
          btn.onclick = (ev) => {
            ev.stopPropagation();
            const targetPage = item.id.slice(5);
            radialPageStack.push(pageId);
            radialPage = targetPage;
            renderRadialMenuPage(targetPage, false);
          };
        } else if (item.kind === "__wire__") {
          btn.onclick = (ev) => {
            ev.stopPropagation();
            setTool("wire");
            state.wireStart = [sx, sy];
            renderPreview();
            closeRadialMenu();
            svg.focus({ preventScroll: true });
          };
        } else if (sym) {
          btn.onpointerdown = (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            radialDrag = { kind: sym.kind, rot: 0, startX: ev.clientX, startY: ev.clientY, moved: false };

            const onMove = (mv) => {
              if (!radialDrag) return;
              if (!radialDrag.moved && Math.hypot(mv.clientX - radialDrag.startX, mv.clientY - radialDrag.startY) > 6) {
                radialDrag.moved = true;
                closeRadialMenu();
              }
              if (radialDrag.moved) {
                const w = clientToWorld(mv.clientX, mv.clientY);
                state.cursorWorld = { x: snap(w.x), y: snap(w.y) };
                renderPreview();
              }
            };

            const onEnd = (up) => {
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onEnd);
              window.removeEventListener("pointercancel", onEnd);
              const drag = radialDrag;
              radialDrag = null;
              if (drag && drag.moved && up.type === "pointerup") {
                const r = svg.getBoundingClientRect();
                if (up.clientX >= r.left && up.clientX <= r.right && up.clientY >= r.top && up.clientY <= r.bottom) {
                  const w = clientToWorld(up.clientX, up.clientY);
                  placeSymbol(sym, snap(w.x), snap(w.y), drag.rot);
                  return;
                }
              }
              renderPreview();
            };

            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onEnd);
            window.addEventListener("pointercancel", onEnd);
          };
        }
        radialEl.appendChild(btn);
      });

      radialEl.appendChild(caption);
      if (animateOpen) {
        radialEl.setAttribute("data-open", "false");
        radialEl.classList.remove("hidden");
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!radialEl.classList.contains("hidden")) {
              radialEl.setAttribute("data-open", "true");
            }
          });
        });
      }
    }

    // Coloca um componente do menu circular no esquemático
    function placeSymbol(sym, x, y, rot) {
      pushUndo();
      const id = sym.kind === "ground"
        ? `GND_${Date.now().toString(36).slice(-4)}`
        : sym.kind === "net_label"
          ? `LBL_${Date.now().toString(36).slice(-4)}`
          : nextRefDes(sym.prefix);
      state.components.push(Object.assign(
        { id, kind: sym.kind, x, y, rot, flipX: false, flipY: false },
        clone(sym.defaults || {})
      ));
      markAdded(id);
      clearSelection();
      state.selectedCompIds.add(id);
      syncPrimarySelection();
      renderAll();
      notify();
      svg.focus({ preventScroll: true });
    }

    // Atalhos do menu circular: o mesmo que escolher o ícone, no ponto do mouse
    const shortcuts = {
      active: () => svg.isConnected && !!svg.getClientRects().length,
      describe(id) {
        const label = buildSpiceRadialCatalog().map.get(id)?.label;
        return label && (id.startsWith("page:") ? `Abrir o submenu "${label}"` : label);
      },
      run(id, x, y) {
        const at = root.RadialShortcuts.within(svg, x, y);
        const w = clientToWorld(at.x, at.y);
        closeRadialMenu();
        if (id === "__wire__") {
          setTool("wire");
          state.wireStart = [snap(w.x), snap(w.y)];
          renderPreview();
          svg.focus({ preventScroll: true });
        } else if (id.startsWith("page:")) {
          openRadialMenu(at.x, at.y, w.x, w.y);
          radialPageStack.push("main");
          radialPage = id.slice(5);
          renderRadialMenuPage(radialPage, false);
        } else {
          const sym = S().getSymbol(id);
          if (sym) placeSymbol(sym, snap(w.x), snap(w.y), 0);
        }
      },
    };
    (root.RadialShortcutRunners ||= {}).spice = shortcuts;

    function openRadialMenu(clientX, clientY, worldX, worldY) {
      closeSettingsPopover();
      const size = 224;
      const half = size / 2;
      const margin = 14;
      const cx = Math.min(Math.max(clientX, half + margin), Math.max(half + margin, window.innerWidth - half - margin));
      const cy = Math.min(Math.max(clientY, half + margin), Math.max(half + margin, window.innerHeight - half - margin));
      radialOrigin = { clientX: cx, clientY: cy, sx: snap(worldX), sy: snap(worldY) };
      radialPage = "main";
      radialPageStack = [];
      radialEl.style.left = Math.round(cx - half) + "px";
      radialEl.style.top = Math.round(cy - half) + "px";
      renderRadialMenuPage("main", true);
    }

    svg.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (rightPanMoved) {
        rightPanMoved = false;
        return;
      }
      const elComp = e.target?.closest?.(".spice-sch-comp");
      let comp = elComp ? state.components.find(x => x.id === elComp.dataset.id) : null;
      const w = clientToWorld(e.clientX, e.clientY);
      if (!comp) {
        for (let i = state.components.length - 1; i >= 0; i--) {
          const c = state.components[i];
          const b = getComponentBounds(c);
          if (w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY) {
            comp = c;
            break;
          }
        }
      }
      const hasMultiSel = state.selectedCompIds.size >= 1 && (state.selectedCompIds.size + state.selectedWireIds.size >= 2);
      if (hasMultiSel) {
        const b = getSelectionBounds(20);
        const insideSel = (comp && state.selectedCompIds.has(comp.id))
          || (b && w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY);
        if (insideSel) {
          closeCtxMenu();
          closeRadialMenu();
          closeSettingsPopover();
          state.simSelectionActive = true;
          renderSimSelection();
          return;
        }
      }
      if (comp) {
        closeRadialMenu();
        state.selectedCompIds.clear();
        state.selectedWireIds.clear();
        state.selectedCompIds.add(comp.id);
        syncPrimarySelection();
        renderAll();
        openCompCtxMenu(comp, e.clientX, e.clientY);
        return;
      }
      openRadialMenu(e.clientX, e.clientY, w.x, w.y);
    });

    // Fase de captura: ao mover nome/valor, clicar em qualquer lugar fixa na posição clicada
    svg.addEventListener("pointerdown", (e) => {
      if (state.movingLabel && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        commitMoveLabel(e.clientX, e.clientY);
      }
    }, true);

    // Pointer events no SVG
    svg.addEventListener("pointerdown", (e) => {
      if (e.button === 0) closeRadialMenu();
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2 dedos: entra em modo pinça (zoom + pan simultâneos)
      if (activePointers.size === 2) {
        if (state.drag?.type === "comp" && state.drag.moved) notify();
        state.drag = null;
        const r = svg.getBoundingClientRect();
        const pm = getPinchMetrics();
        pinchState = {
          startDist: pm.dist,
          startZoom: state.vp.zoom,
          lastMx: pm.mx - r.left,
          lastMy: pm.my - r.top
        };
        setPanCursor(true);
        return;
      }

      const w = clientToWorld(e.clientX, e.clientY);
      const sx = snap(w.x), sy = snap(w.y);
      if (e.button === 1 || e.button === 2 || state.spaceDown) {
        if (e.button === 2) rightPanMoved = false;
        state.drag = { type: "pan", btn: e.button, startX: e.clientX, startY: e.clientY, origX: state.vp.x, origY: state.vp.y };
        setPanCursor(true);
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (state.tool === "place" && state.placingKind) {
        const sym = S().getSymbol(state.placingKind);
        pushUndo();
        const id = state.placingKind === "ground"
          ? `GND_${Date.now().toString(36).slice(-4)}`
          : state.placingKind === "net_label"
            ? `LBL_${Date.now().toString(36).slice(-4)}`
            : nextRefDes(sym.prefix);
        state.components.push(Object.assign({ id, kind: sym.kind, x: sx, y: sy, rot: state.placingRot, flipX: false, flipY: false }, clone(sym.defaults || {})));
        markAdded(id);
        state.selectedId = id;
        renderAll(); notify();
        return;
      }
      if (state.tool === "wire") {
        if (!state.wireStart) {
          state.wireStart = [sx, sy];
        } else {
          const [x0, y0] = state.wireStart;
          if (sx !== x0 || sy !== y0) {
            pushUndo();
            const pts = (sx !== x0 && sy !== y0) ? [[x0, y0], [sx, y0], [sx, sy]] : [[x0, y0], [sx, sy]];
            state.wires.push({ id: "w_" + Date.now().toString(36).slice(-5), points: pts });
            notify();
          }
          state.wireStart = null;
        }
        renderAll();
        return;
      }
      // Modo seleção em área vazia:
      // - Mouse (botão esquerdo): caixa de seleção (marquee) igual à Lousa
      // - Toque (1 dedo): arrasta para navegar (pan)
      if (!e.shiftKey) clearSelection();
      if (e.button === 0 && e.pointerType !== "touch") {
        state.drag = {
          type: "marquee",
          startWorld: w,
          curWorld: w,
          additive: e.shiftKey,
          baseComps: new Set(state.selectedCompIds),
          baseWires: new Set(state.selectedWireIds)
        };
        svg.focus({ preventScroll: true });
        svg.setPointerCapture(e.pointerId);
        renderAll();
        return;
      }
      renderAll();
      state.drag = { type: "pan", btn: e.button, startX: e.clientX, startY: e.clientY, origX: state.vp.x, origY: state.vp.y };
      setPanCursor(true);
      svg.setPointerCapture(e.pointerId);
    });

    svg.addEventListener("pointermove", (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (pinchState && activePointers.size >= 2) {
        const r = svg.getBoundingClientRect();
        const pm = getPinchMetrics();
        const mx = pm.mx - r.left;
        const my = pm.my - r.top;
        // Aplica pan pelo deslocamento do ponto médio
        state.vp.x += mx - pinchState.lastMx;
        state.vp.y += my - pinchState.lastMy;
        // Aplica zoom ancorado no ponto médio
        const nextZoom = Math.min(5, Math.max(0.2, pinchState.startZoom * (pm.dist / pinchState.startDist)));
        const scale = nextZoom / state.vp.zoom;
        state.vp.x = mx - (mx - state.vp.x) * scale;
        state.vp.y = my - (my - state.vp.y) * scale;
        state.vp.zoom = nextZoom;
        pinchState.lastMx = mx;
        pinchState.lastMy = my;
        applyViewport();
        return;
      }
      if (state.drag?.type === "pan") {
        const dx = e.clientX - state.drag.startX;
        const dy = e.clientY - state.drag.startY;
        if (state.drag.btn === 2 && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) rightPanMoved = true;
        state.vp.x = state.drag.origX + dx;
        state.vp.y = state.drag.origY + dy;
        applyViewport();
        return;
      }
      const w = clientToWorld(e.clientX, e.clientY);
      if (state.movingLabel) {
        const mc = state.components.find(x => x.id === state.movingLabel.compId);
        if (mc) {
          mc[labelOffsetKey(state.movingLabel.kind)] = { x: Math.round(w.x - mc.x), y: Math.round(w.y - mc.y) };
          renderComponents();
        }
        return;
      }
      state.cursorWorld = { x: snap(w.x), y: snap(w.y) };
      if (state.drag?.type === "marquee") {
        state.drag.curWorld = w;
        const isCrossing = w.x < state.drag.startWorld.x;
        const x0 = Math.min(state.drag.startWorld.x, w.x);
        const y0 = Math.min(state.drag.startWorld.y, w.y);
        const x1 = Math.max(state.drag.startWorld.x, w.x);
        const y1 = Math.max(state.drag.startWorld.y, w.y);
        state.selectedCompIds = new Set(state.drag.additive ? state.drag.baseComps : []);
        state.selectedWireIds = new Set(state.drag.additive ? state.drag.baseWires : []);
        for (const c of state.components) {
          const b = getComponentBounds(c);
          const hit = isCrossing
            ? (b.maxX >= x0 && b.minX <= x1 && b.maxY >= y0 && b.minY <= y1)
            : (b.minX >= x0 && b.maxX <= x1 && b.minY >= y0 && b.maxY <= y1);
          if (hit) state.selectedCompIds.add(c.id);
        }
        for (const wire of state.wires) {
          const hit = isCrossing
            ? wireIntersectsBox(wire, x0, y0, x1, y1)
            : wireFullyInsideBox(wire, x0, y0, x1, y1);
          if (hit) state.selectedWireIds.add(wire.id);
        }
        syncPrimarySelection();
        renderAll();
        return;
      }
      if (state.drag?.type === "comp") {
        const dx = snap(w.x - state.drag.startWorld.x);
        const dy = snap(w.y - state.drag.startWorld.y);
        if (dx !== state.drag.lastDx || dy !== state.drag.lastDy) {
          if (!state.drag.moved) { pushUndo(); state.drag.moved = true; }
          state.drag.lastDx = dx;
          state.drag.lastDy = dy;
          for (const [cid, orig] of state.drag.compOrigins.entries()) {
            const c = state.components.find(x => x.id === cid);
            if (c) { c.x = orig.x + dx; c.y = orig.y + dy; }
          }
          for (const [wid, ptsOrig] of state.drag.wireOrigins.entries()) {
            const wire = state.wires.find(x => x.id === wid);
            if (wire) wire.points = ptsOrig.map(p => [p[0] + dx, p[1] + dy]);
          }
          renderAll();
        }
        return;
      }
      renderPreview();
    });

    function onPointerEnd(e) {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) pinchState = null;
      const wasMarquee = state.drag?.type === "marquee";
      if (state.drag?.type === "comp" && state.drag.moved) notify();
      if (state.drag?.type === "pan") setPanCursor(false);
      if (activePointers.size === 0) state.drag = null;
      if (wasMarquee) renderPreview();
    }
    svg.addEventListener("pointerup", onPointerEnd);
    svg.addEventListener("pointercancel", onPointerEnd);

    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      closeInlineEditor(true);
      closeRadialMenu();
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        state.vp.x -= e.deltaX || e.deltaY;
        state.vp.y -= e.deltaX ? e.deltaY : 0;
        applyViewport();
        return;
      }
      const r = svg.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      const nextZoom = Math.min(5, Math.max(0.2, state.vp.zoom * factor));
      const scale = nextZoom / state.vp.zoom;
      state.vp.x = mx - (mx - state.vp.x) * scale;
      state.vp.y = my - (my - state.vp.y) * scale;
      state.vp.zoom = nextZoom;
      applyViewport();
    }, { passive: false });

    svg.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (k === " ") state.spaceDown = true;
      else if (k === "escape") { closeCtxMenu(); cancelMoveLabel(); clearSimSelection(); closeRadialMenu(); closeSettingsPopover(); setTool("select"); }
      else if (k === "r") rotateSelected();
      else if (k === "h") flipSelectedX();
      else if (k === "w") setTool(state.tool === "wire" ? "select" : "wire");
      else if (k === "delete" || k === "backspace") { e.preventDefault(); deleteSelected(); }
    });
    svg.addEventListener("keyup", (e) => { if (e.key === " ") state.spaceDown = false; });

    function onGlobalKeydown(e) {
      if (!container.isConnected || container.offsetParent === null) return;
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable)) return;

      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (spiceFullscreen) toggleSpiceFullscreen(false);
        closeCtxMenu();
        cancelMoveLabel();
        clearSimSelection();
        closeRadialMenu();
        closeSettingsPopover();
        setTool("select");
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && k === "w") {
        if (e.target === svg || svg.contains(e.target)) return;
        e.preventDefault();
        setTool(state.tool === "wire" ? "select" : "wire");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === "c") {
        e.preventDefault();
        copySelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === "v") {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
        e.preventDefault();
        if (k === "y" || (k === "z" && e.shiftKey)) redo();
        else undo();
        return;
      }

      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (!hasSelection()) return;
      if (e.target === svg || svg.contains(e.target)) return; // já tratado no listener do svg
      e.preventDefault();
      deleteSelected();
    }
    window.addEventListener("keydown", onGlobalKeydown);

    function getData() {
      return clone({ components: state.components, wires: state.wires });
    }
    function setData(data) {
      state.components = Array.isArray(data?.components) ? clone(data.components) : [];
      state.wires = Array.isArray(data?.wires) ? clone(data.wires) : [];
      clearSelection();
      state.undoStack = [];
      state.redoStack = [];
      renderAll();
    }

    renderAll();

    return {
      getData,
      setData,
      refreshPalette: () => {
        renderAll();
        if (!radialEl.classList.contains("hidden")) {
          renderRadialMenuPage(radialPage, false);
        }
      },
      getSvgString: () => svg.outerHTML,
      destroy: () => {
        if (spiceFullscreen) toggleSpiceFullscreen(false);
        if (pendingLabelClick) {
          clearTimeout(pendingLabelClick.timer);
          pendingLabelClick = null;
        }
        closeInlineEditor(false);
        window.removeEventListener("keydown", onGlobalKeydown);
        if (root.RadialShortcutRunners?.spice === shortcuts) delete root.RadialShortcutRunners.spice;
        window.removeEventListener("pointerdown", onGlobalPointerDown, true);
        document.removeEventListener("pointerdown", onDocPointerDown, true);
        container.innerHTML = "";
      }
    };
  }

  root.SpiceSchematic = { mount };
})(window);
