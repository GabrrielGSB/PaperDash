// Edição do esboço: aparar, estender, quebrar, deslocar, espelhar, repetir e arredondar cantos.
// Completa o window.Model3DStudio.
(() => {
  const { clone, round, num, dist, sameRef, asPath, lone, cornerCut, whole, ellipsePoints, chainOf, rebuild } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    /* ---------------- aparar, estender, quebrar, deslocar e espelhar ---------------- */
    // Traço reto, arco ou círculo sob o ponteiro (elipses, splines e textos ficam de fora)
    pickCurve(e) {
      const s = this.sketch, raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw || !this.geo) return null;
      let best = null, range = 10;
      const offer = (curve, loop, segment) => {
        const { t } = this.geo.closest(curve, raw);
        const d = dist(this.view.planeScreen(s.plane, this.geo.pointAt(curve, t)), [e.clientX, e.clientY]);
        if (d < range) { range = d; best = { curve, loop, segment, t }; }
      };
      s.loops.forEach((loop, i) => {
        if (loop.type === "circle") return offer(this.geo.circleCurve(loop), i);
        if (loop.type === "ellipse" || loop.word) return;
        const path = loop.type === "rect" ? asPath(loop) : loop;
        let from = path.start;
        path.segments.forEach((g, k) => {
          const curve = this.geo.curveOf(from, g);
          from = g.to;
          if (curve) offer(curve, i, k);
        });
      });
      return best;
    },

    // Todos os outros traços, contra os quais um deles é cortado ou estendido
    otherCurves(hit) {
      const out = [];
      const lines = (points) => points.forEach((p, k) => k && out.push({ a: points[k - 1], b: p }));
      this.sketch.loops.forEach((loop, i) => {
        if (loop.type === "circle") { if (i !== hit.loop) out.push(this.geo.circleCurve(loop)); return; }
        if (loop.type === "ellipse") return lines(ellipsePoints(loop, 180));
        const path = loop.type === "rect" ? asPath(loop) : loop;
        let from = path.start;
        path.segments.forEach((g, k) => {
          const start = from;
          from = g.to;
          if (i === hit.loop && k === hit.segment) return;
          const curve = this.geo.curveOf(start, g);
          if (curve) out.push(curve);
          else lines(splinePoints(start, g, 64));
        });
      });
      return out;
    },

    // Pedaço (em t) que o aparar apaga: entre os cruzamentos vizinhos do clique
    trimRange(hit) {
      const found = this.geo.cuts(hit.curve, this.otherCurves(hit));
      if (hit.curve.full) {
        if (found.length < 2) return [0, 1];
        const next = found.findIndex((t) => t > hit.t);
        if (next < 0) return [found.at(-1), found[0] + 1];
        return next ? [found[next - 1], found[next]] : [found.at(-1) - 1, found[0]];
      }
      return [[...found].reverse().find((t) => t < hit.t) ?? 0, found.find((t) => t > hit.t) ?? 1];
    },

    // Cópia do desenho em que o contorno é um caminho (retângulo vira quatro lados travados)
    editable(index) {
      const s = this.sketch, loops = clone(s.loops);
      let constraints = clone(s.constraints);
      if (loops[index].type === "rect") {
        loops[index] = asPath(loops[index]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
      }
      return { loops, constraints };
    },

    finishEdit(loops, constraints, join = true) {
      const s = this.sketch;
      Object.assign(s, { loops, constraints, draft: null, picked: null, extra: null, hover: null, multi: [] });
      if (join) this.joinEnds();
      this.renderSketchBar();
      this.drawSketch();
    },

    trim(hit) {
      const [lo, hi] = this.trimRange(hit);
      this.applyTrim([{ ...hit, lo, hi }]);
    },

    // Arrastando o aparar: os pedaços que o rastro cruza ficam marcados (em cinza) até soltar
    strokeTo(e) {
      const s = this.sketch, stroke = s.stroke;
      const from = stroke.points.at(-1), to = [e.clientX, e.clientY];
      if (dist(from, to) < 2 || !this.geo) return;
      stroke.points.push(to);
      if (dist(stroke.points[0], to) > 5) stroke.dragged = true;
      const crosses = (p, q) => {
        const u = [to[0] - from[0], to[1] - from[1]], v = [q[0] - p[0], q[1] - p[1]];
        const cross = u[0] * v[1] - u[1] * v[0];
        if (Math.abs(cross) < 1e-9) return null;
        const a = ((p[0] - from[0]) * v[1] - (p[1] - from[1]) * v[0]) / cross;
        const b = ((p[0] - from[0]) * u[1] - (p[1] - from[1]) * u[0]) / cross;
        return a >= 0 && a <= 1 && b >= 0 && b <= 1 ? b : null;
      };
      const scan = (curve, loop, segment) => {
        const points = Array.from({ length: 49 }, (_, i) => this.view.planeScreen(s.plane, this.geo.pointAt(curve, i / 48)));
        for (let i = 1; i < points.length; i++) {
          const along = crosses(points[i - 1], points[i]);
          if (along === null) continue;
          const hit = { curve, loop, segment, t: (i - 1 + along) / 48 };
          const [lo, hi] = this.trimRange(hit);
          stroke.pieces.set(`${loop}:${segment}:${Math.round(lo * 1e5)}`, { ...hit, lo, hi });
        }
      };
      s.loops.forEach((loop, i) => {
        if (loop.type === "circle") return scan(this.geo.circleCurve(loop), i);
        if (loop.type === "ellipse" || loop.word) return;
        let at = (loop.type === "rect" ? asPath(loop) : loop).start;
        (loop.type === "rect" ? asPath(loop) : loop).segments.forEach((g, k) => {
          const curve = this.geo.curveOf(at, g);
          at = g.to;
          if (curve) scan(curve, i, k);
        });
      });
    },

    // Apaga de uma vez os pedaços escolhidos; os cruzamentos são os do desenho antes do corte
    applyTrim(pieces) {
      const s = this.sketch;
      if (!pieces.length) return;
      this.keep();
      let loops = clone(s.loops), constraints = clone(s.constraints);
      const touched = new Set(pieces.map((p) => p.loop)), chains = [];
      // O que sobra de 0…1 depois de tirar os intervalos apagados
      const left = (gone) => {
        const kept = [];
        let at = 0;
        for (const [lo, hi] of [...gone].sort((a, b) => a[0] - b[0])) {
          if (lo > at + 0.0001) kept.push([at, lo]);
          at = Math.max(at, hi);
        }
        if (at < 0.9999) kept.push([at, 1]);
        return kept;
      };
      for (const index of touched) {
        const mine = pieces.filter((p) => p.loop === index);
        if (mine[0].curve.full) {
          const k = mine[0].curve;
          const gone = mine.map((p) => [((p.lo % 1) + 1) % 1, p.hi - p.lo]).sort((a, b) => a[0] - b[0]);
          gone.forEach(([lo, size], i) => {
            const from = lo + size, to = i + 1 < gone.length ? gone[i + 1][0] : gone[0][0] + 1;
            if (to - from > 0.0001 && to - from < 0.9999) chains.push({ start: this.geo.pointAt(k, from).map(round), segments: [this.geo.piece(k, from, to)] });
          });
          continue;
        }
        if (loops[index].type === "rect") {
          loops[index] = asPath(loops[index]);
          constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
        }
        const path = loops[index], chain = chainOf(path, index), own = [];
        let open = null;
        const add = (start, segment) => {
          if (!open) own.push((open = { start, segments: [] }));
          open.segments.push(segment);
        };
        let from = chain.start, firstKept = false, lastKept = false;
        chain.segments.forEach((g, segment) => {
          const gone = mine.filter((p) => p.segment === segment);
          const kept = gone.length ? left(gone.map((p) => [p.lo, p.hi])) : [[0, 1]];
          if (gone.length) constraints = this.loosen(constraints, index, segment);
          const whole_ = !gone.length, starts = kept[0]?.[0] === 0, ends = kept.at(-1)?.[1] === 1;
          if (segment === 0) firstKept = starts;
          if (segment === chain.segments.length - 1) lastKept = ends;
          if (!starts) open = null;
          kept.forEach(([lo, hi], n) => {
            if (whole_) return add(from, g);
            if (n) open = null;
            const curve = gone[0].curve;
            const part = { ...this.geo.piece(curve, lo, hi), ...(hi === 1 && { to: [...g.to] }), ...(!n && { src: g.src }) };
            add(lo ? this.geo.pointAt(curve, lo).map(round) : from, part);
          });
          if (!ends) open = null;
          from = g.to;
        });
        // Num contorno fechado, o que sobra no fim continua no começo
        if (!path.open && firstKept && lastKept && own.length > 1) {
          const last = own.pop();
          own[0] = { start: last.start, segments: [...last.segments, ...own[0].segments] };
        }
        chains.push(...own);
      }
      this.finishEdit(...rebuild(loops, constraints, touched, chains));
    },

    extend(hit) {
      const s = this.sketch, loop = s.loops[hit.loop];
      if (loop.type !== "path" || !loop.open) return showToast("Só dá para estender uma ponta solta.", "info");
      const free = [hit.segment === 0, hit.segment === loop.segments.length - 1]; // começo, fim
      let end = hit.t > 0.5 ? 1 : 0;
      if (!free[end]) end = 1 - end;
      if (!free[end]) return showToast("Só dá para estender uma ponta solta.", "info");
      const t = this.geo.extension(hit.curve, this.otherCurves(hit), end);
      if (t === null) return showToast("Não há traço no caminho para essa ponta alcançar.", "info");
      this.keep();
      const loops = clone(s.loops), path = loops[hit.loop], g = path.segments[hit.segment];
      const moved = this.geo.piece(hit.curve, end ? 0 : t, end ? t : 1);
      if (moved.via) g.via = moved.via;
      if (end) g.to = moved.to;
      else path.start = this.geo.pointAt(hit.curve, t).map(round);
      this.finishEdit(loops, this.loosen(clone(s.constraints), hit.loop, hit.segment));
    },

    split(hit, e) {
      const s = this.sketch, { curve: k, loop: index, segment } = hit;
      // Perto de um cruzamento, a divisão vai exatamente nele
      const near = this.geo.cuts(k, this.otherCurves(hit))
        .find((t) => dist(this.view.planeScreen(s.plane, this.geo.pointAt(k, t)), [e.clientX, e.clientY]) < 12);
      const t = near ?? hit.t;
      if (k.full) {
        this.keep();
        const chain = { start: this.geo.pointAt(k, t).map(round), segments: [this.geo.piece(k, t, t + 0.5), this.geo.piece(k, t + 0.5, t + 1)] };
        chain.segments[1].to = [...chain.start];
        return this.finishEdit(...rebuild(s.loops, s.constraints, new Set([index]), [chain]), false);
      }
      if (t < 0.001 || t > 0.999) return showToast("Aí já é a ponta do traço.", "info");
      this.keep();
      let { loops, constraints } = this.editable(index);
      constraints = this.loosen(constraints, index, segment);
      for (const c of constraints) for (const r of c.refs) { if (r.loop === index && r.segment > segment) r.segment++; if (r.loop === index && r.point > segment) r.point++; }
      const list = loops[index].segments, old = list[segment];
      list.splice(segment, 1, this.geo.piece(k, 0, t), { ...this.geo.piece(k, t, 1), to: [...old.to] });
      this.finishEdit(loops, constraints, false);
    },

    // Distância do deslocamento, com o lado dado pelo ponteiro
    offsetSize(draft, pointer, typed) {
      const raw = this.geo.offsetDistance(this.sketch.loops[draft.loop], pointer);
      const step = this.snap;
      const size = typed || (step ? Math.round(Math.abs(raw) / step) * step : Math.abs(raw));
      return round(size * (Math.sign(raw) || 1));
    },

    applyOffset(draft, size) {
      const copy = size && this.geo.offsetLoop(this.sketch.loops[draft.loop], size);
      if (!copy) return showToast("Essa distância não cabe neste contorno.", "info");
      this.addLoop(copy);
    },

    // Reta que serve de espelho: um lado reto do desenho ou um dos eixos
    pickMirrorAxis(e) {
      const s = this.sketch, hit = this.pickCurve(e);
      if (hit && !hit.curve.c) return { a: hit.curve.a, b: hit.curve.b, ref: { loop: hit.loop, segment: hit.segment } };
      const raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw) return null;
      for (const [a, b, foot] of [[[0, 0], [1, 0], [raw[0], 0]], [[0, 0], [0, 1], [0, raw[1]]]]) {
        if (dist(this.view.planeScreen(s.plane, foot), [e.clientX, e.clientY]) < 10) return { a, b };
      }
      return null;
    },

    mirrorRefs(refs, { a, b }) {
      const s = this.sketch;
      this.setSketchSelection(refs);
      const copy = this.copySketch();
      if (!copy) return;
      this.keep();
      s.loops = [...s.loops, ...copy.sketch.loops.map((l) => this.geo.mirrored(l, a, b))];
      this.finishEdit(s.loops, s.constraints);
    },

    // Padrão: o que foi escolhido vira o molde; os valores ficam num quadro, com as cópias tracejadas
    startPattern(refs) {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      this.setSketchSelection(refs);
      const base = this.copySketch()?.sketch.loops;
      if (!base?.length) return;
      const points = base.flatMap((l) => this.outline(l));
      const size = (k) => Math.ceil(Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]))) + 5;
      const circular = s.tool === "patterncircle";
      const draft = (s.draft = { type: "pattern", circular, base, center: [0, 0] });
      const fields = circular ? [["count", "Quantidade", 6], ["angle", "Ângulo (°)", 360]]
        : [["cols", "Colunas", 3], ["dx", "Espaço X (mm)", size(0)], ["rows", "Linhas", 1], ["dy", "Espaço Y (mm)", size(1)]];
      const box = document.createElement("div");
      box.className = "m3d-typed m3d-pattern";
      box.innerHTML = `${fields.map(([name, label, value]) => `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" name="${name}" value="${value}"></label>`).join("")}
        <button type="button" class="m3d-btn">Criar (Enter)</button>`;
      box.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") this.applyPattern();
        else if (e.key === "Escape") { s.draft = null; this.drawSketch(); }
        else return;
        e.preventDefault();
      });
      box.addEventListener("input", () => this.drawSketch());
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      box.querySelector("button").addEventListener("click", () => this.applyPattern());
      s.patternBox?.remove();
      s.patternBox = box;
      s.patternDraft = draft;
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      box.querySelector("input").select();
      this.drawSketch();
    },

    // As cópias que os valores do quadro pedem (sem o molde)
    patternCopies() {
      const s = this.sketch, d = s.draft;
      const value = (name) => num(s.patternBox.querySelector(`[name="${name}"]`).value) || 0;
      const count = (name, max) => Math.max(1, Math.min(max, Math.round(value(name))));
      if (d.circular) {
        const n = count("count", 100), total = Math.max(-360, Math.min(360, value("angle")));
        // Na volta completa a última não pode cair sobre a primeira
        const step = Math.abs(total) === 360 ? total / n : total / (n - 1 || 1);
        return Array.from({ length: step ? n - 1 : 0 }, (_, k) => d.base.map((l) => this.geo.rotated(l, d.center, step * (k + 1)))).flat();
      }
      const cols = count("cols", 40), rows = count("rows", 40), dx = value("dx"), dy = value("dy");
      const out = [];
      for (let j = 0; j < (dy ? rows : 1); j++) {
        for (let i = 0; i < (dx ? cols : 1); i++) if (i || j) out.push(...d.base.map((l) => this.geo.moved(l, i * dx, j * dy)));
      }
      return out;
    },

    applyPattern() {
      const s = this.sketch;
      if (s.draft?.type !== "pattern") return;
      const copies = this.patternCopies();
      if (!copies.length) return showToast("Esses valores não criam nenhuma cópia.", "info");
      this.keep();
      this.setSketchTool("select");
      this.finishEdit([...s.loops, ...copies], s.constraints);
    },

    editClick(e, p) {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      if (!e) return;
      if (s.tool === "offset") {
        if (s.draft) return this.applyOffset(s.draft, this.offsetSize(s.draft, p));
        const found = this.pickSketch(e), loop = found && s.loops[found.loop];
        if (!loop) return showToast("Clique num contorno.", "info");
        if (loop.type === "ellipse" || loop.word || !loop.type || loop.segments?.some((g) => g.pts) || lone(loop)) return showToast("Elipses, splines, pontos e textos ainda não têm cópia paralela.", "info");
        s.draft = { type: "offset", loop: found.loop };
        return this.drawSketch();
      }
      if (s.tool === "mirror") {
        if (s.draft) {
          const found = this.pickSketch(e);
          if (!found) return;
          const loop = s.loops[found.loop];
          const refs = whole(loop) ? [{ loop: found.loop }] : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: found.loop, segment }));
          const axis = s.draft;
          this.mirrorRefs(refs, axis);
          s.draft = axis;
          return this.drawSketch();
        }
        const axis = this.pickMirrorAxis(e);
        if (!axis) return showToast("Clique numa linha reta ou num eixo.", "info");
        const chosen = (s.toMirror || []).filter((r) => !(axis.ref && sameRef(r, axis.ref)));
        if (!chosen.length) {
          s.draft = { type: "mirror", a: axis.a, b: axis.b };
          showToast("Agora clique nos contornos a espelhar.", "info");
          return this.drawSketch();
        }
        this.setSketchTool("select");
        return this.mirrorRefs(chosen, axis);
      }
      if (s.tool === "pattern" || s.tool === "patterncircle") {
        if (s.draft) {
          if (!s.draft.circular) return;
          s.draft.center = p.map(round);
          return this.drawSketch();
        }
        const found = this.pickSketch(e), loop = found && s.loops[found.loop];
        if (!loop) return showToast("Clique num contorno.", "info");
        return this.startPattern(whole(loop) ? [{ loop: found.loop }] : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: found.loop, segment })));
      }
      const hit = this.pickCurve(e);
      if (!hit) return showToast("Clique numa linha, arco ou círculo.", "info");
      if (s.tool === "trim") this.trim(hit);
      else if (s.tool === "extend") this.extend(hit);
      else this.split(hit, e);
    },

    // Canto sob o ponteiro onde duas retas se encontram, pronto para receber filete ou chanfro
    pickCorner(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 12;
      s.loops.forEach((loop, index) => {
        if (loop.type !== "rect" && (loop.type !== "path" || loop.word)) return;
        const path = loop.type === "rect" ? asPath(loop) : loop;
        const count = path.segments.length;
        const nodes = [path.start, ...path.segments.map((g) => g.to)];
        for (let node = path.open ? 1 : 0; node < count; node++) {
          const before = node ? node - 1 : count - 1;
          const g = path.segments[before], next = path.segments[node];
          if (g.via || g.pts || next.via || next.pts) continue;
          const p = nodes[node], a = nodes[before], b = nodes[node + 1];
          const d = dist(this.view.planeScreen(s.plane, p), at);
          const la = dist(p, a), lb = dist(p, b);
          if (d >= range || la < 0.001 || lb < 0.001) continue;
          const u = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], v = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
          const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
          if (half < 0.01 || half > Math.PI / 2 - 0.01) continue; // lados alinhados não têm canto
          range = d;
          best = { type: s.tool, loop: index, node, p: [...p], u, v, half, max: Math.min(la, lb) };
        }
      });
      return best;
    },

    // Raio (ou distância) que o ponteiro está pedindo: os lados passam a terminar na distância dele ao canto
    cornerSize(draft, pointer) {
      const step = this.snap;
      const t = Math.min(dist(draft.p, pointer), draft.max - 0.002);
      let size = draft.type === "fillet" ? t * Math.tan(draft.half) : t;
      if (step && size > step) size = Math.floor(size / step) * step;
      return round(size);
    },

    applyCorner(draft, size, typed) {
      const s = this.sketch;
      const cut = cornerCut(draft, size);
      if (!cut) return showToast("Grande demais para este canto.", "info");
      this.keep();
      const loops = clone(s.loops);
      let constraints = clone(s.constraints);
      const { loop: index, node } = draft;
      if (loops[index].type === "rect") {
        loops[index] = asPath(loops[index]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
      }
      const path = loops[index], count = path.segments.length;
      const before = node ? node - 1 : count - 1;
      // Os dois lados encurtam: comprimento travado e igualdade deixam de valer para eles
      constraints = constraints.filter((c) => !(["length", "equal"].includes(c.type) && c.refs.some((r) => r.loop === index && (r.segment === before || r.segment === node))));
      const piece = { to: cut.to, ...(cut.via && { via: cut.via }) };
      let added;
      constraints = constraints.filter((c) => !c.refs.some((r) => r.loop === index && r.point === node)); // o canto deixa de existir
      if (node) {
        for (const c of constraints) for (const r of c.refs) { if (r.loop === index && r.segment >= node) r.segment++; if (r.loop === index && r.point > node) r.point++; }
        path.segments[node - 1].to = cut.from;
        path.segments.splice(node, 0, piece);
        added = node;
      } else {
        // Canto no começo do contorno: o trecho novo entra no fim, sem renumerar os lados
        path.segments[count - 1].to = cut.from;
        path.start = [...cut.to];
        path.segments.push(piece);
        added = count;
      }
      if (cut.via) {
        const total = path.segments.length;
        const tie = [(added - 1 + total) % total, (added + 1) % total].map((segment) => ({ type: "tangent", refs: [{ loop: index, segment }, { loop: index, segment: added }] }));
        // Raio digitado fica cotado, como o do círculo
        if (typed) tie.push({ type: "radius", refs: [{ loop: index, segment: added }], value: round(size) });
        const tied = [...constraints, ...tie];
        if (this.solver?.(loops, tied)) constraints = tied; // em conflito, o filete entra sem as amarras
      }
      Object.assign(s, { loops, constraints, draft: null, picked: null, extra: null, multi: [] });
      this.renderSketchBar();
    },
  });
})();
