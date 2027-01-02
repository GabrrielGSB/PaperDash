// Extrusão interativa (como no Fusion 360), completa o window.Model3DStudio: prévia do sólido, uma seta
// na direção da extrusão e um campo com o valor, que muda pela roda do mouse, pela seta ou digitando.
(() => {
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const read = (v) => parseFloat(String(v).replace(",", "."));

  Object.assign(window.Model3DStudio, {
    extruding: null,

    // Trecho que o sólido ocupa na normal do plano, contado a partir do desenho (o mesmo do kernel-worker.js)
    extrudeSpan({ h, dir, mode, h2 }) {
      return mode === "sym" ? [-h / 2, h / 2] : mode === "two" ? (dir < 0 ? [-h, h2] : [-h2, h]) : dir < 0 ? [-h, 0] : [0, h];
    },
    extrudeMiddle(params) {
      const [lo, hi] = this.extrudeSpan(params);
      return (lo + hi) / 2;
    },

    // "Até a face": comprimento e lado que o sólido precisa para chegar ao plano. Null: o plano cruza o desenho
    // ou está em pé em relação a ele
    extrudeReach(loops, { point, normal }) {
      if (Math.abs(normal[2]) < 0.02) return null;
      const heights = loops.flatMap((l) => this.outline(l)).map(([u, v]) => point[2] - (normal[0] * (u - point[0]) + normal[1] * (v - point[1])) / normal[2]);
      const dir = heights.every((w) => w > 0.01) ? 1 : heights.every((w) => w < -0.01) ? -1 : 0;
      return dir ? { h: round(Math.max(...heights.map(Math.abs))), dir } : null;
    },

    // Passo de extrusão: `height` com sinal; `options` = { mode, h2, taper, to } e o alvo nas coordenadas do desenho,
    // cujo centro é `center` (o sólido é guardado centrado nele). Null: não dá para chegar à face
    extrudeParams(loops, height, options, [cx, cy]) {
      const { mode, h2, taper, to } = options || {};
      const params = { loops, h: round(Math.abs(height)), dir: height < 0 ? -1 : 1 };
      if (taper) params.taper = taper;
      if (to) {
        params.to = { point: [round(to.point[0] - cx), round(to.point[1] - cy), to.point[2]], normal: to.normal };
        const reach = this.extrudeReach(loops, params.to);
        return reach && Object.assign(params, reach);
      }
      if (mode === "sym") params.mode = mode;
      if (mode === "two" && h2 > 0) Object.assign(params, { mode, h2 });
      return params;
    },

    // Centraliza um conjunto de contornos em torno de `center` para a prévia da extrusão
    centerExtrudeLoops(loops, center) {
      const move = ([u, v]) => [round(u - center[0]), round(v - center[1])];
      return loops.map((l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: round(l.cx - center[0]), cy: round(l.cy - center[1]) }
        : l.type === "rect" ? { ...l, x: round(l.x - center[0]), y: round(l.y - center[1]) }
        : { ...l, start: move(l.start), segments: l.segments.map((g) => ({ ...g, to: move(g.to), ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) })) }));
    },

    // Sai do desenho para mostrar a prévia; `loops` são os contornos fechados e `regions` as áreas selecionáveis
    startExtrude(loops, [[u0, u1], [v0, v1]], regions = []) {
      const s = this.sketch;
      const multi = regions.length > 1;
      const center = [(u0 + u1) / 2, (v0 + v1) / 2];
      const flat = multi ? [] : this.centerExtrudeLoops(loops, center);
      const reopen = !!s.layer; // veio do desenho aberto: cancelar volta para ele
      const { layer, bar, coords, listeners, drag, ...data } = s;
      this.closeSketch();
      const o = data.extrude || {};
      const e = this.extruding = {
        data, reopen, center, loops: flat, regions, selected: new Set(regions.length === 1 ? [0] : []),
        value: read(s.h) || 10, busy: false, dirty: false,
        mode: o.mode || "one", h2: o.h2 || 10, taper: o.taper || 0, to: o.to || null,
      };
      const at = (w) => this.view.offsetPoint(data.plane, [center[0], center[1], w]);
      e.point = at(0);
      e.normal = at(1).map((v, i) => v - e.point[i]);

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude m3d-extruder";
      const field = (key, label, unit) => `<label data-row="${key}"><span>${label}</span><input class="m3d-field" data-key="${key}" type="text" inputmode="decimal" value="${String(e[key]).replace(".", ",")}"> ${unit}</label>`;
      box.innerHTML = `<p hidden></p>${field("value", "Extrusão", "mm")}
        ${field("h2", "Lado 2", "mm")}${field("taper", "Inclinação", "°")}
        <button type="button" class="m3d-btn" data-to title="Terminar no plano de uma face: clique aqui e depois na face">Até a face</button>
        <button type="button" class="m3d-btn" data-flip title="Inverter a direção">⇅</button>
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      box.querySelectorAll("input").forEach((input) => input.addEventListener("input", () => this.setExtrude({ [input.dataset.key]: read(input.value) }, input)));
      box.querySelector("[data-to]").addEventListener("click", () => (e.picking ? this.stopExtrudePick() : e.to ? this.setExtrude({ to: null }) : this.pickExtrudeFace()));
      box.querySelector("[data-flip]").addEventListener("click", () => this.setExtrudeValue(-e.value));
      box.querySelector("[data-ok]").addEventListener("click", () => this.applyExtrude());
      box.querySelector("[data-no]").addEventListener("click", () => this.cancelExtrude(true));
      const stage = this.root.querySelector(".m3d-stage");
      stage.appendChild(box);
      e.box = box;

      e.listeners = new AbortController();
      const { signal } = e.listeners;
      // Roda: 1 mm (ou 1°) por passo (Alt: 0,1) no campo em uso. Shift ou Ctrl+roda dão zoom
      stage.addEventListener("wheel", (ev) => {
        if (ev.ctrlKey || ev.shiftKey) return;
        ev.preventDefault();
        ev.stopPropagation();
        const up = (ev.deltaY || ev.deltaX) < 0;
        const step = (ev.altKey ? 0.1 : 1) * (up ? 1 : -1);
        const key = (box.contains(document.activeElement) && document.activeElement.dataset.key) || "value";
        if (key === "taper") return this.setExtrude({ taper: round(e.taper + step) });
        if (key === "h2") return this.setExtrude({ h2: round(e.h2 + step) });
        if (!e.to) this.setExtrudeValue(round(e.value + step) || round(e.value + 2 * step));
      }, { capture: true, passive: false, signal });
      window.addEventListener("keydown", (ev) => {
        if (APP.activeTab !== "model3d" || (ev.key !== "Enter" && ev.key !== "Escape")) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === "Enter") this.applyExtrude();
        else if (e.picking) this.stopExtrudePick();
        else this.cancelExtrude(true);
      }, { capture: true, signal });

      if (multi) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "m3d-extrude-regions");
        this.view.el.appendChild(svg);
        e.svg = svg;
        svg.addEventListener("pointerdown", (ev) => {
          const path = ev.target.closest("[data-region]");
          if (!path || ev.button !== 0 || e.picking) return;
          ev.preventDefault();
          ev.stopPropagation();
          const idx = Number(path.dataset.region);
          if (ev.ctrlKey || ev.metaKey) {
            if (e.selected.has(idx)) e.selected.delete(idx);
            else e.selected.add(idx);
          } else {
            e.selected = new Set([idx]);
          }
          this.syncExtrudeSelection();
        }, { signal });
        this.view.setFrameHook(() => this.drawExtrudeRegions());
      }

      this.view.tiltFrom(data.plane, e.point);
      if (multi) {
        this.syncExtrudeSelection();
      } else {
        this.showHint("Arraste a seta, use a roda do mouse ou digite o valor · Enter aplica · Esc cancela");
        this.setExtrude({});
      }
      const input = box.querySelector("input");
      input.focus();
      input.select();
    },

    // Desenha as áreas fechadas clicáveis sobre o plano do esboço
    drawExtrudeRegions() {
      const e = this.extruding;
      if (!e?.svg) return;
      e.svg.style.display = e.picking ? "none" : "";
      if (e.picking) return;
      const r = this.view.el.getBoundingClientRect();
      const ringPath = (pts) => {
        if (!pts?.length) return "";
        return `M${pts.map((p) => { const q = this.view.planeScreen(e.data.plane, p); return `${(q[0] - r.left).toFixed(1)},${(q[1] - r.top).toFixed(1)}`; }).join("L")}Z`;
      };
      e.svg.innerHTML = e.regions.map((reg, i) => {
        const d = [ringPath(reg.outer), ...reg.holes.map(ringPath)].join(" ");
        return `<path class="m3d-ext-reg${e.selected.has(i) ? " on" : ""}" data-region="${i}" fill-rule="evenodd" d="${d}"/>`;
      }).join("");
    },

    // Recalcula contornos, centro, seta e prévia conforme as áreas selecionadas
    syncExtrudeSelection() {
      const e = this.extruding;
      if (!e) return;
      const okBtn = e.box.querySelector("[data-ok]");
      this.drawExtrudeRegions();
      if (!e.selected.size) {
        e.loops = [];
        if (okBtn) okBtn.disabled = true;
        this.view.setArrow(null);
        this.view.setGhost(null);
        this.showHint("Clique em uma área fechada para extrudar · Ctrl + clique para selecionar várias · Esc cancela");
        return;
      }
      const { combineRegions, boxOf } = window.SketchBase;
      const chosen = combineRegions(e.regions, [...e.selected]);
      const [[u0, u1], [v0, v1]] = boxOf(chosen);
      e.center = [(u0 + u1) / 2, (v0 + v1) / 2];
      e.loops = this.centerExtrudeLoops(chosen, e.center);
      const at = (w) => this.view.offsetPoint(e.data.plane, [e.center[0], e.center[1], w]);
      e.point = at(0);
      e.normal = at(1).map((v, i) => v - e.point[i]);
      if (okBtn) okBtn.disabled = false;
      const count = e.selected.size;
      this.showHint(`${count} ${count === 1 ? "área selecionada" : "áreas selecionadas"} · Ctrl + clique para somar/remover · Enter aplica · Esc cancela`);
      this.setExtrude({});
    },

    setExtrudeValue(value) {
      this.setExtrude({ value });
    },

    // `typing`: campo em que se está digitando, que não é reescrito
    setExtrude(change, typing = null) {
      const e = this.extruding;
      if (!e) return;
      if ("value" in change && (!Number.isFinite(change.value) || !change.value)) return;
      if ("h2" in change && !(change.h2 > 0)) return;
      if ("taper" in change && !(Math.abs(change.taper) <= 80)) return;
      Object.assign(e, change);
      if (e.to) {
        const reach = this.extrudeReach(this.sketchLoops(e), e.to);
        if (reach) Object.assign(e, { value: reach.h * reach.dir, mode: "one" });
        else e.to = null;
      }
      e.value = round(e.value);
      const q = (selector) => e.box.querySelector(selector);
      e.box.querySelectorAll("input").forEach((input) => { if (input !== typing) input.value = String(e[input.dataset.key]).replace(".", ","); });
      q("[data-row=h2]").hidden = e.mode !== "two";
      q("[data-row=value] span").textContent = e.mode === "sym" ? "Simétrica (total)" : e.mode === "two" ? "Lado 1" : "Extrusão";
      q("[data-to]").hidden = e.mode !== "one";
      q("[data-key=value]").disabled = !!e.to;
      q("[data-to]").classList.toggle("on", !!e.to);
      q("[data-flip]").disabled = !!e.to;
      const half = e.mode === "sym" ? 2 : 1;
      this.view.setArrow(e.to ? null : { point: e.point, dir: e.normal, value: e.value / half, signed: true, onChange: (v) => this.setExtrudeValue(v * half) });
      this.previewExtrude();
    },

    // Os contornos nas coordenadas do desenho (a prévia os guarda centrados)
    sketchLoops(e) {
      const [cx, cy] = e.center;
      const move = ([u, v]) => [u + cx, v + cy];
      return e.loops.map((l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: l.cx + cx, cy: l.cy + cy }
        : l.type === "rect" ? { ...l, x: l.x + cx, y: l.y + cy }
        : { ...l, start: move(l.start), segments: l.segments.map((g) => ({ ...g, to: move(g.to), ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) })) }));
    },

    // "Até a face": o próximo clique numa peça escolhe o plano em que a extrusão termina
    pickExtrudeFace() {
      const e = this.extruding;
      if (!e) return;
      const layer = document.createElement("div");
      layer.className = "m3d-face-pick";
      this.view.el.appendChild(layer);
      e.picking = layer;
      this.view.setArrow(null);
      this.showHint("Clique na face onde a extrusão termina · Esc volta");
      layer.addEventListener("click", (ev) => {
        const face = this.view.faceAt(ev.clientX, ev.clientY);
        if (!face) return;
        // Ponto e normal da face nas coordenadas do desenho
        const plane = e.data.plane;
        const origin = this.view.offsetPoint(plane, [0, 0, 0]);
        const axes = [[100, 0, 0], [0, 100, 0], [0, 0, 100]].map((v) => this.view.offsetPoint(plane, v).map((c, i) => (c - origin[i]) / 100));
        const local = (v) => axes.map((a) => round(a.reduce((sum, c, i) => sum + c * v[i], 0)));
        const to = { point: local(face.point.map((c, i) => c - origin[i])), normal: local(face.normal) };
        if (!this.extrudeReach(this.sketchLoops(e), to)) return showToast("Essa face não serve: ela precisa ficar toda de um lado do desenho, sem estar em pé em relação a ele.", "warning");
        this.stopExtrudePick();
        this.setExtrude({ to });
      });
    },

    stopExtrudePick() {
      const e = this.extruding;
      if (!e?.picking) return;
      e.picking.remove();
      e.picking = null;
      this.showHint("Arraste a seta, use a roda do mouse ou digite o valor · Enter aplica · Esc cancela");
      this.setExtrude({});
    },

    // Um cálculo por vez; o que mudar no meio do caminho entra no seguinte
    async previewExtrude() {
      const e = this.extruding;
      if (!e || !e.loops.length) return;
      if (e.busy) { e.dirty = true; return; }
      e.busy = true;
      const value = e.value;
      const warn = e.box.querySelector("p");
      const params = this.extrudeParams(e.loops, value, { mode: e.mode, h2: e.h2, taper: e.taper, to: e.to }, e.center);
      try {
        const data = await this.call("mesh", { feature: { type: "extrude", params }, meshes: {} });
        if (this.extruding !== e) return;
        const position = this.view.offsetPoint(e.data.plane, [e.center[0], e.center[1], this.extrudeMiddle(params)]);
        this.view.setGhost(data, position, e.data.plane.rotation, !!e.data.onFace && value < 0);
        warn.hidden = true;
      } catch (error) { // contorno que o motor recusa: a prévia fica como estava
        if (this.extruding === e && String(error?.message || error).includes("taper")) {
          this.view.setGhost(null);
          warn.textContent = "Não dá para inclinar tanto este contorno";
          warn.hidden = false;
        }
      }
      e.busy = false;
      if (e.dirty) { e.dirty = false; this.previewExtrude(); }
    },

    applyExtrude() {
      const e = this.extruding;
      if (!e) return;
      if (e.regions?.length > 1 && !e.selected.size) return showToast("Selecione ao menos uma área fechada.", "info");
      const selectedLoops = e.regions?.length > 1 ? this.sketchLoops(e) : null;
      const keepSourceVisible = e.regions?.length > 1 && e.selected.size < e.regions.length;
      this.cancelExtrude();
      this.sketch = {
        ...e.data,
        ...(selectedLoops && { selectedLoops }),
        ...(keepSourceVisible && { keepSourceVisible: true }),
        h: e.value,
        extrude: { mode: e.mode, h2: e.h2, taper: e.taper, to: e.to },
        ask: false,
      };
      this.finishSketch("extrude");
    },

    cancelExtrude(back) {
      const e = this.extruding;
      if (!e) return;
      this.extruding = null;
      e.listeners.abort();
      e.picking?.remove();
      e.svg?.remove();
      if (e.svg) this.view.setFrameHook(null);
      e.box.remove();
      this.view.setArrow(null);
      this.view.setGhost(null);
      this.showHint();
      if (back && e.reopen) this.openSketch({ ...e.data, extrude: { mode: e.mode, h2: e.h2, taper: e.taper, to: e.to }, h: e.value, ask: false });
    },
  });
})();
