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
    const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};
    const onProbe = typeof opts.onProbe === "function" ? opts.onProbe : null;

    const palette = S().listPalette();
    container.innerHTML = `
      <div class="spice-sch-wrap">
        <div class="spice-sch-toolbar">
          <div class="spice-editor-toolbar-group">
            <button type="button" class="spice-btn is-active" data-tool="select" title="Selecionar / mover (Esc)">Selecionar</button>
            <button type="button" class="spice-btn" data-tool="wire" title="Desenhar fio ortogonal (W)">Fio</button>
            <select class="pd-select spice-preset-select" data-role="add-sel" title="Adicionar componente">
              <option value="">+ Componente...</option>
              ${palette.map(p => `<option value="${p.kind}">${p.label}</option>`).join("")}
            </select>
          </div>
          <div class="spice-editor-toolbar-group">
            <button type="button" class="spice-btn" data-act="rot" title="Rotacionar +90° (R)">↻ 90°</button>
            <button type="button" class="spice-btn" data-act="flipx" title="Espelhar horizontal (H)">⇄</button>
            <button type="button" class="spice-btn" data-act="del" title="Excluir selecionado (Del)">Excluir</button>
            <button type="button" class="spice-btn" data-act="undo" title="Desfazer (Ctrl+Z)">↶</button>
            <button type="button" class="spice-btn" data-act="redo" title="Refazer (Ctrl+Y)">↷</button>
          </div>
        </div>
        <div class="spice-sch-stage" data-role="stage">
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
            </g>
          </svg>
        </div>
        <div class="spice-sch-status" data-role="status">Grade: 20 px · R rotaciona · W fio · Duplo clique edita</div>
      </div>
    `;

    const el = (q) => container.querySelector(q);
    const svg = el('[data-role="svg"]');
    const bgGrid = el('[data-role="bg-grid"]');
    const world = el('[data-role="world"]');
    const layerWires = el('[data-layer="wires"]');
    const layerJunctions = el('[data-layer="junctions"]');
    const layerComps = el('[data-layer="comps"]');
    const layerPreview = el('[data-layer="preview"]');
    const addSel = el('[data-role="add-sel"]');
    const statusEl = el('[data-role="status"]');

    const state = {
      components: Array.isArray(opts.data?.components) ? clone(opts.data.components) : [],
      wires: Array.isArray(opts.data?.wires) ? clone(opts.data.wires) : [],
      vp: { x: 80, y: 60, zoom: 1 },
      tool: "select",    // select | wire | place
      placingKind: null,
      placingRot: 0,
      selectedId: null,
      wireStart: null,
      cursorWorld: { x: 0, y: 0 },
      drag: null,        // { type: "pan"|"comp", ... }
      spaceDown: false,
      undoStack: [],
      redoStack: []
    };

    const pushUndo = () => {
      state.undoStack.push(clone({ components: state.components, wires: state.wires }));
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
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const line = svgEl("line", {
            x1: x0, y1: y0, x2: x1, y2: y1,
            stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round",
            class: "spice-sch-wire"
          });
          if (onProbe) {
            line.addEventListener("click", (e) => {
              if (state.tool === "select") { e.stopPropagation(); onProbe({ type: "wire", wire: w, x: x0, y: y0 }); }
            });
          }
          layerWires.appendChild(line);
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

    function renderComponents() {
      layerComps.innerHTML = "";
      for (const c of state.components) {
        const sym = S().getSymbol(c.kind);
        if (!sym) continue;
        const selected = c.id === state.selectedId;
        const g = svgEl("g", {
          transform: `translate(${c.x},${c.y})`,
          class: `spice-sch-comp ${selected ? "is-selected" : ""}`,
          "data-id": c.id
        });
        const body = svgEl("g", {
          transform: `rotate(${c.rot || 0}) scale(${c.flipX ? -1 : 1},${c.flipY ? -1 : 1})`
        });
        body.innerHTML = sym.svgBody;
        g.appendChild(body);

        // Pinos clicáveis
        for (const p of sym.pins) {
          const w = S().pinToWorld(c, p);
          g.appendChild(svgEl("circle", {
            cx: w.x - c.x, cy: w.y - c.y, r: 3,
            fill: selected ? "#2563eb" : "currentColor", opacity: 0.55
          }));
        }

        // Labels (não ficam de cabeça para baixo)
        const lo = S().getLabelOffset(c);
        const topLabel = c.kind === "ground" ? "" : (c.kind === "net_label" ? (c.name || "NET") : c.id);
        const valLabel = c.kind === "net_label" || c.kind === "ground" ? "" : (c.value || c.model || c.subckt || "");
        if (topLabel) {
          const t1 = svgEl("text", { x: lo.x, y: lo.y, "text-anchor": lo.anchor, class: "spice-sch-lbl" });
          t1.textContent = topLabel;
          g.appendChild(t1);
        }
        if (valLabel) {
          const t2 = svgEl("text", { x: lo.x, y: lo.y + 13, "text-anchor": lo.anchor, class: "spice-sch-val" });
          t2.textContent = valLabel;
          g.appendChild(t2);
        }

        g.addEventListener("pointerdown", (e) => {
          if (state.tool !== "select" || state.spaceDown || e.button !== 0) return;
          e.stopPropagation();
          state.selectedId = c.id;
          state.drag = { type: "comp", id: c.id, startWorld: clientToWorld(e.clientX, e.clientY), origX: c.x, origY: c.y, moved: false };
          svg.setPointerCapture(e.pointerId);
          renderAll();
        });
        g.addEventListener("dblclick", (e) => {
          e.stopPropagation();
          editComponent(c);
        });
        layerComps.appendChild(g);
      }
    }

    function renderPreview() {
      layerPreview.innerHTML = "";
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
          points: pts, fill: "none", stroke: "#2563eb", "stroke-width": 2, "stroke-dasharray": "5 3"
        }));
      }
    }

    function renderAll() {
      applyViewport();
      renderWiresAndJunctions();
      renderComponents();
      renderPreview();
    }

    function setTool(tool) {
      state.tool = tool;
      if (tool !== "wire") state.wireStart = null;
      if (tool !== "place") state.placingKind = null;
      container.querySelectorAll("[data-tool]").forEach(b => b.classList.toggle("is-active", b.dataset.tool === tool));
      statusEl.textContent = tool === "wire"
        ? "Modo Fio: clique início e fim (Esc cancela)"
        : tool === "place"
          ? `Posicionando ${state.placingKind} (R rotaciona, clique posiciona, Esc cancela)`
          : "Grade: 20 px · R rotaciona · W fio · Duplo clique edita";
      renderPreview();
    }

    function editComponent(c) {
      if (c.kind === "ground") return;
      if (c.kind === "net_label") {
        const name = prompt("Nome do rótulo de nó:", c.name || "VOUT");
        if (name != null && name.trim()) { pushUndo(); c.name = name.trim(); renderAll(); notify(); }
        return;
      }
      const field = "value" in c ? "value" : ("model" in c ? "model" : "subckt");
      const val = prompt(`${c.id} (${field}):`, c[field] || "");
      if (val != null) { pushUndo(); c[field] = val.trim(); renderAll(); notify(); }
    }

    function rotateSelected() {
      if (state.tool === "place") { state.placingRot = (state.placingRot + 90) % 360; renderPreview(); return; }
      const c = state.components.find(x => x.id === state.selectedId);
      if (!c) return;
      pushUndo();
      c.rot = ((c.rot || 0) + 90) % 360;
      renderAll(); notify();
    }

    function flipSelectedX() {
      const c = state.components.find(x => x.id === state.selectedId);
      if (!c) return;
      pushUndo();
      c.flipX = !c.flipX;
      renderAll(); notify();
    }

    function deleteSelected() {
      if (!state.selectedId) return;
      pushUndo();
      state.components = state.components.filter(c => c.id !== state.selectedId);
      state.selectedId = null;
      renderAll(); notify();
    }

    function undo() {
      if (!state.undoStack.length) return;
      state.redoStack.push(clone({ components: state.components, wires: state.wires }));
      const prev = state.undoStack.pop();
      state.components = prev.components;
      state.wires = prev.wires;
      state.selectedId = null;
      renderAll(); notify();
    }

    function redo() {
      if (!state.redoStack.length) return;
      state.undoStack.push(clone({ components: state.components, wires: state.wires }));
      const next = state.redoStack.pop();
      state.components = next.components;
      state.wires = next.wires;
      state.selectedId = null;
      renderAll(); notify();
    }

    // Eventos da toolbar
    container.querySelectorAll("[data-tool]").forEach(b => { b.onclick = () => setTool(b.dataset.tool); });
    addSel.onchange = () => {
      const kind = addSel.value;
      addSel.value = "";
      if (!kind) return;
      state.placingKind = kind;
      state.placingRot = 0;
      setTool("place");
      svg.focus();
    };
    el('[data-act="rot"]').onclick = rotateSelected;
    el('[data-act="flipx"]').onclick = flipSelectedX;
    el('[data-act="del"]').onclick = deleteSelected;
    el('[data-act="undo"]').onclick = undo;
    el('[data-act="redo"]').onclick = redo;

    // Pointer events no SVG
    svg.addEventListener("pointerdown", (e) => {
      const w = clientToWorld(e.clientX, e.clientY);
      const sx = snap(w.x), sy = snap(w.y);
      if (e.button === 1 || state.spaceDown) {
        state.drag = { type: "pan", startX: e.clientX, startY: e.clientY, origX: state.vp.x, origY: state.vp.y };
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
      state.selectedId = null;
      renderAll();
    });

    svg.addEventListener("pointermove", (e) => {
      if (state.drag?.type === "pan") {
        state.vp.x = state.drag.origX + (e.clientX - state.drag.startX);
        state.vp.y = state.drag.origY + (e.clientY - state.drag.startY);
        applyViewport();
        return;
      }
      const w = clientToWorld(e.clientX, e.clientY);
      state.cursorWorld = { x: snap(w.x), y: snap(w.y) };
      if (state.drag?.type === "comp") {
        const c = state.components.find(x => x.id === state.drag.id);
        if (c) {
          const nx = snap(state.drag.origX + (w.x - state.drag.startWorld.x));
          const ny = snap(state.drag.origY + (w.y - state.drag.startWorld.y));
          if (nx !== c.x || ny !== c.y) {
            if (!state.drag.moved) { pushUndo(); state.drag.moved = true; }
            c.x = nx; c.y = ny;
            renderAll();
          }
        }
        return;
      }
      renderPreview();
    });

    svg.addEventListener("pointerup", () => {
      if (state.drag?.type === "comp" && state.drag.moved) notify();
      state.drag = null;
    });

    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      const nextZoom = Math.min(4, Math.max(0.25, state.vp.zoom * factor));
      const scale = nextZoom / state.vp.zoom;
      state.vp.x = mx - (mx - state.vp.x) * scale;
      state.vp.y = my - (my - state.vp.y) * scale;
      state.vp.zoom = nextZoom;
      applyViewport();
    }, { passive: false });

    svg.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (k === " ") state.spaceDown = true;
      else if (k === "escape") setTool("select");
      else if (k === "r") rotateSelected();
      else if (k === "h") flipSelectedX();
      else if (k === "w") setTool("wire");
      else if (k === "delete" || k === "backspace") deleteSelected();
      else if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); }
    });
    svg.addEventListener("keyup", (e) => { if (e.key === " ") state.spaceDown = false; });

    function getData() {
      return clone({ components: state.components, wires: state.wires });
    }
    function setData(data) {
      state.components = Array.isArray(data?.components) ? clone(data.components) : [];
      state.wires = Array.isArray(data?.wires) ? clone(data.wires) : [];
      state.selectedId = null;
      state.undoStack = [];
      state.redoStack = [];
      renderAll();
    }

    renderAll();

    return {
      getData,
      setData,
      getSvgString: () => svg.outerHTML,
      destroy: () => { container.innerHTML = ""; }
    };
  }

  root.SpiceSchematic = { mount };
})(window);
