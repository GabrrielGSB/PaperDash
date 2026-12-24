// Revolução interativa, completa o window.Model3DStudio: os eixos X, Y e Z do espaço de trabalho saem da
// origem do esboço; escolhido um, aparecem o sólido translúcido e uma seta mostrando para onde ele gira.
(() => {
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const COLORS = { X: "#f87171", Y: "#4ade80", Z: "#60a5fa" };
  const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  Object.assign(window.Model3DStudio, {
    revolving: null,

    startRevolve(loops, [[u0, u1], [v0, v1]]) {
      const s = this.sketch;
      // Para cada eixo do mundo: como o desenho fica em relação a ele e se dá para girar
      const axes = this.view.revolveFrames(s.plane, !s.onFace).map((frame) => {
        if (!frame.local) return { ...frame, why: "Este eixo não acompanha o plano do desenho" };
        const [a, b] = frame.local === "y" ? [u0, u1] : [v0, v1];
        return a < -0.0005 && b > 0.0005 ? { ...frame, why: "O desenho cruza este eixo: ele precisa ficar de um lado só" } : frame;
      });
      const usable = axes.filter((a) => !a.why);
      if (!usable.length) return showToast("Para revolucionar, o desenho precisa ficar de um lado só de um eixo.", "warning");
      const profiles = loops.map((l) => this.outline(l));
      const reopen = !!s.layer;
      const { layer, bar, coords, listeners, drag, ...data } = s;
      this.closeSketch();
      const r = this.revolving = {
        data, reopen, profiles, box2: [[u0, u1], [v0, v1]], loops: JSON.parse(JSON.stringify(loops)),
        axes, axis: (usable.find((a) => a.standing) || usable[0]).name, angle: s.angle || 360, flip: !!s.flip, busy: false, dirty: false,
      };

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude";
      box.innerHTML = `<label>Revolução<input class="m3d-field" type="text" inputmode="decimal" value="${r.angle}"> °</label>
        ${axes.map((a) => `<button type="button" class="m3d-btn m3d-axis" data-axis="${a.name}" style="--axis:${COLORS[a.name]}" title="${a.why || `Girar em torno do eixo ${a.name}`}"${a.why ? " disabled" : ""}>${a.name}</button>`).join("")}
        <button type="button" class="m3d-btn" data-flip title="Inverter o sentido do giro">⇅</button>
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      const input = box.querySelector("input");
      input.addEventListener("input", () => this.setRevolve({ angle: read(input.value) }, true));
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.axis) this.setRevolve({ axis: b.dataset.axis });
        else if ("flip" in b.dataset) this.setRevolve({ flip: !r.flip });
        else if ("ok" in b.dataset) this.applyRevolve();
        else if ("no" in b.dataset) this.cancelRevolve(true);
      });
      const stage = this.root.querySelector(".m3d-stage");
      stage.appendChild(box);
      r.box = box;

      // Eixos, desenho e seta, por cima da cena; clicar num eixo o escolhe
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "m3d-revolve");
      this.view.el.appendChild(svg);
      r.svg = svg;
      r.listeners = new AbortController();
      const { signal } = r.listeners;
      svg.addEventListener("pointerdown", (e) => {
        const hit = e.target.closest("[data-axis]");
        if (!hit) return;
        e.preventDefault();
        e.stopPropagation();
        this.setRevolve({ axis: hit.dataset.axis });
      }, { signal });
      // Roda: 5° por passo (Shift: 1°). Ctrl+roda continua dando zoom
      stage.addEventListener("wheel", (e) => {
        if (e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        const up = (e.deltaY || e.deltaX) < 0;
        this.setRevolve({ angle: Math.max(1, Math.min(360, r.angle + (e.shiftKey ? 1 : 5) * (up ? 1 : -1))) });
      }, { capture: true, passive: false, signal });
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Enter") this.applyRevolve();
        else this.cancelRevolve(true);
      }, { capture: true, signal });

      this.view.tiltFrom(data.plane, data.plane.position);
      this.view.setFrameHook(() => this.drawRevolve());
      this.showHint("Escolha o eixo X, Y ou Z · roda do mouse muda o ângulo · Enter aplica · Esc cancela");
      this.setRevolve({});
    },

    // Onde o sólido fica com o eixo escolhido: desenho centrado ao longo do eixo, que passa pela origem do esboço
    revolvePlacement(frame, [[u0, u1], [v0, v1]], plane, onFace) {
      const center = frame.local === "y" ? [0, (v0 + v1) / 2] : [(u0 + u1) / 2, 0];
      const position = this.view.offsetPoint({ position: plane.position, rotation: frame.rotation }, [...center, 0]);
      // Desenho do chão erguido em torno de Z fica apoiado na grade
      const lift = frame.standing && !onFace ? (v1 - v0) / 2 - position[2] : 0;
      position[2] += lift;
      return { center, position: position.map(round), lift };
    },

    setRevolve(change, typing = false) {
      const r = this.revolving;
      if (!r) return;
      if ("angle" in change && !(change.angle > 0 && change.angle <= 360)) return;
      Object.assign(r, change);
      if (!typing) r.box.querySelector("input").value = String(r.angle).replace(".", ",");
      r.box.querySelectorAll("[data-axis]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.axis === r.axis)));
      this.drawRevolve();
      this.previewRevolve();
    },

    drawRevolve() {
      const r = this.revolving;
      if (!r) return;
      const rect = this.view.el.getBoundingClientRect();
      const at = (p) => { const q = this.view.worldScreen(p); return [q[0] - rect.left, q[1] - rect.top]; };
      const points = (list) => list.map((p) => at(p).map((v) => v.toFixed(1)).join(",")).join(" ");
      const frame = r.axes.find((a) => a.name === r.axis);
      const { plane, onFace } = r.data;
      const { lift } = this.revolvePlacement(frame, r.box2, plane, onFace);
      const origin = add(plane.position, [0, 0, 1], lift);
      // Pontos do desenho como ficam para o eixo escolhido
      const profiles = r.profiles.map((line) => line.map(([u, v]) => add(add(origin, frame.ex, u), frame.ey, v)));
      const all = profiles.flat();
      const reach = Math.max(30, ...all.map((p) => Math.hypot(...add(p, plane.position, -1)))) * 1.25;

      let out = r.axes.map((a, i) => {
        const dir = [0, 0, 0];
        dir[i] = 1;
        const from = add(plane.position, dir, -reach), to = add(plane.position, dir, reach);
        const [x, y] = at(to);
        return `<g class="axis${a.name === r.axis ? " on" : ""}${a.why ? " off" : ""}" style="--axis:${COLORS[a.name]}"${a.why ? "" : ` data-axis="${a.name}"`}>
          <polyline class="hit" points="${points([from, to])}"/><polyline class="line" points="${points([from, to])}"/>
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10"/><text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central">${a.name}</text></g>`;
      }).join("");
      out += profiles.map((line) => `<polyline class="profile" points="${points(line)}"/>`).join("");

      // Seta do giro: sai do meio do desenho e dá a volta no eixo (regra da mão direita, como o motor)
      const way = (frame.local === "x" ? frame.ex : frame.ey).map((v) => (r.flip ? -v : v));
      const middle = all.reduce((sum, p) => add(sum, p, 1 / all.length), [0, 0, 0]);
      const foot = add(origin, way, dot(add(middle, origin, -1), way));
      const radial = add(middle, foot, -1), side = cross(way, radial);
      const sweep = (Math.min(r.angle, 320) * Math.PI) / 180;
      const arc = Array.from({ length: 49 }, (_, i) => { const t = (sweep * i) / 48; return add(add(foot, radial, Math.cos(t)), side, Math.sin(t)); });
      const [ax, ay] = at(arc.at(-2)), [bx, by] = at(arc.at(-1));
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
      out += `<polyline class="turn" points="${points(arc)}"/>
        <polygon class="turn-head" points="${bx + ux * 10},${by + uy * 10} ${bx - uy * 6},${by + ux * 6} ${bx + uy * 6},${by - ux * 6}"/>`;
      r.svg.innerHTML = out;
    },

    // Um cálculo por vez; o que mudar no meio do caminho entra no seguinte
    async previewRevolve() {
      const r = this.revolving;
      if (!r) return;
      if (r.busy) { r.dirty = true; return; }
      r.busy = true;
      const frame = r.axes.find((a) => a.name === r.axis);
      const { center, position } = this.revolvePlacement(frame, r.box2, r.data.plane, r.data.onFace);
      const move = ([u, v]) => [round(u - center[0]), round(v - center[1])];
      const loops = r.loops.map((l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: round(l.cx - center[0]), cy: round(l.cy - center[1]) }
        : l.type === "rect" ? { ...l, x: round(l.x - center[0]), y: round(l.y - center[1]) }
        : { ...l, start: move(l.start), segments: l.segments.map((g) => ({ ...g, to: move(g.to), ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) })) }));
      try {
        const data = await this.call("mesh", { feature: { type: "revolve", params: { loops, axis: frame.local, angle: r.angle, ...(r.flip && { flip: true }) } }, meshes: {} });
        if (this.revolving !== r) return;
        this.view.setGhost(data, position, frame.rotation);
      } catch (_) {
        if (this.revolving === r) this.view.setGhost(null);
      }
      r.busy = false;
      if (r.dirty) { r.dirty = false; this.previewRevolve(); }
    },

    applyRevolve() {
      const r = this.revolving;
      if (!r) return;
      const frame = r.axes.find((a) => a.name === r.axis);
      this.cancelRevolve();
      this.sketch = { ...r.data, axis: frame.local, angle: r.angle, flip: r.flip, frame, ask: false };
      this.finishSketch("revolve");
    },

    cancelRevolve(back) {
      const r = this.revolving;
      if (!r) return;
      this.revolving = null;
      r.listeners.abort();
      r.box.remove();
      r.svg.remove();
      this.view.setFrameHook(null);
      this.view.setGhost(null);
      this.showHint();
      if (back && r.reopen) this.openSketch({ ...r.data, ask: false });
    },
  });
})();
