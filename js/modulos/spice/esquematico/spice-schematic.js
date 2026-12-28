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
    // Pontas de prova (js/modulos/spice/esquematico/spice-probe.js): { active(), describe(alvo, "v"|"i"|"p", ponto), toggle(curva) }
    const probe = opts.probe || null;
    const probing = () => !!probe && state.tool === "select" && !state.spaceDown && !state.grabbed && !state.movingLabel && probe.active();
    const live = opts.live || (() => false); // a simulação em tempo real está rodando?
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
              <g data-layer="lamps" pointer-events="none"></g>
              <g data-layer="displays" pointer-events="none"></g>
              <g data-layer="live" pointer-events="none"></g>
              <g data-layer="preview"></g>
              <g data-layer="sim-selection"></g>
            </g>
          </svg>

          <!-- Janela flutuante de configurações do Esquemático SPICE -->
          <div data-role="settings-popover"
            style="bottom: 4.75rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="spice-settings-pop hidden absolute right-4 z-40 w-72 sm:w-80 overflow-hidden">
          </div>

          <!-- Botões flutuantes do Esquemático SPICE (Tela cheia + Configurações) -->
          <div data-role="settings-fab-wrap" class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5">
            ${opts.cornerHtml || ""}
            <div class="flex flex-col items-center gap-2">
              <button type="button" data-role="fullscreen-fab"
                title="Tela cheia do SPICE Studio"
                aria-label="Tela cheia do SPICE Studio"
                aria-pressed="false"
                class="board-fullscreen-btn spice-corner-btn">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
              </button>
              <button type="button" data-role="settings-fab"
                title="Configurações do esquemático"
                aria-label="Configurações do esquemático"
                aria-expanded="false"
                class="spice-corner-btn is-gear">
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
    const layerLamps = el('[data-layer="lamps"]');
    const layerDisplays = el('[data-layer="displays"]');
    const layerLive = el('[data-layer="live"]');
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
    // Em tela cheia o botão de sair ocupa o lugar do de configurações, como na Lousa
    function placeFullscreenFab() {
      if (!fullscreenFabEl || !settingsFabEl) return;
      const middle = (b) => [b.offsetLeft + b.offsetWidth / 2, b.offsetTop + b.offsetHeight / 2];
      const [x1, y1] = middle(fullscreenFabEl), [x2, y2] = middle(settingsFabEl);
      fullscreenFabEl.style.translate = spiceFullscreen ? `${x2 - x1}px ${y2 - y1}px` : "";
      fullscreenFabEl.style.scale = spiceFullscreen ? String(settingsFabEl.offsetWidth / (fullscreenFabEl.offsetWidth || 1)) : "";
    }
    function toggleSpiceFullscreen(forceState) {
      spiceFullscreen = typeof forceState === "boolean" ? forceState : !spiceFullscreen;
      const shell = document.getElementById("spice-studio-shell");
      if (shell) shell.classList.toggle("is-spice-fullscreen", spiceFullscreen);
      if (spiceFullscreen) closeSettingsPopover();
      placeFullscreenFab();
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
      grabbed: false,    // dois cliques no vazio: o próximo arrasto move a tela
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

    /* O controle de simulação é um só por esquemático e se chama sempre SIM */
    const simControl = () => state.components.find(c => c.kind === "sim_control");
    function nameSimControl() {
      const c = simControl();
      if (c && !state.components.some(x => x !== c && x.id === "SIM")) c.id = "SIM"; // os antigos eram SIM1
    }
    // Verdadeiro, com um aviso, quando já há um controle: ele fica selecionado, para se ver onde está
    const isBoard = (kind) => S().isBoard({ kind });
    const arduino = () => state.components.find(c => isBoard(c.kind));
    function secondSimControl(kind) {
      const c = kind === "sim_control" ? simControl() : isBoard(kind) ? arduino() : null;
      if (!c) return false;
      if (typeof root.showToast === "function") root.showToast(isBoard(kind) ? "Este esquemático já tem um Arduino. Só é permitido um." : "Este esquemático já tem um controle de simulação (SIM). Só é permitido um.", "error");
      clearSelection();
      state.selectedCompIds.add(c.id);
      syncPrimarySelection();
      renderAll();
      return true;
    }

    function nextRefDes(prefix) {
      if (!prefix) return `${Date.now().toString(36).slice(-3)}`;
      let i = 1;
      const used = new Set(state.components.map(c => c.id));
      if (prefix === "SIM" && !used.has(prefix)) return prefix;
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
      const own = S().getSymbol(c.kind)?.bounds; // corpo bem maior que os pinos
      if (own) for (const p of [{ x: own.minX, y: own.minY }, { x: own.maxX, y: own.maxY }]) {
        const w = S().pinToWorld(c, p);
        minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
        minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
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
      const count = new Map(), dotColors = new Map(); // a bolinha só tem cor quando todos os fios dela têm a mesma
      const bump = (x, y) => {
        const k = ptKey(x, y);
        count.set(k, (count.get(k) || 0) + 1);
      };

      for (const w of state.wires) {
        const pts = w.points || [];
        const isSel = state.selectedWireIds.has(w.id), color = itemColorHex(w.color);
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const line = svgEl("line", {
            x1: x0, y1: y0, x2: x1, y2: y1,
            stroke: color || (isSel ? "#4f46e5" : "currentColor"),
            "stroke-width": isSel ? 3 : 2,
            "stroke-linecap": "round",
            class: `spice-sch-wire${isSel ? " is-selected" : ""}`
          });
          const hit = svgEl("line", {
            x1: x0, y1: y0, x2: x1, y2: y1,
            stroke: "transparent",
            "stroke-width": 12,
            "stroke-linecap": "round",
            style: "cursor:pointer;",
            "data-wire": w.id
          });
          hit.addEventListener("pointerdown", (e) => {
            if (state.tool !== "select" || state.spaceDown || state.grabbed || e.button !== 0) return;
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
          // Fio colorido selecionado: a cor continua à vista, com um halo por trás
          if (isSel && color) layerWires.appendChild(svgEl("line", { x1: x0, y1: y0, x2: x1, y2: y1, stroke: "#6366f1", "stroke-opacity": 0.35, "stroke-width": 9, "stroke-linecap": "round" }));
          layerWires.appendChild(line);
          layerWires.appendChild(hit);
          bump(x0, y0);
          bump(x1, y1);
          for (const p of [[x0, y0], [x1, y1]]) {
            const k = ptKey(...p);
            dotColors.set(k, dotColors.has(k) && dotColors.get(k) !== color ? null : color);
          }
        }
      }
      for (const c of state.components) {
        for (const p of S().getPinsWorld(c)) bump(p.x, p.y);
      }
      for (const [k, n] of count.entries()) {
        if (n >= 3) {
          const [x, y] = k.split(",").map(Number);
          layerJunctions.appendChild(svgEl("circle", { cx: x, cy: y, r: 3.5, fill: dotColors.get(k) || "currentColor" }));
        }
      }
    }

    // Cor de quem não tem cor escolhida: os rótulos de nó são laranja, para se destacarem do circuito
    const defaultColor = (item) => (item?.kind === "net_label" ? "amber" : "ink");
    const colorOf = (item) => item.color || defaultColor(item);
    const itemColorHex = (c) => root.SpiceRadial.colorHex(c);
    // As cores com nome mudam junto com o tema
    const themeWatch = new MutationObserver(() => { if (svg.isConnected && [...state.components, ...state.wires].some(x => !colorOf(x).startsWith("#") && colorOf(x) !== "ink")) renderAll(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    nameSimControl();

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
      const lo = S().getLabelOffset(c, state.components);
      if (kind === "value") {
        const own = !((c.rot || 0) % 180) && S().getSymbol(c.kind)?.valueOffset; // peças em que o valor não cabe embaixo do nome
        return c.valueOffset
          ? { x: c.valueOffset.x, y: c.valueOffset.y, anchor: "middle" }
          : own ? own : { x: lo.x, y: lo.y + 13, anchor: lo.anchor };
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
      if (c.kind === "sim_control" && (kind === "name" || c.analysisType === "live")) return openSimControlModal(c); // o nome é sempre SIM
      closeInlineEditor(true);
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
        if (e.button !== 0 || state.tool !== "select" || state.spaceDown || state.grabbed || state.movingLabel || probing()) return;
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

    function onDocPointerDown(e) {
      if (!radialEl.classList.contains("hidden") && !radialEl.contains(e.target) && !e.target.closest?.(".kb-color-popover")) closeRadialMenu();
    }
    document.addEventListener("pointerdown", onDocPointerDown, true);

    /* Luzes do tempo real: { id, part, level } de cada LED (part -1) e segmento de display (0 a 7), desenhadas por cima
       dos símbolos. Os segmentos apagados ficam da cor do fundo, para os acesos se destacarem */
    const SEGMENTS = ["M-6 -40 H22", "M24 -38 V-2", "M24 2 V38", "M-6 40 H22", "M-8 2 V38", "M-8 -38 V-2", "M-6 0 H22", "M32 40 h0.01"];
    let lamps = [];
    function drawLamps() {
      if (layerLamps.childElementCount !== lamps.length) layerLamps.replaceChildren(...lamps.map(({ id, part }) => {
        const g = svgEl("g", { class: `spice-lamp ${part === -1 ? "is-led" : part === -2 ? "is-board" : "is-seg"}` }), d = part === -2 ? S().getSymbol(state.components.find(x => x.id === id)?.kind)?.lamp || "" : part < 0 ? "M-12 -10 H12 L0 10 Z" : SEGMENTS[part];
        g.append(svgEl("path", { d, class: "is-dark" }), svgEl("path", { d, class: "is-lit" }));
        return g;
      }));
      lamps.forEach(({ id, level }, i) => {
        const g = layerLamps.children[i], c = state.components.find(x => x.id === id);
        g.style.display = c ? "" : "none"; // apagado do esquemático agora mesmo
        if (!c) return;
        const at = `translate(${c.x},${c.y}) rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`, color = (c.color && c.color !== "ink" && itemColorHex(c.color)) || (isBoard(c.kind) ? "#ffb020" : "#ff2d2d");
        if (g.getAttribute("transform") !== at) g.setAttribute("transform", at);
        g.style.setProperty("--lamp", color);
        g.lastChild.style.opacity = level < 0.02 ? 0 : (0.25 + 0.75 * level).toFixed(2);
      });
    }

    // Telas e servos do tempo real: o que o Worker disse de cada um, desenhado por LcdView, OledView e ServoView
    let displays = [];
    function drawDisplays() {
      if (layerDisplays.childElementCount !== displays.length || displays.some((v, i) => layerDisplays.children[i].dataset.kind !== v.kind)) layerDisplays.replaceChildren(...displays.map((v) => svgEl("g", { class: { servo: "spice-servo", oled: "spice-oled" }[v.kind] || "spice-lcd", "data-kind": v.kind })));
      svg.classList.toggle("has-servo", displays.some(v => v.kind === "servo")); // o braço tracejado do símbolo sai
      displays.forEach((view, i) => {
        const g = layerDisplays.children[i], c = state.components.find(x => x.id === view.id && x.kind === view.kind);
        g.style.display = c ? "" : "none";
        if (!c) return;
        const at = `translate(${c.x},${c.y}) rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`;
        if (g.getAttribute("transform") !== at) g.setAttribute("transform", at);
        ({ servo: root.ServoView, oled: root.OledView }[view.kind] || root.LcdView).paint(g, view, c);
      });
    }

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
        const color = colorOf(c) === "ink" ? null : itemColorHex(colorOf(c));
        if (color) g.style.color = color;
        const hb = getComponentBounds(c);
        g.appendChild(svgEl("rect", {
          x: hb.minX - c.x - COMP_HIT_PAD,
          y: hb.minY - c.y - COMP_HIT_PAD,
          width: (hb.maxX - hb.minX) + COMP_HIT_PAD * 2,
          height: (hb.maxY - hb.minY) + COMP_HIT_PAD * 2,
          fill: "transparent",
          "pointer-events": "all",
          style: "cursor:pointer;",
          // Colorido e selecionado: a cor continua à vista, e um contorno mostra a seleção
          ...(selected && color ? { rx: 6, stroke: "#6366f1", "stroke-opacity": 0.6, "stroke-width": 1.5, "stroke-dasharray": "4 3" } : {})
        }));
        const animWrap = svgEl("g", {
          class: `spice-comp-anim${justAddedIds.has(c.id) ? " is-entering" : ""}`
        });
        const body = svgEl("g", {
          transform: `rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`
        });
        body.innerHTML = sym.draw ? sym.draw(c) : c.closed && sym.svgClosed ? sym.svgClosed : sym.svgBody;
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
          : (c.kind === "sim_control" ? getSimControlSummary(c) : hasKnobs(c) ? knobsText(c) : (c.value || c.model || c.subckt || ""));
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
          if (state.tool !== "select" || state.spaceDown || state.grabbed || e.button !== 0) return;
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
      if (lamps.length) drawLamps();
      if (displays.length) drawDisplays();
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
        if (sym.kind === "net_label") g.style.color = itemColorHex(defaultColor(sym));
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
        if (sym.kind === "net_label") g.style.color = itemColorHex(defaultColor(sym));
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
      if (type === "live") return root.SpiceLive?.speedLabel(Number(c.liveSpeed) || 1) || "Tempo real";
      if (type === "tran") return `.tran ${c.tstep || "10u"} ${c.tstop || "5m"}${c.uic ? " uic" : ""}`;
      if (type === "ac") return `.ac ${c.acSweep || "dec"} ${c.acPoints || "40"} ${c.fstart || "1"} ${c.fstop || "100k"}`;
      if (type === "dc") return `.dc ${c.dcSource || "V1"} ${c.dcStart ?? "0"} ${c.dcStop ?? "5"} ${c.dcStep || "0.1"}`;
      return ".op";
    }

    // As análises, como botões da barra de cima
    const ANALYSES = [
      ["live", "Tempo real", '<path d="M18 8a4 4 0 0 1 0 8c-4 0-8-8-12-8a4 4 0 0 0 0 8c4 0 8-8 12-8z"/>', "Roda até você pausar, e aceita mudanças no circuito enquanto roda. Usa o ngspice offline."],
      ["tran", "Transiente", '<path d="M3 19V5M3 19h18M6 15c2-9 4-9 6-3s4 3 7-6"/>', "As tensões e correntes ao longo do tempo (.tran)."],
      ["ac", "Frequência", '<path d="M3 19V5M3 19h18M5 8h7c3 0 4 3 7 9"/>', "Ganho e fase em cada frequência, o diagrama de Bode (.ac)."],
      ["dc", "Varredura DC", '<path d="M3 19V5M3 19h18M6 16L18 6M15 6h3v3"/>', "Varia uma fonte contínua e mostra o resultado de cada valor (.dc)."],
      ["op", "Ponto de operação", '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', "As tensões e correntes contínuas do circuito em repouso (.op)."]
    ];

    // Janela em vidro, com o design do editor do menu circular (.radial-ed-win) e os botões da barra de cima
    function openSimControlModal(c) {
      document.querySelector(".spice-sim-modal")?.remove();
      const esc = escapeAttr, svgIcon = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
      const button = "nav-icon-3d header-action-3d spice-top-btn is-wide";
      const field = (key, label, value, hint = "") => `<label><span>${label}</span><input data-sc="${key}" value="${esc(value)}" placeholder="${hint}" autocomplete="off" spellcheck="false"></label>`;
      const list = (key, label, options, current) => `<label><span>${label}</span><select data-sc="${key}" class="w-full">${options.map(([v, text]) => `<option value="${v}"${String(v) === String(current) ? " selected" : ""}>${text}</option>`).join("")}</select></label>`;
      const check = (key, label, on) => `<label class="is-check"><input type="checkbox" data-sc="${key}"${on ? " checked" : ""}><span>${label}</span></label>`;
      const convergence = c.convergence || "standard", advanced = convergence !== "standard" || !!c.extraDirectives;

      const overlay = document.createElement("div");
      overlay.className = "radial-ed-backdrop spice-sim-modal";
      overlay.innerHTML = `
        <form class="radial-ed-win spice-sim-win" role="dialog" aria-modal="true" aria-label="Controle de simulação ${esc(c.id)}">
          <header class="files-win-title">${svgIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}<span>Controle de simulação</span><span class="files-win-module">${esc(c.id)}</span></header>
          <button type="button" class="radial-ed-close-btn" data-sc="close" title="Fechar" aria-label="Fechar">${svgIcon('<path d="M6 18L18 6M6 6l12 12"/>')}</button>
          <div class="spice-sim-body">
            <div class="spice-sim-types" role="radiogroup" aria-label="Tipo de análise">
              ${ANALYSES.map(([type, name, icon]) => `<button type="button" role="radio" class="${button}" data-type="${type}">${svgIcon(icon)}${name}</button>`).join("")}
            </div>
            <p data-sc-about></p>
            <section data-sc-sec="live">
              ${list("liveSpeed", "Velocidade", (root.SpiceLive?.SPEEDS || [1]).map(v => [v, root.SpiceLive?.speedLabel(v) || v]), Number(c.liveSpeed) || 1)}
              ${field("liveStep", "Passo máximo", c.liveStep || "", "auto")}
              ${check("liveUic", "Começar com o circuito descarregado, como ao ligar", c.liveUic !== false)}
            </section>
            <section data-sc-sec="tran">
              ${field("tstep", "Passo", c.tstep || "10u")}${field("tstop", "Tempo final", c.tstop || "5m")}
              ${field("tstart", "Início", c.tstart || "", "0")}${field("tmax", "Passo máximo", c.tmax || "", "auto")}
              ${check("uic", "Usar condições iniciais (uic)", c.uic)}
            </section>
            <section data-sc-sec="ac">
              ${list("acSweep", "Varredura", [["dec", "Década"], ["oct", "Oitava"], ["lin", "Linear"]], c.acSweep || "dec")}${field("acPoints", "Pontos", c.acPoints || "40")}
              ${field("fstart", "Frequência inicial", c.fstart || "1")}${field("fstop", "Frequência final", c.fstop || "100k")}
            </section>
            <section data-sc-sec="dc">
              ${field("dcSource", "Fonte", c.dcSource || "V1")}${field("dcStep", "Passo", c.dcStep || "0.1")}
              ${field("dcStart", "Início", c.dcStart ?? "0")}${field("dcStop", "Fim", c.dcStop ?? "5")}
            </section>
            <details${advanced ? " open" : ""}>
              <summary>Avançado</summary>
              <section>
                <div class="is-full">${list("convergence", "Convergência", [["standard", "Padrão (analógico)"], ["power", "Chaveamento e potência"], ["precision", "Alta precisão"], ["custom", "Personalizada"], ["none", "Nenhuma"]], convergence)}</div>
                <div class="is-full" data-sc-custom>${field("customOptions", "Opções do .options", c.customOptions || "", "method=gear reltol=1e-3")}</div>
                <label class="is-full"><span>Diretivas extras</span><textarea data-sc="extraDirectives" rows="2" spellcheck="false" placeholder=".param Rload=100">${esc(c.extraDirectives || "")}</textarea></label>
              </section>
            </details>
          </div>
          <footer>
            <button type="button" class="${button}" data-sc="cancel">Cancelar</button>
            <button type="submit" class="${button}" data-active="true">Aplicar</button>
          </footer>
        </form>`;

      const win = overlay.querySelector("form"), get = (k) => overlay.querySelector(`[data-sc="${k}"]`);
      let type = ANALYSES.some(([t]) => t === c.analysisType) ? c.analysisType : "tran";
      const sync = () => {
        overlay.querySelectorAll("[data-type]").forEach((b) => {
          b.dataset.active = String(b.dataset.type === type);
          b.setAttribute("aria-checked", b.dataset.active);
        });
        overlay.querySelectorAll("[data-sc-sec]").forEach((s) => { s.hidden = s.dataset.scSec !== type; });
        overlay.querySelector("[data-sc-about]").textContent = ANALYSES.find(([t]) => t === type)[3];
        overlay.querySelector("[data-sc-custom]").hidden = get("convergence").value !== "custom";
      };
      overlay.querySelectorAll("[data-type]").forEach((b) => { b.onclick = () => { type = b.dataset.type; sync(); }; });
      get("convergence").addEventListener("change", sync);

      // Como o editor do menu circular: a janela sai do componente e volta para ele
      const from = layerComps.querySelector(`[data-id="${CSS.escape(c.id)}"]`)?.getBoundingClientRect();
      const fly = (closing) => {
        if (!from?.width || root.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
        const box = win.getBoundingClientRect();
        const small = { transform: `translate(${from.x + from.width / 2 - box.x - box.width / 2}px, ${from.y + from.height / 2 - box.y - box.height / 2}px) scale(${from.width / box.width}, ${from.height / box.height})`, opacity: 0 }, full = { transform: "none", opacity: 1 };
        const timing = { duration: closing ? 260 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: closing ? "forwards" : "none" };
        overlay.animate(closing ? [{}, { backgroundColor: "transparent" }] : [{ backgroundColor: "transparent" }, {}], timing);
        return win.animate(closing ? [full, small] : [small, full], timing);
      };
      const close = () => {
        if (overlay.style.pointerEvents) return; // já está fechando
        document.removeEventListener("keydown", onKey, true);
        if (typeof PDSelect !== "undefined") PDSelect.close();
        overlay.style.pointerEvents = "none";
        const motion = fly(true);
        if (motion) motion.onfinish = () => overlay.remove(); else overlay.remove();
      };
      const onKey = (e) => {
        if (!overlay.isConnected) return document.removeEventListener("keydown", onKey, true);
        if (e.key !== "Escape" || (typeof PDSelect !== "undefined" && PDSelect.activeSelect)) return; // a lista aberta fecha primeiro
        e.stopPropagation();
        close();
      };
      document.addEventListener("keydown", onKey, true);
      win.addEventListener("keydown", (e) => e.stopPropagation()); // as teclas não chegam ao esquemático
      get("close").onclick = close;
      get("cancel").onclick = close;
      overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) close(); });

      win.onsubmit = (e) => {
        e.preventDefault();
        if (overlay.style.pointerEvents) return;
        pushUndo();
        const text = (k) => get(k).value.trim();
        Object.assign(c, {
          analysisType: type,
          tstep: text("tstep") || "10u", tstop: text("tstop") || "5m", tstart: text("tstart"), tmax: text("tmax"), uic: get("uic").checked,
          liveSpeed: Number(text("liveSpeed")) || 1, liveStep: text("liveStep"), liveUic: get("liveUic").checked,
          acSweep: text("acSweep"), acPoints: text("acPoints") || "40", fstart: text("fstart") || "1", fstop: text("fstop") || "100k",
          dcSource: text("dcSource") || "V1", dcStart: text("dcStart"), dcStop: text("dcStop"), dcStep: text("dcStep") || "0.1",
          convergence: text("convergence"), customOptions: text("customOptions"), extraDirectives: text("extraDirectives")
        });
        close();
        renderAll();
        notify();
      };

      document.body.appendChild(overlay);
      if (typeof initCustomSelects === "function") initCustomSelects(win); // as listas do app
      sync();
      fly(false);
      win.tabIndex = -1;
      win.focus({ preventScroll: true });
    }

    function editComponent(c) {
      if (!c || c.kind === "ground") return;
      if (c.kind === "sim_control") { openSimControlModal(c); return; }
      if (c.kind === "sw_man") { if (!live()) toggleSwitch(c); return; } // rodando, um clique só já muda a chave
      if (isBoard(c.kind)) { opts.onArduino?.("code"); return; }
      if (hasKnobs(c)) { openKnobs(c); return; }
      if (S().getSymbol(c.kind)?.part) { openInlineLabelEditor(c, "name"); return; }
      openInlineLabelEditor(c, c.kind === "net_label" ? "name" : "value");
    }

    /* Ajustes de uma peça (a distância do ultrassônico, a temperatura do DHT11): uma caixinha perto dela, que fica aberta
       enquanto se arrasta, também com a simulação rodando. O que se ajusta está em knobs e check, no símbolo */
    const hasKnobs = (c) => !!S().getSymbol(c?.kind)?.knobs;
    const knobsText = (c) => S().getSymbol(c.kind).summary(S().knobsOf(c));
    let closeKnobs = null;
    function openKnobs(comp) {
      closeKnobs?.();
      closeRadialMenu();
      const { id, kind } = comp, { knobs, check } = S().getSymbol(kind), find = () => state.components.find(x => x.id === id && x.kind === kind);
      const box = document.createElement("div"), b = getComponentBounds(comp);
      box.className = "spice-knobs";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", `Ajustes do ${id}`);
      box.innerHTML = knobs.map(({ label, unit, min, max }) => `<label><span>${label}</span><input type="range" min="${min}" max="${max}" step="1"><input type="number" min="${min}" max="${max}" step="1" aria-label="${label}, em ${unit}"><i>${unit}</i></label>`).join("") + (check ? `<label class="is-check"><input type="checkbox"> ${check.label}</label>` : "");
      const rows = knobs.map((k, i) => { const [range, number] = box.children[i].querySelectorAll("input"); return { ...k, range, number }; }), tick = check && box.querySelector('[type="checkbox"]');
      const show = (c) => {
        const now = S().knobsOf(c), off = !!check && now[check.key];
        for (const { key, range, number } of rows) {
          if (document.activeElement !== range) range.value = now[key];
          if (document.activeElement !== number) number.value = now[key];
          range.disabled = number.disabled = off;
        }
        if (tick) tick.checked = off;
      };
      show(comp);
      stageEl.appendChild(box);
      const x = state.vp.x + ((b.minX + b.maxX) / 2) * state.vp.zoom, y = state.vp.y + b.maxY * state.vp.zoom + 16;
      box.style.left = `${Math.max(6, Math.min(stageEl.clientWidth - box.offsetWidth - 6, x - box.offsetWidth / 2))}px`;
      box.style.top = `${Math.max(6, Math.min(stageEl.clientHeight - box.offsetHeight - 6, y))}px`;
      let kept = false, waiting = 0;
      const change = (patch) => {
        const c = find();
        if (!c) return closeKnobs?.();
        if (!kept) { pushUndo(); kept = true; } // um desfazer só para a caixinha toda
        Object.assign(c, patch);
        show(c);
        waiting ||= requestAnimationFrame(() => { waiting = 0; opts.onPart?.(c); renderAll(); notify(); }); // onPart: a peça sente na hora, mesmo sem parar de arrastar
      };
      for (const { key, min, max, range, number } of rows) {
        range.oninput = () => change({ [key]: Number(range.value) });
        number.oninput = () => { const v = Math.round(Number(number.value)); if (number.value !== "" && v >= min && v <= max) change({ [key]: v }); };
        number.onblur = () => { const c = find(); if (c) number.value = S().knobsOf(c)[key]; };
      }
      if (tick) tick.onchange = () => change({ [check.key]: tick.checked });
      const outside = (e) => { if (!box.contains(e.target)) closeKnobs?.(); };
      for (const type of ["pointerdown", "wheel", "dblclick", "contextmenu"]) box.addEventListener(type, (e) => e.stopPropagation());
      box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape" || e.key === "Enter") { closeKnobs?.(); svg.focus({ preventScroll: true }); } });
      document.addEventListener("pointerdown", outside, true);
      closeKnobs = () => { closeKnobs = null; document.removeEventListener("pointerdown", outside, true); box.remove(); };
      box.querySelector("input").focus({ preventScroll: true });
    }

    function toggleSwitch(c) {
      pushUndo();
      c.closed = !c.closed;
      renderAll();
      notify();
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
      const { wires = [] } = state.clipboard;
      let { components = [] } = state.clipboard;
      for (const only of [c => c.kind === "sim_control", c => isBoard(c.kind)]) { const one = components.find(only); if (one && secondSimControl(one.kind)) components = components.filter(c => !only(c)); }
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

    // Desfazer um movimento não pode trazer de volta um código antigo: ele tem o próprio desfazer, no editor
    function keepProgram(components) {
      const now = arduino(), was = now && components.find(c => c.id === now.id && c.kind === now.kind);
      if (was) for (const k of ["code", "hex", "hexOf", "hexFile", "usage", "favorites", "fast", "symbols", "kinds", "eeprom", "breaks"]) if (now[k] === undefined) delete was[k]; else was[k] = clone(now[k]);
      return components;
    }

    function undo() {
      if (!state.undoStack.length) return;
      state.redoStack.push(clone({ components: state.components, wires: state.wires }));
      const prev = state.undoStack.pop();
      state.components = keepProgram(prev.components);
      state.wires = prev.wires;
      clearSelection();
      renderAll(); notify();
    }

    function redo() {
      if (!state.redoStack.length) return;
      state.undoStack.push(clone({ components: state.components, wires: state.wires }));
      const next = state.redoStack.pop();
      state.components = keepProgram(next.components);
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
      svg.style.cursor = grabbing ? "grabbing" : state.grabbed ? "grab" : "";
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
        pageId: "arduino",
        category: "Arduino",
        label: "Arduino e peças",
        shortLabel: "Arduino",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 12c-2-3-3.500-4-5-4a4 4 0 0 0 0 8c1.500 0 3-1 5-4s3.500-4 5-4a4 4 0 0 1 0 8c-1.500 0-3-1-5-4M5.500 12h3M15.500 12h3M17 10.500v3"/>`
      },
      {
        pageId: "analog",
        category: "Analógico",
        label: "Analógico",
        shortLabel: "Anal.",
        icon: `<polygon points="5,5 5,19 19,12" stroke-linejoin="round"/><path stroke-linecap="round" d="M8 9.5h2.5M9.25 8.25v2.5M8 14.5h2.5"/>`
      },
      {
        pageId: "digital",
        category: "Digital",
        label: "Digital",
        shortLabel: "Digital",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 8h4M3 16h4M7 5h5a7 7 0 0 1 0 14H7zM19 12h2"/>`
      },
      {
        pageId: "conn",
        category: "Conexões",
        label: "Conexões",
        shortLabel: "Conex.",
        icon: `<path stroke-linecap="round" d="M12 5v7M7 12h10M9 15.5h6M10.5 19h3"/>`
      }
    ];
    // Os grupos da pasta Digital (js/modulos/spice/modelos/spice-digital-models.js)
    const DIGITAL_GROUPS = {
      portas: ["Portas lógicas", "Portas", `<path stroke-linecap="round" stroke-linejoin="round" d="M3 8h4M3 16h4M7 5h5a7 7 0 0 1 0 14H7zM19 12h2"/>`],
      especiais: ["Schmitt e saídas especiais", "Schmitt", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 18h9V6h7M9 18V6h4"/>`],
      flipflops: ["Latches e flip-flops", "Flip-flop", `<rect x="6" y="4" width="12" height="16" rx="1.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.500 8H6M2.500 15H6M18 8h3.500M18 15h3.500M6 12.500l3 2.500-3 2.500"/>`],
      combinacionais: ["Combinacionais", "Comb.", `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3l10 5v8L7 21zM3 8h4M3 16h4M17 12h4"/>`],
      contadores: ["Contadores e registradores", "Contad.", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16"/>`],
      memorias: ["Memórias", "Memória", `<path stroke-linejoin="round" d="M4 5h16v14H4zM4 9.700h16M4 14.300h16M12 5v14"/>`],
      temporizacao: ["Clock e temporização", "Clock", `<path stroke-linecap="round" stroke-linejoin="round" d="M3 17h4V7h5v10h5V7h4"/>`],
      interface: ["Interface", "Interf.", `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>`],
      comerciais: ["CIs comerciais", "CIs", `<rect x="7" y="4" width="10" height="16" rx="1.5"/><path stroke-linecap="round" d="M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>`]
    };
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
      led: "LED",
      zener: "DZ",
      bjt_npn: "NPN",
      bjt_pnp: "PNP",
      mos_n: "MOS",
      mos_p: "PMOS",
      sw_v: "SW",
      sw_man: "Chave",
      arduino_uno: "Uno",
      arduino_nano: "Nano",
      arduino_mega: "Mega",
      lcd1602: "LCD",
      servo: "Servo",
      hcsr04: "Ultrassom",
      dht11: "DHT11",
      keypad4x4: "Teclado",
      lcd_i2c: "LCD I2C",
      oled: "OLED",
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
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(cat.shortLabel)}</span></span>`
        };
        topList.push(pageItem);
        map.set(pageItem.id, pageItem);
      }

      // Digital: um submenu por grupo. O círculo mostra até 12 ícones; o que passar disso vai para "Mais"
      const digital = new Map();
      const pageOf = (pageId, label, shortLabel, icon) => {
        const iconSvg = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${icon}</svg>`;
        const item = { id: `page:${pageId}`, kind: `page:${pageId}`, pageId, label, shortLabel, iconSvg, rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(shortLabel)}</span></span>` };
        map.set(item.id, item);
        byPage.set(pageId, []);
        return item;
      };

      const syms = Object.values(S().SYMBOLS || {});
      for (const sym of syms) {
        const shortLabel = RADIAL_SHORT_LABELS[sym.kind] || (sym.category === "Digital" ? sym.label.slice(0, 9) : sym.prefix) || sym.label.slice(0, 4);
        const iconSvg = `<svg width="20" height="20" viewBox="${S().fitViewBox(sym.pins)}" aria-hidden="true">${sym.svgBody}</svg>`;
        const item = {
          id: sym.kind,
          kind: sym.kind,
          label: sym.label,
          shortLabel,
          category: sym.category,
          iconSvg,
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${iconSvg}<span class="spice-radial-name">${escapeAttr(shortLabel)}</span></span>`
        };
        map.set(item.id, item);
        const catDef = SPICE_RADIAL_CATEGORIES.find(c => c.category === sym.category);
        if (sym.group && DIGITAL_GROUPS[sym.group] && catDef?.pageId === "digital") {
          if (!digital.has(sym.group)) digital.set(sym.group, []);
          digital.get(sym.group).push(item);
        } else if (catDef) {
          byPage.get(catDef.pageId).push(item);
        } else if (sym.isCustom || sym.category === "Subcircuitos") {
          byPage.get("subckts").push(item);
        }
      }

      const groupPages = [];
      for (const [group, [label, shortLabel, icon]] of Object.entries(DIGITAL_GROUPS)) {
        let rest = digital.get(group) || [], pageId = `digital_${group}`;
        if (!rest.length) continue;
        groupPages.push(pageOf(pageId, label, shortLabel, icon));
        for (let n = 2; rest.length > 12; n++) {
          const next = `digital_${group}_${n}`, more = pageOf(next, `${label}: mais`, "Mais", `<path stroke-linecap="round" d="M5 12h.01M12 12h.01M19 12h.01"/>`);
          byPage.get(pageId).push(...rest.slice(0, 11), more);
          rest = rest.slice(11);
          pageId = next;
        }
        byPage.get(pageId).push(...rest);
      }
      byPage.get("digital").unshift(...groupPages);

      if (byPage.get("subckts").length) {
        const subIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path stroke-linecap="round" d="M8 9h8M8 13h5"/></svg>`;
        const subPageItem = {
          id: "page:subckts",
          kind: "page:subckts",
          pageId: "subckts",
          label: "Subcircuitos",
          shortLabel: "Subckt",
          iconSvg: subIcon,
          rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${subIcon}<span class="spice-radial-name">Subckt</span></span>`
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
        rawInnerHtml: `<span class="flex flex-col items-center justify-center gap-[1px] leading-none pointer-events-none">${wireSvg}<span class="spice-radial-name">${escapeAttr(RADIAL_SHORT_LABELS.__wire__)}</span></span>`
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
      for (const page of ["digital", "arduino"]) if (pageId === "main" && cat.byPage.get(page)?.length && !ids.includes(`page:${page}`)) ids.push(`page:${page}`); // menus personalizados antes de elas existirem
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
    let radialComp = null; // { comp } ou { wire } do menu aberto; nulo no menu de inserir
    let radialOrigin = { clientX: 0, clientY: 0, sx: 0, sy: 0 };

    // Cresce a partir do botão e volta para ele, com a mesma animação da Lousa (quando ela está carregada)
    const settingsAnim = {};
    function animateSettings(closing) {
      const animate = root.BoardEditor?.animateSettingsPopover;
      if (animate) animate.call(settingsAnim, settingsPopEl, closing);
      else if (closing) settingsPopEl.classList.add("hidden");
    }

    function closeSettingsPopover() {
      if (settingsPopEl && settingsOpen) animateSettings(true);
      settingsOpen = false;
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
          <button type="button" data-role="settings-close" class="files-win-close" title="Fechar" aria-label="Fechar"></button>
        </div>

        <div class="board-settings-list p-3.5 space-y-3">
          <button type="button" data-role="settings-edit-radial" class="opt-action">
            <b>Editar o menu circular</b>
            <span>Escolher e ordenar os ícones</span>
          </button>

          <div class="spice-set-card">
            <label>
              <b>Tempo máximo de simulação</b>
              <input type="number" min="0" max="600" step="5" data-role="settings-timeout" value="${curTimeout}" aria-label="Tempo máximo de simulação, em segundos">
            </label>
            <span>Em segundos. Depois disso a simulação é interrompida; 0 deixa sem limite.</span>
            <div>
              ${presets.map(p => `<button type="button" data-timeout-preset="${p.val}" aria-pressed="${curTimeout === p.val}">${p.label}</button>`).join("")}
            </div>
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
      animateSettings(false);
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
      radialComp = null;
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
            ? `<svg width="24" height="24" viewBox="${S().fitViewBox(sym.pins)}" aria-hidden="true">${sym.svgBody}</svg>`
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
      if (animateOpen) revealRadial();
    }

    // Coloca um componente do menu circular no esquemático
    function placeSymbol(sym, x, y, rot) {
      if (secondSimControl(sym.kind)) return;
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

    function placeRadial(clientX, clientY, worldX, worldY) {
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
    }

    function revealRadial() {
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

    function openRadialMenu(clientX, clientY, worldX, worldY) {
      placeRadial(clientX, clientY, worldX, worldY);
      radialComp = null;
      renderRadialMenuPage("main", true);
    }

    /* Menu do componente (botão direito nele): o mesmo círculo da Lousa, só com ícones e o nome no meio do caminho */
    const COMP_ICONS = {
      edit: '<path d="M4 20h4L19 9a2.100 2.100 0 0 0-3-3L5 17zM14.500 7.500l3 3"/>',
      rename: '<path d="M4 7V5h11v2M9.500 5v11M7.500 16h4M15 19l5-5M20 14l1.500 1.500-5 5H15z"/>',
      rotate: '<path d="M20 12a8 8 0 1 1-2.340-5.660L20 8.500M20 3.500v5h-5"/>',
      flip: '<path d="M12 3v18" stroke-dasharray="2.500 2.500"/><path d="M9 7v10H3zM15 7v10h6z"/>',
      copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
      delete: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
      sim: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>'
    };
    // "R1" ou "1k" com um olho embaixo: riscado quando a opção esconde, aberto quando mostra
    const textIcon = (text, hides) => `<text x="12" y="11" text-anchor="middle" font-size="12.500" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui, sans-serif">${text}</text><path d="M5 18c2.300-3.200 4.600-4.600 7-4.600s4.700 1.400 7 4.600c-2.300 3.200-4.600 4.600-7 4.600S7.300 21.200 5 18z" stroke-width="1.500"/>${hides ? '<path d="M6.500 23L17.500 13" stroke-width="1.700"/>' : '<circle cx="12" cy="18" r="1.700" fill="currentColor" stroke="none"/>'}`;

    function componentActions(c) {
      const change = (fn) => () => { pushUndo(); fn(); renderAll(); notify(); };
      if (isBoard(c.kind)) return [
        ["code", "Código", '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>', () => opts.onArduino?.("code")],
        ["serial", "Monitor Serial", '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>', () => opts.onArduino?.("serial")],
        ["registers", "Registradores", '<path d="M4 6h16M4 12h16M4 18h16M9 6v12M15 6v12"/>', () => opts.onArduino?.("registers")],
        ["memory", "Memória", '<rect x="5" y="5" width="14" height="14" rx="1.500"/><path d="M9 9h6v6H9zM9 5V2.500M15 5V2.500M9 21.500V19M15 21.500V19M5 9H2.500M5 15H2.500M21.500 9H19M21.500 15H19"/>', () => opts.onArduino?.("memory")],
        ["reset", "Reiniciar o programa", '<path d="M4 12a8 8 0 1 0 2.340-5.660L4 8.500M4 3.500v5h5"/>', () => opts.onArduino?.("reset")],
        ["toggle-name", c.hideName ? "Mostrar nome" : "Ocultar nome", textIcon(S().getSymbol(c.kind).prefix, !c.hideName), change(() => { c.hideName = !c.hideName; })],
        colorAction(c),
        ["rotate", "Girar (R)", COMP_ICONS.rotate, rotateSelected, true],
        ["flip", "Espelhar (H)", COMP_ICONS.flip, flipSelectedX, true],
        ["copy", "Copiar (Ctrl+C)", COMP_ICONS.copy, copySelected],
        ["delete", "Excluir (Delete)", COMP_ICONS.delete, deleteSelected]
      ];
      const label = c.kind === "net_label", sim = c.kind === "sim_control", ground = c.kind === "ground";
      const value = String(c.value || c.model || c.subckt || "");
      const short = value.length > 28 ? `${value.slice(0, 27)}…` : value;
      return [
        c.kind === "sw_man" && ["switch", c.closed ? "Abrir a chave" : "Fechar a chave", c.closed ? '<path d="M12 3v5M12 16v5M11 15L5 8"/>' : '<path d="M12 3v18"/><circle cx="12" cy="8" r="1.500"/><circle cx="12" cy="16" r="1.500"/>', () => toggleSwitch(c)],
        hasKnobs(c) && ["knobs", `Ajustar: ${knobsText(c)}`, '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', () => openKnobs(c)],
        !ground && c.kind !== "sw_man" && !S().getSymbol(c.kind)?.part && ["edit", sim ? "Configurar a simulação" : label ? `Editar o nome: ${c.name || ""}` : `Editar valor: ${short}`, sim ? COMP_ICONS.sim : COMP_ICONS.edit, () => editComponent(c)],
        !ground && !label && !sim && ["rename", `Mudar o nome: ${c.id}`, COMP_ICONS.rename, () => openInlineLabelEditor(c, "name")],
        !ground && ["toggle-name", c.hideName ? "Mostrar nome" : "Ocultar nome", textIcon(label ? "Nó" : "R1", !c.hideName), change(() => { c.hideName = !c.hideName; })],
        !ground && !label && c.kind !== "sw_man" && !S().getSymbol(c.kind)?.part && ["toggle-value", c.hideValue ? "Mostrar valor" : "Ocultar valor", textIcon("1k", !c.hideValue), change(() => { c.hideValue = !c.hideValue; })],
        colorAction(c),
        ["rotate", "Girar (R)", COMP_ICONS.rotate, rotateSelected, true],
        ["flip", "Espelhar (H)", COMP_ICONS.flip, flipSelectedX, true],
        ["copy", "Copiar (Ctrl+C)", COMP_ICONS.copy, copySelected],
        ["delete", "Excluir (Delete)", COMP_ICONS.delete, deleteSelected]
      ].filter(Boolean);
    }

    // target: { comp } ou { wire }
    function openItemMenu(target, clientX, clientY) {
      const w = clientToWorld(clientX, clientY);
      placeRadial(clientX, clientY, w.x, w.y);
      radialComp = target;
      renderItemMenu(itemActions());
      revealRadial();
    }

    const renderItemMenu = (actions) => root.SpiceRadial.render(radialEl, actions, { close: closeRadialMenu });
    const itemActions = () => (radialComp.comp ? componentActions(radialComp.comp) : wireActions());

    // O item guarda a cor escolhida; sem cor, fica na padrão dele
    function applyItemColor(item, color) {
      if (!item) return;
      pushUndo();
      if (color === defaultColor(item)) delete item.color;
      else item.color = color;
      renderAll();
      notify();
    }

    const colorAction = (item) => root.SpiceRadial.colorAction(colorOf(item), () => root.SpiceRadial.colorPage(radialEl, {
      current: colorOf(item), close: closeRadialMenu,
      pick: (color) => applyItemColor(item, color),
      back: () => renderItemMenu(itemActions())
    }));

    function wireActions() {
      return [
        colorAction(radialComp.wire),
        ["copy", "Copiar (Ctrl+C)", COMP_ICONS.copy, copySelected],
        ["delete", "Excluir (Delete)", COMP_ICONS.delete, deleteSelected]
      ];
    }

    svg.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (rightPanMoved) {
        rightPanMoved = false;
        return;
      }
      const wire = state.wires.find(x => x.id === e.target?.dataset?.wire);
      const elComp = e.target?.closest?.(".spice-sch-comp");
      let comp = elComp ? state.components.find(x => x.id === elComp.dataset.id) : null;
      const w = clientToWorld(e.clientX, e.clientY);
      if (!comp && !wire) {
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
        openItemMenu({ comp }, e.clientX, e.clientY);
        return;
      }
      if (wire) {
        closeRadialMenu();
        state.selectedCompIds.clear();
        state.selectedWireIds.clear();
        state.selectedWireIds.add(wire.id);
        syncPrimarySelection();
        renderAll();
        openItemMenu({ wire }, e.clientX, e.clientY);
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

    /* ---------- pontas de prova: com Formas de onda aberta e a simulação em dia ----------
       O mouse num rótulo, fio ou componente mostra o símbolo da tensão; com Shift, o da corrente; com Ctrl, o da potência. O clique põe ou tira a curva */
    const probeTip = document.createElement("div");
    probeTip.className = "spice-probe-tip hidden";
    stageEl.appendChild(probeTip);
    let probeAt = null, probeDown = null; // { target, clientX, clientY }

    function probeTargetAt(e) {
      const wire = state.wires.find(x => x.id === e.target?.dataset?.wire);
      if (wire) return { wire };
      const id = e.target?.closest?.(".spice-sch-comp")?.dataset.id, comp = id && state.components.find(x => x.id === id);
      return comp && comp.kind !== "sim_control" ? { comp } : null;
    }

    const PROBE_SIGN = { v: "V", i: "A", p: "W" };
    const probeMode = (e) => (e.ctrlKey || e.metaKey ? "p" : e.shiftKey ? "i" : "v");

    function showProbe(mode) {
      const found = probeAt && probing() && !state.drag?.moved ? probe.describe(probeAt.target, mode, clientToWorld(probeAt.clientX, probeAt.clientY)) : null;
      probeTip.classList.toggle("hidden", !found);
      svg.classList.toggle("is-probing", !!found && !found.reason);
      if (!found) return null;
      probeTip.dataset.mode = mode;
      probeTip.dataset.state = found.reason ? "none" : found.on ? "on" : "off";
      probeTip.innerHTML = `<i>${PROBE_SIGN[mode]}</i><span>${escapeAttr(found.reason || (found.on ? `${found.label} · clique para tirar` : found.label))}</span>`;
      const r = stageEl.getBoundingClientRect(), x = probeAt.clientX - r.left, y = probeAt.clientY - r.top;
      // Do lado do mouse, sem sair do esquemático
      probeTip.style.left = `${Math.min(x + 14, Math.max(0, r.width - probeTip.offsetWidth - 6))}px`;
      probeTip.style.top = `${y - 40 > 4 ? y - 40 : y + 20}px`;
      return found;
    }

    svg.addEventListener("pointermove", (e) => {
      const target = e.pointerType !== "touch" && probing() ? probeTargetAt(e) : null;
      if (!target && !probeAt) return;
      probeAt = target && { target, clientX: e.clientX, clientY: e.clientY };
      showProbe(probeMode(e));
    });
    svg.addEventListener("pointerleave", () => { probeAt = null; showProbe("v"); });
    const onProbeKey = (e) => { if (["Shift", "Control", "Meta"].includes(e.key) && probeAt) showProbe(probeMode(e)); };
    window.addEventListener("keydown", onProbeKey);
    window.addEventListener("keyup", onProbeKey);

    /* Teclas do teclado 4×4, com a simulação rodando: apertadas enquanto o botão do mouse está embaixo. Com Shift ou Ctrl, o
       clique segue para as pontas de prova */
    const PRESS_MS = 150; // quando o teclado passa pelo circuito, um clique rápido dura pelo menos isto
    let pressed = null;   // { id, key, at }
    let lifting = null;   // a que ainda vai ser solta: { timer, done }
    function holdKey(id, key, on) {
      const c = state.components.find(x => x.id === id);
      if (!c) return;
      const down = (c.down || []).filter(k => k !== key);
      if (on) down.push(key);
      if (down.length) c.down = down; else delete c.down;
      const direct = !!opts.onPart?.(c); // o emulador recebeu; teclas não mudam o circuito nem se guardam
      renderAll();
      if (!direct) notify();
      return direct;
    }
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !live() || state.tool !== "select" || state.spaceDown || state.grabbed || probeMode(e) !== "v") return;
      const c = probeTargetAt(e)?.comp, keys = S().getSymbol(c?.kind)?.keys;
      if (!keys) return;
      const w = clientToWorld(e.clientX, e.clientY), p = S().worldToPin(c, w), key = keys.findIndex(k => p.x >= k.x && p.x <= k.x + k.size && p.y >= k.y && p.y <= k.y + k.size);
      if (key < 0) return; // fora das teclas, o teclado se arrasta como as outras peças
      e.stopImmediatePropagation();
      e.preventDefault();
      closeRadialMenu();
      liftKey();
      lifting?.done(); // com o mouse, uma tecla de cada vez
      pressed = { id: c.id, key, at: performance.now() };
      pressed.direct = holdKey(c.id, key, true);
    }, true);
    function liftKey() {
      if (!pressed) return;
      const { id, key, at, direct } = pressed, left = direct ? 0 : PRESS_MS - (performance.now() - at);
      pressed = null;
      const done = () => { clearTimeout(lifting?.timer); lifting = null; holdKey(id, key, false); };
      if (left > 0) lifting = { done, timer: setTimeout(done, left) }; else done();
    }
    for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, liftKey);

    svg.addEventListener("pointerdown", (e) => {
      const over = e.button === 0 && state.tool === "select" && !state.spaceDown ? probeTargetAt(e) : null;
      const target = over && (probing() || (live() && (over.comp?.kind === "sw_man" || hasKnobs(over.comp)))) ? over : null;
      probeDown = target && { target, x: e.clientX, y: e.clientY };
    }, true);
    svg.addEventListener("pointerup", (e) => {
      const down = probeDown;
      probeDown = null;
      // Arrastar continua movendo o componente
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const sw = live() && probeMode(e) === "v" && down.target.comp?.kind === "sw_man" && state.components.find(x => x.id === down.target.comp.id);
      if (sw) { clearSelection(); return toggleSwitch(sw); }
      const tuned = live() && probeMode(e) === "v" && hasKnobs(down.target.comp) && state.components.find(x => x.id === down.target.comp.id);
      if (tuned) { clearSelection(); renderAll(); return openKnobs(tuned); }
      const found = probe.describe(down.target, probeMode(e), clientToWorld(e.clientX, e.clientY));
      if (found && !found.reason) probe.toggle(found);
      clearSelection();
      renderAll();
      probeAt = { target: down.target, clientX: e.clientX, clientY: e.clientY };
      showProbe(probeMode(e));
    });

    let emptyClick = null; // último clique no vazio: { time, x, y }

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
      // Como na Lousa: o segundo clique no vazio pega a tela; dá para arrastar já nele ou num terceiro
      const mouseClick = e.button === 0 && e.pointerType === "mouse" && state.tool === "select" && !state.spaceDown;
      const justGrabbed = mouseClick && !state.grabbed && !!emptyClick && Date.now() - emptyClick.time <= 380 && Math.hypot(e.clientX - emptyClick.x, e.clientY - emptyClick.y) <= 10;
      emptyClick = mouseClick && !state.grabbed && !justGrabbed ? { time: Date.now(), x: e.clientX, y: e.clientY } : null;
      if (justGrabbed) state.grabbed = true;
      if (e.button === 1 || e.button === 2 || state.spaceDown || state.grabbed) {
        if (e.button === 2) rightPanMoved = false;
        state.drag = { type: "pan", justGrabbed, btn: e.button, startX: e.clientX, startY: e.clientY, origX: state.vp.x, origY: state.vp.y };
        setPanCursor(true);
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (state.tool === "place" && state.placingKind) {
        const sym = S().getSymbol(state.placingKind);
        if (secondSimControl(sym.kind)) return setTool("select");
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
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) state.drag.moved = true;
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
      if (state.drag?.type === "pan") {
        // Vale para um arrasto; um clique parado também solta a tela
        if (state.drag.moved || !state.drag.justGrabbed) state.grabbed = false;
        setPanCursor(false);
      }
      if (emptyClick && Math.hypot(e.clientX - emptyClick.x, e.clientY - emptyClick.y) > 6) emptyClick = null;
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
      // Proporcional ao gesto, como na Lousa: o touchpad manda dezenas de passos pequenos por segundo, e a roda do
      // mouse, um grande por clique. Cada passo muda no máximo 10%
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
      const factor = Math.exp(Math.max(-0.095, Math.min(0.095, -delta * (e.ctrlKey ? 0.006 : 0.001))));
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
      else if (k === "escape") { state.grabbed = false; cancelMoveLabel(); clearSimSelection(); closeRadialMenu(); closeSettingsPopover(); setTool("select"); }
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
    // Circuito aberto: centraliza e aproxima até caber inteiro, com os nomes e valores. A folga de baixo é a dos botões do canto
    let fitObserver = null;
    function fitCircuit() {
      fitObserver?.disconnect();
      fitObserver = null;
      const w = svg.clientWidth, h = svg.clientHeight;
      if (!w || !h) {
        // Painel ainda sem tamanho (outra aba no celular, ou acabou de ser montado): enquadra quando ele aparecer
        fitObserver = new ResizeObserver(() => { if (svg.clientWidth && svg.clientHeight) fitCircuit(); });
        fitObserver.observe(svg);
        return;
      }
      const box = world.getBBox();
      if (!state.components.length && !state.wires.length || !box.width && !box.height) {
        state.vp = { x: 80, y: 60, zoom: 1 };
      } else {
        const side = Math.min(56, w * 0.08), top = Math.min(40, h * 0.08), bottom = Math.min(84, h * 0.18);
        // Circuito pequeno não vira gigante
        const zoom = Math.min(1.8, Math.max(0.2, Math.min((w - 2 * side) / Math.max(1, box.width), (h - top - bottom) / Math.max(1, box.height))));
        state.vp = {
          zoom,
          x: w / 2 - (box.x + box.width / 2) * zoom,
          y: top + (h - top - bottom) / 2 - (box.y + box.height / 2) * zoom
        };
      }
      applyViewport();
    }

    function setData(data) {
      state.components = Array.isArray(data?.components) ? clone(data.components) : [];
      for (const c of state.components) if (c.down) delete c.down; // ninguém está segurando as teclas
      state.wires = Array.isArray(data?.wires) ? clone(data.wires) : [];
      nameSimControl();
      clearSelection();
      state.undoStack = [];
      state.redoStack = [];
      renderAll();
      fitCircuit();
    }

    renderAll();
    fitCircuit();

    // Valores ao vivo: { x, y, anchor, unit, text } de cada nó e componente; lista vazia tira todos
    function setLiveValues(list) {
      if (layerLive.childElementCount !== list.length) layerLive.replaceChildren(...list.map(() => svgEl("text", {})));
      list.forEach((v, i) => {
        const t = layerLive.children[i];
        if (t.textContent !== v.text) t.textContent = v.text;
        for (const [k, x] of [["x", v.x], ["y", v.y], ["text-anchor", v.anchor], ["class", `spice-live-val ${v.unit === "V" ? "is-v" : "is-a"}`]]) if (t.getAttribute(k) !== String(x)) t.setAttribute(k, x);
      });
    }

    return {
      getData,
      setData,
      setLiveValues,
      setLamps: (list) => {
        // Outros LEDs ou displays: refaz os desenhos
        if (list.length !== lamps.length || list.some((l, i) => l.id !== lamps[i].id || l.part !== lamps[i].part)) layerLamps.replaceChildren();
        lamps = list;
        drawLamps();
      },
      setDisplays: (list) => { displays = list; drawDisplays(); },
      // Muda o controle de simulação sem abrir a janela dele
      setSimControl: (id, patch) => {
        const c = state.components.find(x => x.id === id && x.kind === "sim_control");
        if (!c) return;
        pushUndo();
        Object.assign(c, patch);
        renderAll();
        notify();
      },
      // O programa e as escolhas do Arduino: não mudam o desenho nem entram no desfazer
      setArduino: (patch) => {
        const c = arduino();
        if (!c) return false;
        for (const [k, v] of Object.entries(patch)) if (v === undefined) delete c[k]; else c[k] = v;
        return true;
      },
      // Deixa a análise em tempo real, criando o controle de simulação se não houver
      useLive: () => {
        pushUndo();
        const c = simControl();
        if (c) c.analysisType = "live";
        else {
          const bounds = state.components.map(getComponentBounds), x = Math.min(0, ...bounds.map(b => b.minX)), y = Math.min(0, ...bounds.map(b => b.minY));
          state.components.push({ id: "SIM", kind: "sim_control", x: S().snapToGrid(x), y: S().snapToGrid(y - 60), rot: 0, ...clone(S().SYMBOLS.sim_control.defaults), analysisType: "live" });
          markAdded("SIM");
        }
        renderAll();
        notify();
      },
      refreshPalette: () => {
        renderAll();
        if (!radialEl.classList.contains("hidden") && !radialComp) {
          renderRadialMenuPage(radialPage, false);
        }
      },
      getSvgString: () => svg.outerHTML,
      destroy: () => {
        closeKnobs?.();
        for (const type of ["pointerup", "pointercancel", "blur"]) window.removeEventListener(type, liftKey);
        if (spiceFullscreen) toggleSpiceFullscreen(false);
        if (pendingLabelClick) {
          clearTimeout(pendingLabelClick.timer);
          pendingLabelClick = null;
        }
        closeInlineEditor(false);
        fitObserver?.disconnect();
        themeWatch.disconnect();
        window.removeEventListener("keydown", onProbeKey);
        window.removeEventListener("keyup", onProbeKey);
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
