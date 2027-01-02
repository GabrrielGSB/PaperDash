// Restrições e medidas do esboço: aplicar um desenho novo, o que está fixo, suavidade das splines e comprimentos digitados.
// Completa o window.Model3DStudio.
(() => {
  const { clone, round, num, dist, sameRef, asPath, whole, shifted } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    keep() {
      const s = this.sketch;
      s.history.push(JSON.stringify([s.loops, s.constraints]));
    },

    // Aplica um desenho novo respeitando as restrições; false quando elas não cabem juntas
    commit(loops, constraints, { pinned, remember = true, loose = false } = {}) {
      const s = this.sketch;
      // Fixo não anda: volta ao lugar antes de o solucionador ajustar o resto
      const held = this.holdFixed(loops, constraints);
      if (held && remember) showToast("Há um elemento fixo: ele não sai do lugar.", "info");
      let next = loops;
      if (constraints.length) {
        if (!this.solver) { showToast("O solucionador ainda está carregando.", "info"); return false; }
        next = this.solver(loops, constraints, pinned) || (loose && pinned && this.solver(loops, constraints)) || null;
        if (!next) { if (remember) showToast("Essa restrição entra em conflito com as outras.", "warning"); return false; }
      }
      if (remember) this.keep();
      s.loops = next;
      s.constraints = constraints;
      if (remember) this.fitSketchToView?.();
      return true;
    },

    // Devolve ao desenho novo a posição do que está fixo; true quando algo tinha saído do lugar
    holdFixed(loops, constraints) {
      const s = this.sketch;
      let changed = false;
      const put = (target, key, value) => {
        if (JSON.stringify(target[key]) === JSON.stringify(value)) return;
        target[key] = clone(value);
        changed = true;
      };
      for (const c of constraints) {
        if (c.type !== "fixed") continue;
        const ref = c.refs[0], now = loops[ref.loop];
        let old = s.loops[ref.loop];
        if (!now || !old) continue;
        if (now.type === "path" && old.type === "rect") old = asPath(old);
        if (now.type !== old.type) continue;
        if (now.type !== "path") {
          const keys = ref.point === "center" ? ["cx", "cy"] : ["cx", "cy", "r", "rx", "ry", "angle", "x", "y", "w", "h"];
          for (const key of keys) if (key in old) put(now, key, old[key]);
          continue;
        }
        if (now.segments.length !== old.segments.length) continue;
        const count = now.segments.length + (now.open ? 1 : 0);
        const node = (n) => {
          const point = n ? old.segments[n - 1].to : old.start;
          if (n) return put(now.segments[n - 1], "to", point);
          put(now, "start", point);
          if (!now.open && now.segments.length) put(now.segments.at(-1), "to", point);
        };
        if (ref.point !== undefined) node(ref.point);
        else if (ref.segment !== undefined) {
          node(ref.segment);
          node((ref.segment + 1) % count);
          for (const key of ["via", "pts", "rho", "g2"]) if (old.segments[ref.segment][key] !== undefined) put(now.segments[ref.segment], key, old.segments[ref.segment][key]);
        }
      }
      return changed;
    },

    // Posição da restrição "Fixar no lugar" deste elemento (-1: solto)
    fixedIndex(ref) {
      return this.sketch.constraints.findIndex((c) => c.type === "fixed" && c.refs[0].loop === ref.loop
        && c.refs[0].point === ref.point && (ref.point !== undefined || whole(this.sketch.loops[ref.loop]) || c.refs[0].segment === ref.segment));
    },

    // Suavidade (G2) pede dois trechos que se encontrem numa ponta, um deles spline
    canSmooth(a, b) {
      if (a.point !== undefined || b.point !== undefined || (a.loop === b.loop && a.segment === b.segment)) return false;
      const loops = this.sketch.loops;
      if ([a, b].some((r) => !["path", "rect"].includes(loops[r.loop]?.type) || loops[r.loop].word || r.segment === undefined)) return false;
      if (![a, b].some((r) => loops[r.loop].segments?.[r.segment]?.pts)) return false;
      const ends = [a, b].map((r) => { const line = this.sideOf(r); return line ? [line[0], line.at(-1)] : []; });
      return ends[0].some((p) => ends[1].some((q) => dist(p, q) < 0.01));
    },

    // Direção (para dentro do trecho) e vetor curvatura de um trecho na ponta P
    curveAt(ref, P) {
      const loop = this.sketch.loops[ref.loop];
      const line = this.sideOf(ref);
      if (!line) return null;
      const first = dist(line[0], P) <= dist(line.at(-1), P);
      const toward = (v) => { const n = Math.hypot(...v); return n > 1e-9 ? [v[0] / n, v[1] / n] : null; };
      const g = loop.type === "path" ? loop.segments[ref.segment] : null;
      const from = g && (ref.segment ? loop.segments[ref.segment - 1].to : loop.start);
      if (g?.pts) {
        const pieces = splineBeziers(from, g);
        const [c1, c2, end] = first ? pieces[0] : pieces.at(-1);
        const [p, near, far] = first ? [from, c1, c2] : [end, c2, c1];
        const u = toward([near[0] - p[0], near[1] - p[1]]);
        if (!u) return null;
        const d = [far[0] - near[0], far[1] - near[1]], along = d[0] * u[0] + d[1] * u[1];
        const k = 2 / (3 * ((near[0] - p[0]) ** 2 + (near[1] - p[1]) ** 2));
        return { u, k: [(d[0] - u[0] * along) * k, (d[1] - u[1] * along) * k] };
      }
      const end = first ? line.at(-1) : line[0];
      if (g?.via) {
        // Centro do círculo que passa pelos três pontos do arco
        const [a, b, c] = [from, g.via, g.to], d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
        if (Math.abs(d) > 1e-9) {
          const [sa, sb, sc] = [a, b, c].map(([x, y]) => x * x + y * y);
          const center = [(sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / d, (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / d];
          const r = [P[0] - center[0], P[1] - center[1]], radius2 = r[0] ** 2 + r[1] ** 2;
          const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
          const turn = (ccw ? 1 : -1) * (first ? 1 : -1);
          return { u: toward([-r[1] * turn, r[0] * turn]), k: [-r[0] / radius2, -r[1] / radius2] };
        }
      }
      const u = toward([end[0] - P[0], end[1] - P[1]]);
      return u && { u, k: [0, 0] };
    },

    // Recalcula a suavidade das splines a partir dos vizinhos, sempre que o desenho é refeito
    applySmooth() {
      const s = this.sketch;
      for (const c of s.constraints) {
        if (c.type !== "smooth") continue;
        const [other, ref] = c.refs;
        const loop = s.loops[ref.loop], g = loop?.segments?.[ref.segment];
        const line = s.loops[other.loop] && this.sideOf(other);
        if (!g?.pts || !line) continue;
        const ends = { a: ref.segment ? loop.segments[ref.segment - 1].to : loop.start, b: g.to };
        const key = ["a", "b"].find((k) => dist(ends[k], line[0]) < 0.01 || dist(ends[k], line.at(-1)) < 0.01);
        const side = key && this.curveAt(other, ends[key]);
        if (side) g.g2 = { ...g.g2, [key]: [-side.u[0], -side.u[1], ...side.k] };
      }
    },

    // Acrescenta restrições aos elementos escolhidos
    addConstraint(type, value) {
      const s = this.sketch;
      let loops = clone(s.loops);
      let constraints = clone(s.constraints);
      const chosen = type === "symmetric" ? this.symmetryOf(this.selectedSketch()) : [s.picked, s.extra].filter(Boolean);
      if (!chosen) return;
      const refs = chosen.map(({ loop, segment, point }) => (point !== undefined ? { loop, point } : whole(loops[loop]) ? { loop } : { loop, segment }));
      if (type === "smooth") refs.sort((a, b) => !!loops[a.loop].segments?.[a.segment]?.pts - !!loops[b.loop].segments?.[b.segment]?.pts); // a spline se ajusta
      if (type === "coincident" || type === "midpoint") refs.sort((a, b) => (b.point !== undefined) - (a.point !== undefined)); // o ponto vem primeiro
      for (const { loop } of refs) {
        if (loops[loop].type !== "rect") continue;
        loops[loop] = asPath(loops[loop]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((t, segment) => ({ type: t, refs: [{ loop, segment }] })));
      }
      const single = ["horizontal", "vertical", "length", "radius", "depth", "fixed"].includes(type);
      const used = single ? refs.slice(0, 1) : refs.slice(0, type === "symmetric" ? 3 : 2);
      // A mesma restrição no mesmo lugar é substituída; horizontal e vertical se excluem
      const replaces = (c) => c.refs.length === used.length && c.refs.every((r) => used.some((u) => sameRef(u, r)))
        && (c.type === type || (["horizontal", "vertical"].includes(type) && ["horizontal", "vertical"].includes(c.type)));
      const dim = constraints.find((c) => c.type === type && replaces(c))?.dim; // a cota continua onde está
      constraints = constraints.filter((c) => !replaces(c));
      const added = { type, refs: used, ...(dim && { dim }) };
      if (type === "length" || type === "radius" || type === "depth") {
        added.value = value ?? this.measure(loops, used[0], type);
        if (!(added.value > 0)) return;
      }
      constraints.push(added);
      // Na cota de comprimento o começo do lado fica onde está (se der); senão o desenho se ajusta livre
      const pinned = type === "length" ? `p${used[0].loop}_${used[0].segment}`
        : type === "depth" ? [used[0].segment, (used[0].segment + 1) % (loops[used[0].loop].segments.length + (loops[used[0].loop].open ? 1 : 0))].map((n) => `p${used[0].loop}_${n}`) : undefined;
      this.commit(loops, constraints, { pinned, loose: true });
      this.renderSketchBar();
      this.drawSketch();
    },

    measure(loops, ref, type) {
      const loop = loops[ref.loop];
      if (loop.type === "circle") return loop.r;
      const n = ref.segment;
      const from = n ? loop.segments[n - 1].to : loop.start, segment = loop.segments[n];
      if (type === "length") return round(dist(from, segment.to));
      const line = this.outline({ from, ...segment });
      if (type === "depth") return round(dist(line[16], [(from[0] + segment.to[0]) / 2, (from[1] + segment.to[1]) / 2]));
      // raio do arco: distância do centro (equidistante de três pontos) a um deles
      const [a, b, c] = [line[0], line[16], line[32]];
      const [ab, bc, ca] = [dist(a, b), dist(b, c), dist(c, a)];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      return area ? round((ab * bc * ca) / (4 * area)) : 0;
    },

    removeConstraint(index) {
      const s = this.sketch;
      this.keep();
      const [gone] = s.constraints.splice(index, 1);
      // Sem a suavidade, a spline volta à forma dela (as que restarem são refeitas no desenho)
      if (gone?.type === "smooth") delete s.loops[gone.refs[1].loop]?.segments?.[gone.refs[1].segment]?.g2;
      this.renderSketchBar();
      this.drawSketch();
    },

    undoSketch() {
      const s = this.sketch;
      if (s.draft) {
        s.draft = null;
      } else if (s.history.length) [s.loops, s.constraints] = JSON.parse(s.history.pop());
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    // Comprimento travado, igualdade e profundidade deixam de valer num lado que mudou de tamanho
    loosen(constraints, loop, segment) {
      return constraints.filter((c) => !(["length", "equal", "depth"].includes(c.type) && c.refs.some((r) => r.loop === loop && r.segment === segment)));
    },

    /* ---------------- cotas e apagar ---------------- */
    setSketchDim(dim, value) {
      const s = this.sketch;
      const found = s.picked;
      if (!found || !Number.isFinite(value)) return;
      // Comprimento e raio digitados ficam amarrados (cota)
      if (dim === "len" || (dim === "r" && value > 0)) {
        if (value > 0) this.addConstraint(dim === "len" ? "length" : "radius", value);
        return;
      }
      const loops = clone(s.loops);
      const loop = loops[found.loop];
      let pinned;
      if (dim === "px" || dim === "py") {
        const n = found.point;
        const node = n ? loop.segments[n - 1].to : loop.start;
        const next = [...node];
        next[dim === "px" ? 0 : 1] = value;
        if (n) loop.segments[n - 1].to = next;
        else { loop.start = next; if (!loop.open) loop.segments.at(-1).to = next; }
        pinned = `p${found.loop}_${n}`;
      } else {
        if (["w", "h", "rx", "ry"].includes(dim) && value <= 0) return;
        loop[dim] = value;
        if (loop.type === "circle") pinned = `o${found.loop}`;
      }
      if (this.commit(loops, s.constraints, { pinned })) this.joinEnds();
      this.renderSketchBar();
      this.drawSketch();
    },

    // Clique no comprimento escrito sobre o lado: digita o novo valor ali mesmo
    editLength(ref, x, y) {
      const s = this.sketch;
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const loop = s.loops[ref.loop];
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", "Comprimento em mm");
      input.value = String(round(this.lengthOf(loop, ref.segment))).replace(".", ",");
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const value = num(input.value);
        input.remove();
        if (!apply || this.sketch !== s || !(value > 0) || value === round(this.lengthOf(loop, ref.segment))) return;
        s.picked = ref;
        if (loop.type === "rect") this.setSketchDim(ref.segment % 2 ? "h" : "w", value);
        else this.setSketchDim("len", value);
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // Retângulo: ↑ passa para a largura e ↓ para a altura, guardando o que foi escrito
          const four = loop.type === "rect" || (!loop.open && loop.segments.length === 4 && !loop.segments.some((g) => g.via || g.pts));
          const odd = e.key === "ArrowDown" ? 1 : 0;
          if (!four) return;
          e.preventDefault();
          if (ref.segment % 2 === odd) return input.select();
          finish(true);
          const other = { loop: ref.loop, segment: odd };
          const [a, b] = this.sideOf(other).map((p) => this.view.planeScreen(s.plane, p));
          s.picked = other;
          this.drawSketch();
          this.editLength(other, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
      });
      input.addEventListener("blur", () => finish(true));
      this.view.el.appendChild(input);
      input.focus();
      input.select();
    },

    lengthOf(loop, segment) {
      if (loop.type === "rect") return segment % 2 ? loop.h : loop.w;
      return dist(segment ? loop.segments[segment - 1].to : loop.start, loop.segments[segment].to);
    },

    // Pontos do lado apontado (ou do círculo inteiro)
    // Contorno deslocado (usado pela cota de distância)
    shiftLoop(loop, du, dv) {
      return shifted(loop, du, dv);
    },

    sideOf(ref) {
      const loop = this.sketch.loops[ref?.loop];
      if (!loop) return null;
      if (whole(loop)) return this.outline(loop);
      if (ref.segment === undefined) return null;
      if (loop.type === "rect") return this.outline(loop).slice(ref.segment, ref.segment + 2);
      const g = loop.segments[ref.segment];
      if (!g) return null;
      const from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
      return g.via || g.pts ? this.outline({ from, ...g }) : [from, g.to];
    },
  });
})();
