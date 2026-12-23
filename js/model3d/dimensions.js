// Menu circular de cada elemento do esboço e cotas, completa o window.Model3DStudio.
// Uma cota é uma restrição de medida (comprimento, raio ou profundidade) com `dim`, a posição do texto.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const text = (v) => String(round(v)).replace(".", ",");
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, d, k = 1) => [a[0] + d[0] * k, a[1] + d[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const unit = (d) => { const n = Math.hypot(...d) || 1; return [d[0] / n, d[1] / n]; };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  const NAMES = { length: "comprimento", radius: "diâmetro", depth: "profundidade" };
  const LOCK = "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z";
  const UNLOCK = "M7 11V7a5 5 0 0 1 9.900-1M5 11h14v10H5z";
  const DIM = "M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3";
  const TRASH = "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13";

  Object.assign(window.Model3DStudio, {
    // Que medida este elemento aceita: lado → comprimento, círculo → raio, arco → profundidade
    measureType(ref) {
      const loop = this.sketch.loops[ref?.loop];
      if (!loop) return null;
      if (loop.type === "circle") return "radius";
      if (ref.segment === undefined) return null;
      return loop.type === "path" && loop.segments[ref.segment].via ? "depth" : "length";
    },

    constraintOf(ref, type) {
      return this.sketch.constraints.findIndex((c) => c.type === type && c.refs[0].loop === ref.loop && c.refs[0].segment === (type === "radius" ? undefined : ref.segment));
    },

    openSketchElementMenu(ref, x, y) {
      const s = this.sketch;
      const type = this.measureType(ref);
      if (!type) return this.openSketchMenu(x, y);
      s.picked = ref;
      s.extra = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      const index = this.constraintOf(ref, type);
      const dimmed = index >= 0 && !!s.constraints[index].dim;
      const items = [
        ["fix", `${index >= 0 ? "Soltar" : "Fixar"} ${NAMES[type]}`, index >= 0 ? UNLOCK : LOCK],
        dimmed ? ["undim", "Apagar cota", "M4 6v12M20 6v12M9 9l6 6M15 9l-6 6"] : ["dim", `Cotar ${NAMES[type]}`, DIM],
        ...(type === "length" ? [["horizontal", "Horizontal", "M3 12h18M3 8v8M21 8v8"], ["vertical", "Vertical", "M12 3v18M8 3h8M8 21h8"]] : []),
        ["erase", "Apagar", TRASH],
      ];
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        s.picked = ref;
        if (id === "erase") return this.eraseSketchPick();
        if (id === "horizontal" || id === "vertical") return this.addConstraint(id);
        if (id === "fix" && index >= 0) return this.removeConstraint(index);
        if (id === "undim") return this.removeConstraint(index);
        if (id === "fix") return this.addConstraint(type);
        this.addCota(ref, type, x, y);
      }, index >= 0 ? "fix" : null);
    },

    // Milímetros por pixel no plano do esboço, para a cota nascer a uma distância boa de ver
    pixelSize() {
      const s = this.sketch;
      const a = this.view.planeScreen(s.plane, [0, 0]), b = this.view.planeScreen(s.plane, [10, 0]), c = this.view.planeScreen(s.plane, [0, 10]);
      return 10 / (Math.max(dist(a, b), dist(a, c)) || 1);
    },

    addCota(ref, type, x, y) {
      const s = this.sketch;
      s.picked = ref;
      s.extra = null;
      if (this.constraintOf(ref, type) < 0) {
        this.addConstraint(type);
      } else this.keep();
      const index = this.constraintOf(ref, type);
      if (index < 0) return;
      const c = s.constraints[index];
      const px = this.pixelSize();
      const g = this.cotaShape(c);
      if (type === "length") {
        // Para fora do contorno
        const points = this.outline(s.loops[ref.loop]);
        const center = points.reduce((sum, p) => add(sum, p, 1 / points.length), [0, 0]);
        c.dim = { off: round(48 * px * (dot(sub(mid(g.a, g.b), center), g.n) < 0 ? -1 : 1)) };
      } else if (type === "depth") c.dim = { off: round(dist(g.a, g.b) / 2 + 30 * px) };
      else c.dim = { angle: 45, off: round(g.r + 30 * px) };
      this.renderSketchBar();
      this.drawSketch();
      this.editCota(index, x, y);
    },

    // Geometria de referência da cota, em milímetros no plano
    cotaShape(c) {
      const s = this.sketch;
      const ref = c.refs[0];
      const loop = s.loops[ref.loop];
      if (!loop) return null;
      if (c.type === "radius") {
        if (loop.type === "circle") return { center: [loop.cx, loop.cy], r: loop.r, full: true };
        const line = this.sideOf(ref);
        if (!line) return null;
        const [p, q, t] = [line[0], line[16], line[32]];
        const d = 2 * (p[0] * (q[1] - t[1]) + q[0] * (t[1] - p[1]) + t[0] * (p[1] - q[1]));
        const sq = [p, q, t].map((v) => dot(v, v));
        const center = [(sq[0] * (q[1] - t[1]) + sq[1] * (t[1] - p[1]) + sq[2] * (p[1] - q[1])) / d, (sq[0] * (t[0] - q[0]) + sq[1] * (p[0] - t[0]) + sq[2] * (q[0] - p[0])) / d];
        return { center, r: dist(center, p) };
      }
      const line = this.sideOf(ref);
      if (!line) return null;
      const a = line[0], b = line.at(-1), t = unit(sub(b, a));
      return { a, b, t, n: [-t[1], t[0]], top: c.type === "depth" ? line[16] : null };
    },

    cotaValue(c) {
      const g = this.cotaShape(c);
      if (c.type === "radius") return g.full ? g.r * 2 : g.r;
      return c.type === "depth" ? dist(mid(g.a, g.b), g.top) : dist(g.a, g.b);
    },

    drawCotas(at) {
      const s = this.sketch;
      const screen = (p) => at(p).split(",").map(Number);
      const line = (a, b, cls = "dim") => `<polyline class="${cls}" points="${at(a)} ${at(b)}"/>`;
      const arrow = (tip, from) => {
        const p = screen(tip), u = unit(sub(screen(from), p)), side = [-u[1], u[0]];
        return `<polygon class="dim-arrow" points="${[p, add(add(p, u, 8), side, 3), add(add(p, u, 8), side, -3)].join(" ")}"/>`;
      };
      const label = (p, value, index) => {
        const [x, y] = screen(p);
        return `<text class="cota" data-cota="${index}" text-anchor="middle" dominant-baseline="central" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${value} mm</text>`;
      };
      return s.constraints.map((c, i) => {
        if (!c.dim) return "";
        const g = this.cotaShape(c);
        if (!g) return "";
        if (c.type === "radius") {
          const u = [Math.cos((c.dim.angle * Math.PI) / 180), Math.sin((c.dim.angle * Math.PI) / 180)];
          const end = add(g.center, u, g.r), start = g.full ? add(g.center, u, -g.r) : g.center, tag = add(g.center, u, c.dim.off);
          return line(start, c.dim.off > g.r ? tag : end) + arrow(end, start) + (g.full ? arrow(start, end) : "") + label(tag, `${g.full ? "⌀" : "R"} ${text(this.cotaValue(c))}`, i);
        }
        // Comprimento: paralela ao lado. Profundidade: do meio da corda ao meio do arco, deslocada para o lado
        const [from, to, shift] = c.type === "depth" ? [mid(g.a, g.b), g.top, g.t] : [g.a, g.b, g.n];
        const a = add(from, shift, c.dim.off), b = add(to, shift, c.dim.off);
        return (c.type === "depth" ? line(g.a, g.b, "dim chord") : "") + line(from, a, "dim ext") + line(to, b, "dim ext")
          + line(a, b) + arrow(a, b) + arrow(b, a) + label(mid(a, b), text(this.cotaValue(c)), i);
      }).join("");
    },

    // Novo valor digitado: a geometria muda para obedecer
    setCotaValue(index, value) {
      const s = this.sketch;
      const loops = clone(s.loops), constraints = clone(s.constraints);
      const c = constraints[index];
      if (!c || !(value > 0)) return;
      const ref = c.refs[0], g = this.cotaShape(c);
      c.value = round(c.type === "radius" && g.full ? value / 2 : value);
      let pinned;
      if (c.type === "length") pinned = `p${ref.loop}_${ref.segment}`;
      else if (c.type === "radius" && g.full) { pinned = `o${ref.loop}`; loops[ref.loop].r = c.value; }
      else if (c.type === "depth") {
        // As pontas ficam onde estão; só a barriga do arco muda
        const loop = loops[ref.loop], count = loop.segments.length + (loop.open ? 1 : 0);
        pinned = [`p${ref.loop}_${ref.segment}`, `p${ref.loop}_${(ref.segment + 1) % count}`];
        loop.segments[ref.segment].via = add(mid(g.a, g.b), unit(sub(g.top, mid(g.a, g.b))), c.value).map(round);
      }
      this.commit(loops, constraints, { pinned, loose: true });
      this.renderSketchBar();
      this.drawSketch();
    },

    editCota(index, x, y) {
      const s = this.sketch;
      const c = s.constraints[index];
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", "Valor da cota em mm");
      input.value = text(this.cotaValue(c));
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const value = parseFloat(input.value.replace(",", "."));
        input.remove();
        if (apply && this.sketch === s && s.constraints[index] === c && input.value !== input.defaultValue) this.setCotaValue(index, value);
      };
      input.defaultValue = input.value;
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      });
      input.addEventListener("blur", () => finish(true));
      this.view.el.appendChild(input);
      requestAnimationFrame(() => { input.focus(); input.select(); });
    },

    // Arrastar o texto reposiciona a cota; clicar sem arrastar edita o valor; botão direito apaga
    bindCotas(layer) {
      layer.addEventListener("contextmenu", (e) => {
        const tag = e.target.closest(".cota");
        if (!tag) return;
        e.preventDefault();
        e.stopPropagation();
        const index = Number(tag.dataset.cota);
        this.openRadial(e.clientX, e.clientY, [["edit", "Editar valor", DIM], ["undim", "Apagar cota", TRASH]],
          (id) => (id === "edit" ? this.editCota(index, e.clientX, e.clientY) : this.removeConstraint(index)));
      });
      layer.addEventListener("pointerdown", (e) => {
        const tag = e.target.closest(".cota");
        if (!tag || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const s = this.sketch, index = Number(tag.dataset.cota), c = s.constraints[index];
        const start = { x: e.clientX, y: e.clientY };
        let moved = false;
        const move = (ev) => {
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
          if (!moved) { this.keep(); moved = true; }
          const p = this.view.planeLocal(s.plane, ev.clientX, ev.clientY);
          if (!p || this.sketch !== s) return;
          const g = this.cotaShape(c);
          if (c.type === "radius") {
            const d = sub(p, g.center);
            c.dim = { angle: round((Math.atan2(d[1], d[0]) * 180) / Math.PI), off: round(Math.hypot(...d)) };
          } else c.dim = { off: round(dot(sub(p, mid(g.a, g.b)), c.type === "depth" ? g.t : g.n)) };
          this.drawSketch();
        };
        const up = (ev) => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          if (!moved && this.sketch === s) this.editCota(index, ev.clientX, ev.clientY);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
    },
  });
})();
