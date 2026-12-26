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

    // Sai do desenho para mostrar a prévia; `loops` são os contornos fechados que vão virar sólido
    startExtrude(loops, [[u0, u1], [v0, v1]]) {
      const s = this.sketch;
      const center = [(u0 + u1) / 2, (v0 + v1) / 2];
      const move = ([u, v]) => [round(u - center[0]), round(v - center[1])];
      const flat = loops.map((l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: round(l.cx - center[0]), cy: round(l.cy - center[1]) }
        : l.type === "rect" ? { ...l, x: round(l.x - center[0]), y: round(l.y - center[1]) }
        : { ...l, start: move(l.start), segments: l.segments.map((g) => ({ ...g, to: move(g.to), ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) })) }));
      const reopen = !!s.layer; // veio do desenho aberto: cancelar volta para ele
      const { layer, bar, coords, listeners, drag, ...data } = s;
      this.closeSketch();
      const e = this.extruding = { data, reopen, center, loops: flat, value: read(s.h) || 10, busy: false, dirty: false };
      const at = (w) => this.view.offsetPoint(data.plane, [center[0], center[1], w]);
      e.point = at(0);
      e.normal = at(1).map((v, i) => v - e.point[i]);

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude";
      box.innerHTML = `<label>Extrusão<input class="m3d-field" type="text" inputmode="decimal" value="${String(e.value).replace(".", ",")}"> mm</label>
        <button type="button" class="m3d-btn" data-flip title="Inverter a direção">⇅</button>
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      const input = box.querySelector("input");
      input.addEventListener("input", () => this.setExtrudeValue(read(input.value), true));
      box.querySelector("[data-flip]").addEventListener("click", () => this.setExtrudeValue(-e.value));
      box.querySelector("[data-ok]").addEventListener("click", () => this.applyExtrude());
      box.querySelector("[data-no]").addEventListener("click", () => this.cancelExtrude(true));
      const stage = this.root.querySelector(".m3d-stage");
      stage.appendChild(box);
      e.box = box;

      e.listeners = new AbortController();
      const { signal } = e.listeners;
      // Roda: 1 mm por passo (Shift: 0,1 mm). Ctrl+roda continua dando zoom
      stage.addEventListener("wheel", (ev) => {
        if (ev.ctrlKey) return;
        ev.preventDefault();
        ev.stopPropagation();
        const up = (ev.deltaY || ev.deltaX) < 0; // com Shift alguns mouses giram no eixo horizontal
        const step = (ev.shiftKey ? 0.1 : 1) * (up ? 1 : -1);
        this.setExtrudeValue(round(e.value + step) || round(e.value + 2 * step));
      }, { capture: true, passive: false, signal });
      window.addEventListener("keydown", (ev) => {
        if (APP.activeTab !== "model3d" || (ev.key !== "Enter" && ev.key !== "Escape")) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === "Enter") this.applyExtrude();
        else this.cancelExtrude(true);
      }, { capture: true, signal });

      this.view.tiltFrom(data.plane, e.point);
      this.showHint("Arraste a seta, use a roda do mouse ou digite o valor · Enter aplica · Esc cancela");
      this.setExtrudeValue(e.value);
      input.focus();
      input.select();
    },

    setExtrudeValue(value, typing = false) {
      const e = this.extruding;
      if (!e || !Number.isFinite(value) || !value) return;
      e.value = round(value);
      const input = e.box.querySelector("input");
      if (!typing) input.value = String(e.value).replace(".", ",");
      this.view.setArrow({ point: e.point, dir: e.normal, value: e.value, signed: true, onChange: (v) => this.setExtrudeValue(v) });
      this.previewExtrude();
    },

    // Um cálculo por vez; o que mudar no meio do caminho entra no seguinte
    async previewExtrude() {
      const e = this.extruding;
      if (!e) return;
      if (e.busy) { e.dirty = true; return; }
      e.busy = true;
      const value = e.value;
      try {
        const data = await this.call("mesh", { feature: { type: "extrude", params: { loops: e.loops, h: Math.abs(value), dir: value < 0 ? -1 : 1 } }, meshes: {} });
        if (this.extruding !== e) return;
        const position = this.view.offsetPoint(e.data.plane, [e.center[0], e.center[1], value / 2]);
        this.view.setGhost(data, position, e.data.plane.rotation, !!e.data.onFace && value < 0);
      } catch (_) { /* contorno que o motor recusa: a prévia fica como estava */ }
      e.busy = false;
      if (e.dirty) { e.dirty = false; this.previewExtrude(); }
    },

    applyExtrude() {
      const e = this.extruding;
      if (!e) return;
      this.cancelExtrude();
      this.sketch = { ...e.data, h: e.value, ask: false };
      this.finishSketch("extrude");
    },

    cancelExtrude(back) {
      const e = this.extruding;
      if (!e) return;
      this.extruding = null;
      e.listeners.abort();
      e.box.remove();
      this.view.setArrow(null);
      this.view.setGhost(null);
      this.showHint();
      if (back && e.reopen) this.openSketch({ ...e.data, ask: false });
    },
  });
})();
