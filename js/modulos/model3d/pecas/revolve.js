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
      // Linha do próprio desenho (ou aresta) escolhida antes como eixo
      const chosen = [s.preferred, s.axis].find((a) => typeof a === "object" && a && this.axisSide(loops, a)) || null;
      const profiles = loops.map((l) => this.outline(l));
      const reopen = !!s.layer;
      const { layer, bar, coords, listeners, drag, ...data } = s;
      this.closeSketch();
      const r = this.revolving = {
        data, reopen, profiles, box2: [[u0, u1], [v0, v1]], loops: JSON.parse(JSON.stringify(loops)),
        axes, line: chosen, picking: null,
        axis: chosen ? "L" : (usable.find((a) => a.local === s.preferred) || usable.find((a) => a.name === "Z") || usable.find((a) => a.standing) || usable[0])?.name || null, angle: s.angle || 360, flip: !!s.flip, busy: false, dirty: false,
      };

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude";
      box.innerHTML = `<label>Revolução<input class="m3d-field" type="text" inputmode="decimal" value="${r.angle}"> °</label>
        ${axes.map((a) => `<button type="button" class="m3d-btn m3d-axis" data-axis="${a.name}" style="--axis:${COLORS[a.name]}" title="${a.why || `Girar em torno do eixo ${a.name}`}"${a.why ? " disabled" : ""}>${a.name}</button>`).join("")}
        <button type="button" class="m3d-btn" data-line title="Girar em torno de uma linha do desenho ou de uma aresta reta de peça: clique aqui e depois na linha">Linha</button>
        <button type="button" class="m3d-btn" data-flip title="Inverter o sentido do giro">⇅</button>
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      const input = box.querySelector("input");
      input.addEventListener("input", () => this.setRevolve({ angle: read(input.value) }, true));
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if ("line" in b.dataset) r.picking ? this.stopAxisPick() : this.pickRevolveAxis();
        else if (b.dataset.axis) { this.stopAxisPick(); this.setRevolve({ axis: b.dataset.axis }); }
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
      // Roda: 5° por passo (Alt: 1°). Shift ou Ctrl+roda dão zoom
      stage.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        e.stopPropagation();
        const up = (e.deltaY || e.deltaX) < 0;
        this.setRevolve({ angle: Math.max(1, Math.min(360, r.angle + (e.altKey ? 1 : 5) * (up ? 1 : -1))) });
      }, { capture: true, passive: false, signal });
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Enter") this.applyRevolve();
        else if (r.picking) this.stopAxisPick();
        else this.cancelRevolve(true);
      }, { capture: true, signal });

      this.view.tiltFrom(data.plane, data.plane.position);
      this.view.setFrameHook(() => this.drawRevolve());
      this.showHint("Escolha o eixo X, Y, Z ou Linha · roda do mouse muda o ângulo · Enter aplica · Esc cancela");
      this.setRevolve({});
      if (!r.axis) this.pickRevolveAxis();
    },

    // Trechos retos do desenho (inclusive os de construção), que servem de eixo
    axisLines(loops) {
      let guide = -1;
      return loops.flatMap((l) => {
        if (l.construction) guide++;
        if (l.type === "rect") {
          const c = [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]];
          return c.map((a, i) => ({ a, b: c[(i + 1) % 4] }));
        }
        if (l.type !== "path") return [];
        return l.segments.flatMap((g, k) => (g.via || g.pts ? [] : [{ a: k ? l.segments[k - 1].to : l.start, b: g.to, ...(l.construction && { guide: [guide, k] }) }]));
      }).filter(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.001);
    },

    // Ponto do mundo nas coordenadas do desenho: [u, v, altura sobre o plano]
    revolveLocal(plane, point) {
      const origin = this.view.offsetPoint(plane, [0, 0, 0]);
      return [[100, 0, 0], [0, 100, 0], [0, 0, 100]].map((v) => this.view.offsetPoint(plane, v).reduce((sum, c, i) => sum + ((c - origin[i]) / 100) * (point[i] - origin[i]), 0));
    },

    // Vira eixo a linha de `a` a `b` (coordenadas do desenho), se o desenho ficar todo de um lado dela
    useAxis(a, b, guide) {
      const r = this.revolving;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let line = { at: [round(a[0]), round(a[1])], dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] };
      const side = this.axisSide(r.loops, line);
      if (!side) return showToast("O desenho cruza essa linha: ele precisa ficar de um lado só dela.", "warning");
      // Sentido fixo (desenho à direita de quem sobe o eixo), para o giro ser previsível
      if (side > 0) line.dir = line.dir.map((v) => -v);
      line.dir = line.dir.map((v) => Math.round(v * 1e6) / 1e6);
      if (guide) line.guide = guide;
      this.stopAxisPick();
      this.setRevolve({ axis: "L", line });
    },

    pickRevolveAxis() {
      const r = this.revolving;
      if (!r || r.picking) return;
      const layer = document.createElement("div");
      layer.className = "m3d-face-pick";
      this.view.el.appendChild(layer);
      r.picking = layer;
      r.box.querySelector("[data-line]").classList.add("on");
      this.showHint("Clique numa linha do desenho ou numa aresta reta de peça que esteja no plano dele · Esc volta");
      layer.addEventListener("click", (e) => {
        const screen = ([u, v]) => this.view.worldScreen(this.view.offsetPoint(r.data.plane, [u, v, 0]));
        const near = this.axisLines(r.data.loops).map((line) => {
          const [ax, ay] = screen(line.a), [bx, by] = screen(line.b);
          const t = Math.max(0, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
          return { ...line, distance: Math.hypot(e.clientX - ax - (bx - ax) * t, e.clientY - ay - (by - ay) * t) };
        }).sort((a, b) => a.distance - b.distance)[0];
        if (near && near.distance < 10) return this.useAxis(near.a, near.b, near.guide);
        // Um eixo de construção que esteja no plano do desenho
        const id = this.view.itemAt(e.clientX, e.clientY);
        const guide = id && this.model.features.find((f) => f.id === id && f.type === "axis");
        if (guide) {
          const ends = [-20, 20].map((w) => this.revolveLocal(r.data.plane, this.view.offsetPoint(guide, [0, 0, w])));
          if (ends.some((p) => Math.abs(p[2]) > 0.02)) return showToast("O eixo precisa estar no plano do desenho.", "warning");
          return this.useAxis(ends[0], ends[1]);
        }
        const found = this.view.elementAt(e.clientX, e.clientY);
        const points = found?.kind === "edge" && found.ref?.points?.map((p) => this.revolveLocal(r.data.plane, p.toArray()));
        if (!points) return;
        const a = points[0], b = points.at(-1);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const straight = length > 0.01 && points.every((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length < 0.02);
        if (!straight || points.some((p) => Math.abs(p[2]) > 0.02)) return showToast("A aresta precisa ser reta e estar no plano do desenho.", "warning");
        this.useAxis(a, b);
      });
      this.drawRevolve();
    },

    stopAxisPick() {
      const r = this.revolving;
      if (!r?.picking) return;
      r.picking.remove();
      r.picking = null;
      r.box.querySelector("[data-line]").classList.toggle("on", r.axis === "L");
      this.showHint("Escolha o eixo X, Y, Z ou Linha · roda do mouse muda o ângulo · Enter aplica · Esc cancela");
      this.drawRevolve();
    },

    // Onde o sólido fica com o eixo numa linha do desenho
    lineRevolve(r) {
      const center = this.axisCenter(r.box2, r.line);
      const axis = { ...r.line, at: [round(r.line.at[0] - center[0]), round(r.line.at[1] - center[1])] };
      return { center, axis, position: this.view.offsetPoint(r.data.plane, [...center, 0]), rotation: r.data.plane.rotation };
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
      r.box.querySelector("[data-line]").classList.toggle("on", r.axis === "L" || !!r.picking);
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
      const { plane, onFace } = r.data;
      const flat = () => {
        const o = this.view.offsetPoint(plane, [0, 0, 0]);
        const [ex, ey] = [[100, 0, 0], [0, 100, 0]].map((v) => add(this.view.offsetPoint(plane, v), o, -1).map((c) => c / 100));
        return { ex, ey };
      };
      const frame = r.axes.find((a) => a.name === r.axis) || flat();
      const lift = frame.name ? this.revolvePlacement(frame, r.box2, plane, onFace).lift : 0;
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
      const on = (u, v) => add(add(plane.position, frame.ex, u), frame.ey, v);
      if (r.picking) out += this.axisLines(r.data.loops).map(({ a, b }) => `<polyline class="candidate" points="${points([this.view.offsetPoint(plane, [...a, 0]), this.view.offsetPoint(plane, [...b, 0])])}"/>`).join("");

      let way, base = origin;
      if (r.axis === "L") {
        const { at: [u, v], dir: [du, dv] } = r.line;
        way = add(add([0, 0, 0], frame.ex, du), frame.ey, dv);
        base = on(u, v);
        out += `<g class="axis on" style="--axis:#c4b5fd"><polyline class="line" points="${points([add(base, way, -reach), add(base, way, reach)])}"/></g>`;
      }

      if (!r.axis) return void (r.svg.innerHTML = out);
      // Seta do giro: sai do meio do desenho e dá a volta no eixo (regra da mão direita, como o motor)
      way = (way || (frame.local === "x" ? frame.ex : frame.ey)).map((v) => (r.flip ? -v : v));
      const middle = all.reduce((sum, p) => add(sum, p, 1 / all.length), [0, 0, 0]);
      const foot = add(base, way, dot(add(middle, base, -1), way));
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
      if (!r.axis) return;
      if (r.busy) { r.dirty = true; return; }
      r.busy = true;
      const frame = r.axes.find((a) => a.name === r.axis);
      const { center, position, axis, rotation } = frame
        ? { ...this.revolvePlacement(frame, r.box2, r.data.plane, r.data.onFace), axis: frame.local, rotation: frame.rotation }
        : this.lineRevolve(r);
      const move = ([u, v]) => [round(u - center[0]), round(v - center[1])];
      const loops = r.loops.map((l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: round(l.cx - center[0]), cy: round(l.cy - center[1]) }
        : l.type === "rect" ? { ...l, x: round(l.x - center[0]), y: round(l.y - center[1]) }
        : { ...l, start: move(l.start), segments: l.segments.map((g) => ({ ...g, to: move(g.to), ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) })) }));
      try {
        const data = await this.call("mesh", { feature: { type: "revolve", params: { loops, axis, angle: r.angle, ...(r.flip && { flip: true }) } }, meshes: {} });
        if (this.revolving !== r) return;
        this.view.setGhost(data, position, rotation);
      } catch (_) {
        if (this.revolving === r) this.view.setGhost(null);
      }
      r.busy = false;
      if (r.dirty) { r.dirty = false; this.previewRevolve(); }
    },

    applyRevolve() {
      const r = this.revolving;
      if (!r || !r.axis) return;
      const frame = r.axes.find((a) => a.name === r.axis);
      this.cancelRevolve();
      this.sketch = { ...r.data, axis: frame ? frame.local : r.line, angle: r.angle, flip: r.flip, frame, ask: false };
      this.finishSketch("revolve");
    },

    cancelRevolve(back) {
      const r = this.revolving;
      if (!r) return;
      this.revolving = null;
      r.listeners.abort();
      r.picking?.remove();
      r.box.remove();
      r.svg.remove();
      this.view.setFrameHook(null);
      this.view.setGhost(null);
      this.showHint();
      if (back && r.reopen) this.openSketch({ ...r.data, ...(r.axis === "L" && { axis: r.line, preferred: r.line }), ask: false });
    },
  });
})();
