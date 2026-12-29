/* Desenho técnico da Lousa: usa o mesmo motor do esboço da Modelagem 3D (js/modulos/model3d/esboco/sketch.js e dimensions.js), com as mesmas
   ferramentas, restrições e cotas. Cada contorno é um elemento comum em board.cadShapes:
     { id, cadKind: "sketch", loop, colorId, width, dashed, rules, dims }
   loop: o contorno como o esboço o guarda (eixo Y para cima; na Lousa ele aponta para baixo, por isso o sinal trocado).
   rules: as restrições cujo primeiro elemento é este; em refs, `item` é o id do outro desenho (sem ele, é este mesmo).
   dims: o desenho pronto das cotas, a partir do primeiro ponto, para aparecerem sem carregar o motor. */
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const r3 = (v) => Math.round(v * 1000) / 1000 || 0;
  const flip = ([u, v]) => [u, -v || 0];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const num = (v) => Number(v) || 0;
  const f2 = (v) => +num(v).toFixed(2);
  const nodesOf = (loop) => [loop.start, ...loop.segments.map((g) => g.to)];
  const ellipseAt = ({ cx, cy, rx, ry, angle }, t) => {
    const a = (num(angle) * Math.PI) / 180;
    return [cx + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a), cy + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a)];
  };
  const corners = (l) => [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]];
  // Pontos em que o contorno pode ser puxado, e o que fica no meio dele
  const mapLoop = (loop, f) => (loop.type === "path" ? {
    ...loop, start: f(loop.start), ...(loop.word && { word: { ...loop.word, at: f(loop.word.at) } }),
    segments: loop.segments.map((g) => ({ ...g, to: f(g.to), ...(g.via && { via: f(g.via) }), ...(g.pts && { pts: g.pts.map(f) }), ...(g.g2 && { g2: globalThis.mapG2(g.g2, f) }) })),
  } : loop);
  // Restrições que só falam de direção ou tamanho: continuam valendo se um dos desenhos andar sozinho
  const FREE = ["horizontal", "vertical", "parallel", "perpendicular", "equal", "length", "radius", "angle", "rx", "ry", "depth"];

  Object.assign(BoardEditor, {
    /* ---------- o contorno de cada elemento ---------- */
    // Serve também para os desenhos antigos (linha, retângulo, círculo…); a cota antiga não é um contorno
    cadLoop(item) {
      const P = (x, y) => [r3(num(x)), r3(-num(y))];
      const path = (points, closed) => ({ type: "path", ...(!closed && { open: true }), start: points[0], segments: [...points.slice(1), ...(closed ? [[...points[0]]] : [])].map((to) => ({ to })) });
      switch (item?.cadKind) {
        case "sketch": return item.loop;
        case "line": return path([P(item.x1, item.y1), P(item.x2, item.y2)]);
        case "rect": return { type: "rect", x: r3(num(item.x)), y: r3(-num(item.y) - num(item.h)), w: r3(num(item.w)), h: r3(num(item.h)) };
        case "circle": return { type: "circle", cx: r3(num(item.cx)), cy: r3(-num(item.cy)), r: r3(num(item.r)) };
        case "arc": {
          const samples = this.sampleCadArcPoints(item, 2);
          return { type: "path", open: true, start: P(item.x1, item.y1), segments: [{ to: P(item.x2, item.y2), ...(samples.length > 2 && { via: P(...samples[1]) }) }] };
        }
        case "polyline":
        case "polygon": {
          const points = (item.points?.length ? item.points : this.computeRegularPolygonPoints(num(item.cx), num(item.cy), item.r, item.sides, item.rotation)).map((p) => P(...p));
          return points.length ? path(points, item.cadKind === "polygon" || !!item.closed) : null;
        }
      }
      return null;
    },

    // Guarda o contorno novo; um desenho antigo passa para o formato novo ao ser mudado
    setCadLoop(item, loop) {
      if (item.cadKind !== "sketch") {
        for (const key of ["x", "y", "w", "h", "x1", "y1", "x2", "y2", "xm", "ym", "cx", "cy", "r", "points", "closed", "sides", "rotation", "sweep", "largeArc", "startAngle", "endAngle", "collinear", "angle"]) delete item[key];
        item.cadKind = "sketch";
      }
      item.loop = loop;
    },

    // Pontos do contorno na Lousa (curvas viram várias retas)
    cadLoopPoints(loop) {
      if (!loop) return [];
      if (loop.type === "rect") return [...corners(loop), corners(loop)[0]].map(flip);
      if (loop.type === "circle" || loop.type === "ellipse") {
        const e = loop.type === "circle" ? { ...loop, rx: loop.r, ry: loop.r, angle: 0 } : loop;
        return Array.from({ length: 65 }, (_, i) => flip(ellipseAt(e, (i / 32) * Math.PI)));
      }
      const out = [flip(loop.start)];
      let from = loop.start;
      for (const g of loop.segments) {
        if (g.pts) out.push(...globalThis.splinePoints(from, g, 12).slice(1).map(flip));
        else if (g.via) {
          const [a, m, b] = [from, g.via, g.to].map(flip);
          out.push(...this.sampleCadArcPoints({ x1: a[0], y1: a[1], xm: m[0], ym: m[1], x2: b[0], y2: b[1] }, 32).slice(1));
        } else out.push(flip(g.to));
        from = g.to;
      }
      return out;
    },

    cadLoopPath(loop) {
      const at = (p) => flip(p).map(f2).join(" ");
      let d = `M${at(loop.start)}`, from = loop.start;
      for (const g of loop.segments) {
        if (g.pts) d += globalThis.splineBeziers(from, g).map((c) => `C${c.map(at).join(" ")}`).join("");
        else if (g.via) {
          const arc = this.computeArcFrom3Points(flip(from), flip(g.via), flip(g.to));
          d += arc.collinear ? `L${at(g.to)}` : `A${arc.r} ${arc.r} 0 ${arc.largeArc} ${arc.sweep} ${at(g.to)}`;
        } else d += `L${at(g.to)}`;
        from = g.to;
      }
      return loop.open ? d : `${d}Z`;
    },

    cadLoopAnchor(loop) {
      return flip(loop.type === "path" ? loop.start : loop.type === "rect" ? [loop.x, loop.y] : [loop.cx, loop.cy]);
    },

    buildCadSketchMarkup(item, { forBoard, isSelected, hex, sw, veAttr }) {
      const loop = item.loop;
      if (!loop) return "";
      const dash = loop.centerline ? "16 4 3 4" : loop.construction ? "6 5" : item.dashed ? "7 5" : "";
      const lone = loop.type === "path" && !loop.segments.length;
      const shape = (attrs) => {
        if (lone) { const [x, y] = flip(loop.start).map(f2); return `<circle cx="${x}" cy="${y}" r="${f2(Math.max(2.5, sw))}" ${attrs}/>`; }
        if (loop.type === "rect") return `<rect x="${f2(loop.x)}" y="${f2(-loop.y - loop.h)}" width="${f2(Math.max(0.1, loop.w))}" height="${f2(Math.max(0.1, loop.h))}" ${attrs}/>`;
        if (loop.type === "circle") return `<circle cx="${f2(loop.cx)}" cy="${f2(-loop.cy)}" r="${f2(Math.max(0.1, loop.r))}" ${attrs}/>`;
        if (loop.type === "ellipse") return `<ellipse cx="${f2(loop.cx)}" cy="${f2(-loop.cy)}" rx="${f2(Math.max(0.1, loop.rx))}" ry="${f2(Math.max(0.1, loop.ry))}" transform="rotate(${f2(-num(loop.angle))} ${f2(loop.cx)} ${f2(-loop.cy)})" ${attrs}/>`;
        return `<path d="${this.cadLoopPath(loop)}" ${attrs}/>`;
      };
      const ends = 'stroke-linecap="round" stroke-linejoin="round"';
      const line = shape(`fill="${lone ? hex : "none"}" stroke="${hex}" stroke-width="${lone ? 0 : sw}" ${ends}${dash ? ` stroke-dasharray="${dash}"` : ""}${loop.construction && !loop.centerline ? ' stroke-opacity="0.7"' : ""}${veAttr}`);
      if (!forBoard) return line + this.cadDimsMarkup(item, hex);
      const hit = shape(`fill="none" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" ${ends}`);
      const halo = isSelected ? shape(`fill="none" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" ${ends} pointer-events="none"`) : "";
      // Com o desenho técnico aberto, as cotas são as do esboço, por cima
      return hit + halo + line + (this.cadSketchOpen ? "" : this.cadDimsMarkup(item, hex));
    },

    // Só números e texto saem do que foi guardado: uma lousa importada não consegue injetar nada aqui
    cadDimsMarkup(item, hex) {
      if (!Array.isArray(item.dims) || !item.dims.length || !item.loop) return "";
      const points = (list) => (list || []).map((p) => `${f2(p?.[0])},${f2(p?.[1])}`).join(" ");
      const html = item.dims.map((d) => {
        if (d.line) return `<polyline points="${points(d.line)}" fill="none" stroke="${hex}" stroke-width="${d.ext ? 1 : 1.2}"${d.ext ? ' stroke-opacity="0.6"' : ""}${d.dash ? ' stroke-dasharray="4 3"' : ""}/>`;
        if (d.arrow) return `<polygon points="${points(d.arrow)}" fill="${hex}"/>`;
        return `<text x="${f2(d.at?.[0])}" y="${f2(d.at?.[1])}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700" fill="${hex}" class="board-cad-cota">${escapeHtml(String(d.text ?? ""))}</text>`;
      }).join("");
      const [x, y] = this.cadLoopAnchor(item.loop);
      return `<g transform="translate(${f2(x)} ${f2(y)})" pointer-events="none">${html}</g>`;
    },

    translateCadLoop(item, dx, dy) {
      const loop = item.loop;
      if (!loop) return;
      if (loop.type === "path") item.loop = mapLoop(loop, ([u, v]) => [r3(u + dx), r3(v - dy)]);
      else if (loop.type === "rect") item.loop = { ...loop, x: r3(loop.x + dx), y: r3(loop.y - dy) };
      else item.loop = { ...loop, cx: r3(loop.cx + dx), cy: r3(loop.cy - dy) };
    },

    rotateCadLoop(item, cx, cy, deg) {
      const spin = (p) => { const [x, y] = flip(p); return flip(this.rotatePoint(x, y, cx, cy, deg)).map(r3); };
      const loop = item.loop;
      if (loop.type === "rect") {
        const [a, ...rest] = corners(loop).map(spin);
        item.loop = { type: "path", ...(loop.construction && { construction: true }), ...(loop.centerline && { centerline: true }), start: a, segments: [...rest, [...a]].map((to) => ({ to })) };
      } else if (loop.type === "path") item.loop = mapLoop(loop, spin);
      else {
        const [u, v] = spin([loop.cx, loop.cy]);
        item.loop = { ...loop, cx: u, cy: v, ...(loop.type === "ellipse" && { angle: r3(num(loop.angle) - deg) }) };
      }
      if (item.rules) item.rules = item.rules.filter((c) => !["horizontal", "vertical"].includes(c.type) && !c.axis);
      if (item.dims) {
        const turn = (p) => this.rotatePoint(p[0], p[1], 0, 0, deg);
        item.dims = item.dims.map((d) => ({ ...d, ...(d.line && { line: d.line.map(turn) }), ...(d.arrow && { arrow: d.arrow.map(turn) }), ...(d.at && { at: turn(d.at) }) }));
      }
    },

    // Pontos que atraem o ponteiro: pontas, meios e centros
    cadLoopSnaps(loop) {
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = [];
      const add = (kind, p) => out.push({ kind, p: flip(p) });
      if (loop.type === "rect") {
        const c = corners(loop);
        c.forEach((p, k) => { add("endpoint", p); add("midpoint", mid(p, c[(k + 1) % 4])); });
        add("center", mid(c[0], c[2]));
      } else if (loop.type !== "path") {
        add("center", [loop.cx, loop.cy]);
        const e = loop.type === "circle" ? { ...loop, rx: loop.r, ry: loop.r, angle: 0 } : loop;
        for (let k = 0; k < 4; k++) add("endpoint", ellipseAt(e, (k * Math.PI) / 2));
      } else {
        nodesOf(loop).forEach((p) => add("endpoint", p));
        loop.segments.forEach((g, k) => { if (!g.via && !g.pts) add("midpoint", mid(k ? loop.segments[k - 1].to : loop.start, g.to)); });
      }
      return out;
    },

    /* ---------- desenhos ligados ---------- */
    // Os que precisam andar junto: letras do mesmo texto e desenhos presos por uma restrição de posição
    linkedCadIds(ids, every = false) {
      const all = this.board?.cadShapes || [], byId = new Map(all.map((c) => [c.id, c])), links = new Map();
      const join = (a, b) => {
        if (a === b || !byId.has(a) || !byId.has(b)) return;
        for (const [x, y] of [[a, b], [b, a]]) links.set(x, (links.get(x) || new Set()).add(y));
      };
      const words = new Map();
      for (const c of all) {
        const word = c.loop?.word?.id;
        if (word) { if (words.has(word)) join(c.id, words.get(word)); words.set(word, c.id); }
        for (const rule of c.rules || []) {
          if (!every && FREE.includes(rule.type) && !rule.refs.some((r) => r.point !== undefined)) continue;
          for (const r of rule.refs) if (r.item) join(c.id, r.item);
        }
      }
      const out = new Set(ids);
      for (const id of out) links.get(id)?.forEach((other) => out.add(other));
      return out;
    },

    /* ---------- pontos para mudar um desenho selecionado ---------- */
    cadHandles(item) {
      if (item.cadKind === "dimension") return [["d1", [num(item.x1), num(item.y1)]], ["d2", [num(item.x2), num(item.y2)]]];
      const loop = this.cadLoop(item), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!loop || loop.word) return [];
      if (loop.type === "rect") {
        const c = corners(loop);
        return [...c.map((p, k) => [`m${k}`, flip(mid(p, c[(k + 1) % 4])), "soft"]), ...c.map((p, k) => [`c${k}`, flip(p)])];
      }
      if (loop.type !== "path") {
        const e = loop.type === "circle" ? { ...loop, rx: loop.r, ry: loop.r, angle: 0 } : loop;
        return [0, 1, 2, 3].map((k) => [`e${k}`, flip(ellipseAt(e, (k * Math.PI) / 2))]);
      }
      const nodes = nodesOf(loop);
      return [
        ...loop.segments.flatMap((g, k) => (g.via ? [[`v${k}`, flip(g.via), "soft"]] : (g.pts || []).map((p, j) => [`s${k}_${j}`, flip(p), "soft"]))),
        ...(loop.open ? nodes : nodes.slice(0, -1)).map((p, n) => [`n${n}`, flip(p)]),
      ];
    },

    cadHandlesMarkup() {
      const single = !this.cadSketchOpen && this.activeTool === "select" && this.getSingleSelected();
      const item = single?.kind === "cad" && this.findItem("cad", single.id);
      if (!item || this.isLocked(item)) return "";
      const it = this.interaction?.mode === "cad-handle" ? this.interaction : null;
      const label = it?.label ? `<text x="${f2(it.at[0] + 14)}" y="${f2(it.at[1] - 14)}" class="board-cad-measure" font-size="12" font-weight="700">${escapeHtml(it.label)}</text>` : "";
      return `<g id="board-cad-handles">${this.cadHandles(item).map(([h, p, soft]) =>
        `<circle data-cad-handle="${h}" data-cad-owner="${escapeHtml(item.id)}" cx="${f2(p[0])}" cy="${f2(p[1])}" r="${soft ? 5 : 6.5}" fill="${soft ? "#eff6ff" : "#ffffff"}" stroke="#2563eb" stroke-width="${soft ? 2 : 2.5}" style="cursor:move; pointer-events:all;"/>`).join("")}${label}</g>`;
    },

    // O contorno depois de levar um dos pontos até p (já no sentido do esboço)
    movedCadLoop(original, h, p) {
      const loop = clone(original), k = Number(h.slice(1).split("_")[0]), q = p.map(r3);
      if (h[0] === "c") {
        const [ox, oy] = corners(loop)[(k + 2) % 4];
        return { ...loop, x: r3(Math.min(ox, q[0])), y: r3(Math.min(oy, q[1])), w: r3(Math.max(1, Math.abs(q[0] - ox))), h: r3(Math.max(1, Math.abs(q[1] - oy))) };
      }
      if (h[0] === "m") {
        const side = k % 2 ? 0 : 1, [pos, size] = side ? ["y", "h"] : ["x", "w"];
        const fixed = k === 0 || k === 3 ? loop[pos] + loop[size] : loop[pos];
        return { ...loop, [pos]: r3(Math.min(fixed, q[side])), [size]: r3(Math.max(1, Math.abs(q[side] - fixed))) };
      }
      if (h[0] === "e") {
        const c = [loop.cx, loop.cy];
        if (loop.type === "circle") return { ...loop, r: r3(Math.max(0.5, dist(c, q))) };
        const a = (num(loop.angle) * Math.PI) / 180 + (k % 2 ? Math.PI / 2 : 0);
        return { ...loop, [k % 2 ? "ry" : "rx"]: r3(Math.max(0.5, Math.abs((q[0] - c[0]) * Math.cos(a) + (q[1] - c[1]) * Math.sin(a)))) };
      }
      if (h[0] === "v") loop.segments[k].via = q;
      else if (h[0] === "s") loop.segments[k].pts[Number(h.split("_")[1])] = q;
      else if (k) loop.segments[k - 1].to = q;
      else {
        loop.start = q;
        if (!loop.open && loop.segments.length) loop.segments.at(-1).to = [...q];
      }
      return loop;
    },

    startCadHandle(e, el) {
      const item = this.findItem("cad", el.dataset.cadOwner);
      if (!item) return;
      e.stopPropagation();
      const ids = [...this.linkedCadIds([item.id], true)];
      const ruled = ids.some((id) => this.findItem("cad", id)?.rules?.length);
      if (ruled) CadSketch.ready().catch(() => showToast("As restrições do desenho não carregaram.", "error"));
      this.interaction = {
        mode: "cad-handle", pointerId: e.pointerId, id: item.id, handle: el.dataset.cadHandle, ids, ruled, saved: false,
        orig: new Map(ids.map((id) => [id, clone(this.findItem("cad", id))])),
      };
    },

    moveCadHandle(e) {
      const it = this.interaction, item = this.findItem("cad", it.id), orig = it.orig.get(it.id);
      if (!item || (it.ruled && !CadSketch.solverReady)) return;
      const raw = this.screenToWorld(e.clientX, e.clientY), h = it.handle;
      const near = !e.shiftKey && this.findCadSnapPoint(raw.x, raw.y, { excludeId: it.id, tolScreen: 10 });
      const old = this.cadLoop(orig);
      let p = near ? { x: near.x, y: near.y } : { x: this.snap(raw.x), y: this.snap(raw.y) };
      if (near && this.alignGuidesHtml) this.setAlignGuidesHtml("");
      if (!near) {
        // Pontas de reta são atraídas para 0° e 90° do ponto vizinho; as outras, para as linhas dos elementos
        const n = Number(h.slice(1)), nodes = old?.type === "path" ? nodesOf(old) : null;
        const neighbor = h[0] === "d" ? (h === "d1" ? [num(orig.x2), num(orig.y2)] : [num(orig.x1), num(orig.y1)])
          : h[0] === "n" && nodes && (n ? !old.segments[n - 1].via && !old.segments[n - 1].pts && nodes[n - 1] : old.segments[0] && !old.segments[0].via && !old.segments[0].pts && nodes[1]);
        const ref = neighbor ? (h[0] === "d" ? neighbor : flip(neighbor)) : [Infinity, Infinity];
        if (h[0] === "n" || h[0] === "c" || h[0] === "d") p = this.alignArrowEnd(it, p, { x: ref[0], y: ref[1] }, e.shiftKey || !Number.isFinite(ref[0]));
      }
      if (!it.saved) { this.pushHistory(); it.saved = true; }
      it.at = [p.x, p.y];
      if (h[0] === "d") {
        const k = h[1];
        item[`x${k}`] = this._cadRound(p.x);
        item[`y${k}`] = this._cadRound(p.y);
        return this.renderSvgLayer();
      }
      const loop = this.movedCadLoop(old, h, [p.x, -p.y]);
      if (it.ruled) CadSketch.solve(it, item, loop, h);
      else this.setCadLoop(item, loop);
      it.label = this.cadMeasure(this.cadLoop(item), h);
      this.renderSvgLayer();
      this.positionContextBar();
    },

    endCadHandle(it) {
      this.setAlignGuidesHtml("");
      if (!it.saved) return;
      if (it.ruled) CadSketch.refreshDims(it.ids);
      this.scheduleSave();
      this.renderSvgLayer();
    },

    // A medida que está mudando, junto do ponteiro
    cadMeasure(loop, h) {
      const text = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
      if (loop.type === "circle") return `R ${text(loop.r)} mm`;
      if (loop.type === "ellipse") return `${text(loop.rx)} × ${text(loop.ry)} mm`;
      if (loop.type === "rect") return `${text(loop.w)} × ${text(loop.h)} mm`;
      const k = Number(h.slice(1)) - 1, g = h[0] === "n" && loop.segments[Math.max(0, k)];
      return g && !g.via && !g.pts ? `${text(dist(k > 0 ? loop.segments[k - 1].to : loop.start, g.to))} mm` : "";
    },
  });

  /* ==================== as ferramentas do esboço por cima da Lousa ==================== */
  const B = BoardEditor;
  const CadSketch = {
    S: null,       // o estúdio do esboço, herdado do Model3DStudio
    layer: null,
    board: null,
    ids: [],       // elemento de cada contorno, na ordem do esboço
    seen: [],      // como cada contorno estava na última sincronização
    solverReady: false,

    /* ---------- carregar o motor ---------- */
    engine() {
      return (this._engine ||= (async () => {
        // Na mesma ordem do modulo.json da Modelagem 3D; o que já veio de lá não é carregado de novo
        for (const src of [
          "./js/modulos/model3d/model3d-studio.js",
          "./js/modulos/model3d/studio-engine.js",
          "./js/modulos/model3d/studio-models.js",
          "./js/modulos/model3d/studio-screen.js",
          "./js/modulos/model3d/studio-radial.js",
          "./js/modulos/model3d/studio-windows.js",
          "./js/modulos/model3d/studio-events.js",
          "./js/modulos/model3d/esboco/sketch-geometry.js",
          "./js/modulos/model3d/esboco/sketch.js",
          "./js/modulos/model3d/esboco/sketch-snap.js",
          "./js/modulos/model3d/esboco/sketch-constraints.js",
          "./js/modulos/model3d/esboco/sketch-draw.js",
          "./js/modulos/model3d/esboco/sketch-typed.js",
          "./js/modulos/model3d/esboco/sketch-trim.js",
          "./js/modulos/model3d/esboco/sketch-project.js",
          "./js/modulos/model3d/esboco/sketch-render.js",
          "./js/modulos/model3d/esboco/sketch-solid.js",
          "./js/modulos/model3d/esboco/dimensions.js",
          "./js/modulos/model3d/esboco/sketch-text.js",
        ]) await loadScriptOnce(src);
        this.S = this.studio(window.Model3DStudio);
      })().catch((e) => { this._engine = null; throw e; }));
    },

    // Motor e solucionador, para mudar um desenho com restrições sem abrir as ferramentas
    ready() {
      return (this._ready ||= this.engine().then(() => import("../../model3d/esboco/constraints.js")).then(async (m) => {
        const gcs = await m.loadSolver();
        this.S.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.solverReady = true;
      }).catch((e) => { this._ready = null; throw e; }));
    },

    studio(M) {
      const S = Object.create(M);
      let rect = null;
      // A posição da Lousa na tela é lida uma vez por evento, e não uma por ponto
      const box = () => {
        if (!rect) { rect = document.getElementById("board-viewport").getBoundingClientRect(); queueMicrotask(() => { rect = null; }); }
        return rect;
      };
      Object.defineProperties(S, {
        snap: { get: () => (B.snapEnabled ? B.SNAP_STEP : 1), set() {} },
        model: { get: () => ({ features: [], variables: (B.board.cadVariables ||= []) }), set() {} },
      });
      return Object.assign(S, {
        flat: true, hostTab: "lousa", sketch: null, planePick: null, tool: null, selection: [], childPath: null, elementMarked: false,
        cancelExtrude: null, cancelRevolve: null, cancelOperation: null, paramsWin: null, windows: {}, polygonSides: B.cadPolygonSides || 6,
        root: { isConnected: true, querySelector: (sel) => (sel === ".m3d-stage" ? CadSketch.layer : null) },
        view: {
          planeLocal: (_, x, y) => { const { panX, panY, zoom } = B.board.viewport, r = box(); return [(x - r.left - panX) / zoom, -(y - r.top - panY) / zoom]; },
          planeScreen: (_, [u, v]) => { const { panX, panY, zoom } = B.board.viewport, r = box(); return [u * zoom + panX + r.left, -v * zoom + panY + r.top]; },
          setFrameHook(fn) { this.hook = fn; },
          lookAtPlane() {}, setMarks() {}, elementAt: () => null,
        },
        setTool() {}, refresh() {}, showHint() {}, renderParameters() {}, partRef: () => null,
        mountCutButton() {}, mountImportButton() {}, projectSketch() {}, intersectSketch() {},
        definition: () => null, // é só um desenho: não conta graus de liberdade
        save() { B.scheduleSave(); },
        radialInner: (path) => `<svg class="w-5 h-5 pointer-events-none" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`,
        openSketchMenu(x, y) { B.openRadialMenuAt(x, y, "cad"); },
        closeRadial(instant) {
          if (B.radialOpened) { B.closeRadialMenu(); return true; }
          return M.closeRadial.call(this, instant);
        },
        saveSketch() { B.setTool("select"); },
        cancelSketch() { B.setTool("select"); },
        askLeaveSketch() { B.setTool("select"); },
        setPolygonSides(n) {
          M.setPolygonSides.call(this, n);
          B.cadPolygonSides = this.polygonSides;
        },
        setSketchTool(tool) {
          M.setSketchTool.call(this, tool);
          B.activeTool = `cad:${this.sketch.tool}`;
          B.updateToolbarUI();
        },
        renderSketchBar() {
          if (!this.sketch?.bar) return;
          M.renderSketchBar.call(this);
          this.sketch.bar.firstElementChild.innerHTML = '<button type="button" class="m3d-btn primary" data-do="save" title="Enter ou Esc também concluem">Concluir desenho</button>';
        },
        // Desfazer é o da Lousa; vários guardados no mesmo instante são um passo só
        keep() {
          M.keep.call(this);
          if (CadSketch.kept) return;
          CadSketch.kept = true;
          queueMicrotask(() => { CadSketch.kept = false; });
          B.pushHistory();
        },
        undoSketch() {
          if (this.sketch.draft) { this.sketch.draft = null; return this.drawSketch(); }
          B.undo();
        },
        redoSketch() { B.redo(); },
        // Os elementos comuns da Lousa também atraem o ponteiro
        snapTargets() {
          const out = M.snapTargets.call(this), add = (kind, x, y) => out.push({ kind, p: [r3(x), r3(-y)] });
          for (const n of B.board.nodes) {
            const c = B.getNodeCorners(n), at = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            c.forEach((p, k) => { add("mid", ...at(p, c[(k + 1) % 4])); add("quadrant", ...p); });
            add("center", ...at(c[0], c[2]));
          }
          for (const a of B.board.arrows) { add("quadrant", a.x1, a.y1); add("quadrant", a.x2, a.y2); }
          return out;
        },
        drawSketch() {
          M.drawSketch.call(this);
          if (this === S && this.sketch?.layer) CadSketch.push();
        },
      });
    },

    /* ---------- abrir e fechar ---------- */
    // Chamada sempre que a ferramenta muda ou a Lousa é redesenhada
    sync() {
      const vp = document.getElementById("board-viewport");
      if (!vp || !B.board || !B.isCadTool(B.activeTool) || APP.activeTab !== "lousa") return this.leave();
      const tool = B.activeTool.slice(4);
      if (this.S?.sketch && this.layer?.isConnected && this.board === B.board) {
        if (this.S.sketch.tool !== tool) this.S.setSketchTool(tool);
        return;
      }
      if (this.S) return this.enter(tool);
      if (this.opening) return;
      this.opening = true;
      this.engine().then(() => { this.opening = false; this.sync(); }, (e) => {
        this.opening = false;
        console.error(e);
        B.setTool("select");
        showToast("As ferramentas de desenho não carregaram.", "error");
      });
    },

    enter(tool) {
      this.leave();
      const vp = document.getElementById("board-viewport"), S = this.S, pick = this.pickOnOpen;
      this.pickOnOpen = null;
      const layer = this.layer = document.createElement("div");
      layer.id = "board-sketch";
      layer.className = "board-sketch";
      layer.innerHTML = "<canvas></canvas>";
      vp.insertBefore(layer, document.getElementById("board-context-bar"));
      S.view.el = layer;
      this.board = B.board;
      B.cadSketchOpen = true;
      B.editingNodeId = null;
      B.clearSelection();
      this.bindView(layer);
      const data = this.read();
      this.ids = data.ids;
      this.seen = data.loops.map((l) => JSON.stringify(l));
      this.rulesSeen = JSON.stringify(data.constraints);
      S.openSketch({ plane: {}, loops: data.loops, constraints: data.constraints });
      this.bindKeys(S.sketch.listeners.signal);
      if (tool !== "select") S.setSketchTool(tool);
      else if (pick && this.ids.includes(pick)) {
        const loop = this.ids.indexOf(pick);
        S.setSketchSelection([S.sketch.loops[loop].type === "path" || S.sketch.loops[loop].type === "rect" ? { loop, segment: 0 } : { loop }]);
        S.renderSketchBar();
        S.drawSketch();
      }
      B.renderNodesAndSvg();
    },

    leave() {
      if (!B.cadSketchOpen) return;
      B.cadSketchOpen = false;
      this.viewBound?.abort();
      if (this.S?.sketch) {
        this.S.sketch.drag = null;
        if (this.layer?.isConnected && this.board === B.board) this.push();
        this.S.closeSketch();
      }
      document.getElementById("m3d-context-menu")?.remove();
      this.layer?.remove();
      this.layer = this.board = null;
      if (document.getElementById("board-svg")) B.renderNodesAndSvg();
    },

    // Mover e aproximar a Lousa sem sair do desenho: botão do meio, barra de espaço, arrastar com o direito e dois dedos
    bindView(layer) {
      this.viewBound = new AbortController();
      const capture = { capture: true, signal: this.viewBound.signal }, touches = new Map();
      let right = null, pinch = null;
      const pan = (dx, dy) => { B.board.viewport.panX += dx; B.board.viewport.panY += dy; B.applyViewportTransform(); };
      const spread = () => { const [a, b] = [...touches.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
      layer.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); });
      layer.addEventListener("dblclick", (e) => e.stopPropagation());
      // Botões e campos da camada: a Lousa por baixo prenderia o ponteiro e o clique não chegaria a eles
      layer.addEventListener("pointerdown", (e) => { if (e.target.tagName !== "CANVAS") e.stopPropagation(); });
      layer.addEventListener("pointerdown", (e) => {
        if (e.target.tagName !== "CANVAS") return;
        // O clique não chega aos ouvintes da Lousa: é aqui que os menus abertos dela se fecham
        if (B.settingsOpen) B.closeSettingsPopover();
        if (B.radialOpened) {
          e.stopImmediatePropagation();
          return B.closeRadialMenu();
        }
        if (e.pointerType === "touch") {
          touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.size === 2) {
            e.stopImmediatePropagation();
            pinch = B.startTwoFingers([...touches.values()]); // pinça, desfazer e refazer, como no resto da Lousa
            Object.assign(this.S.sketch, { drag: null, stroke: null });
            return;
          }
        }
        if (e.button === 0 && (B.spaceHeld || B.tempPanFromDoubleClick)) {
          e.stopImmediatePropagation();
          return B.onViewportPointerDown(e);
        }
        if (e.button === 2) right = { x: e.clientX, y: e.clientY };
      }, capture);
      window.addEventListener("pointermove", (e) => {
        if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && touches.size === 2) {
          e.stopImmediatePropagation();
          const action = B.readTwoFingers(pinch, [...touches.values()]);
          if (action) B.runTwoFingers(action);
          if (pinch.mode !== "zoom") return;
          const now = spread(), last = pinch.last || now;
          pan(now.x - last.x, now.y - last.y);
          B.zoomAtPoint(B.board.viewport.zoom * now.size / last.size, now.x, now.y);
          pinch.last = now;
        } else if (right && e.buttons & 2) {
          if (!right.moved && Math.hypot(e.clientX - right.x, e.clientY - right.y) <= 5) return;
          pan(e.clientX - right.x, e.clientY - right.y);
          right = { x: e.clientX, y: e.clientY, moved: true };
        }
      }, capture);
      for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => {
        touches.delete(e.pointerId);
        if (e.button === 2) {
          // Andou: não é um clique, e o menu não abre
          if (right?.moved) e.stopImmediatePropagation();
          right = null;
        }
        if (pinch) {
          e.stopImmediatePropagation();
          if (!touches.size) pinch = null;
        }
      }, capture);
    },

    bindKeys(signal) {
      window.addEventListener("keydown", (e) => {
        const S = this.S, key = e.key.toLowerCase();
        if (!(e.ctrlKey || e.metaKey) || APP.activeTab !== "lousa" || !S.sketch || e.target.closest?.("input, textarea, select")) return;
        if (key === "c" || key === "d" || key === "x") {
          const copied = S.copySketch();
          if (!copied) return;
          this.clip = copied.sketch;
          if (key === "x") S.eraseSketchPick();
          if (key === "d") S.pasteSketch(clone(this.clip), 12);
        } else if (key === "v" && this.clip) S.pasteSketch(clone(this.clip), 12);
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      }, { capture: true, signal });
    },

    /* ---------- Lousa → esboço ---------- */
    read(only) {
      const items = (B.board.cadShapes || []).filter((c) => (!only || only.includes(c.id)) && !B.isHidden(c) && !B.isLocked(c) && B.cadLoop(c));
      const ids = items.map((c) => c.id), index = new Map(ids.map((id, i) => [id, i]));
      const constraints = [];
      for (const c of items) for (const rule of c.rules || []) {
        const refs = (rule.refs || []).map(({ item, ...r }) => ({ ...r, loop: index.get(item || c.id) }));
        if (refs.length && refs.every((r) => r.loop !== undefined)) constraints.push({ ...clone(rule), refs });
      }
      return { ids, loops: items.map((c) => clone(B.cadLoop(c))), constraints };
    },

    // Algo mudou fora do esboço (desfazer, colaboração, outra lousa): o desenho é relido
    pull() {
      const s = this.S?.sketch;
      if (!s?.layer || this.pushing || s.drag || !B.cadSketchOpen || this.board !== B.board) return;
      const data = this.read();
      const loops = data.loops.map((l) => JSON.stringify(l)), rules = JSON.stringify(data.constraints);
      if (data.ids.join() === this.ids.join() && loops.join() === this.seen.join() && rules === this.rulesSeen) return;
      Object.assign(this, { ids: data.ids, seen: loops, rulesSeen: rules });
      Object.assign(s, { loops: data.loops, constraints: data.constraints, picked: null, extra: null, hover: null, multi: [] });
      this.S.renderSketchBar();
      this.S.drawSketch();
    },

    /* ---------- esboço → Lousa ---------- */
    push() {
      const s = this.S.sketch;
      const now = s.loops.map((l) => JSON.stringify(l)), rules = JSON.stringify(s.constraints);
      const moved = now.length !== this.seen.length || now.some((l, i) => l !== this.seen[i]), ruled = rules !== this.rulesSeen;
      // As cotas prontas só são refeitas quando o arrasto termina
      const dims = !s.drag && (moved || ruled || this.dimsLate);
      if (s.drag && (moved || ruled)) this.dimsLate = true;
      if (!moved && !ruled && !dims) return;
      const items = this.match(s.loops, now);
      this.ids = items.map((c) => c.id);
      this.seen = now;
      this.rulesSeen = rules;
      this.writeRules(items, s.constraints);
      if (dims) { this.dimsLate = false; this.writeDims(items, s); }
      this.pushing = true;
      try { B.scheduleSave(); B.renderSvgLayer(); } finally { this.pushing = false; }
    },

    // Que elemento da Lousa é cada contorno: o igual, o do mesmo lugar na lista ou o que tem um ponto em comum
    // (duas linhas emendadas viram uma só e ficam com a cor da primeira). O que sobra é novo; o que falta foi apagado
    match(loops, now) {
      const shapes = B.ensureBoardCadShapes(), byId = new Map(shapes.map((c) => [c.id, c]));
      const free = new Map(this.ids.map((id, i) => [i, id])), taken = new Array(loops.length).fill(null);
      const take = (i, k) => { taken[i] = free.get(k); free.delete(k); };
      now.forEach((l, i) => { if (free.has(i) && this.seen[i] === l) take(i, i); });
      now.forEach((l, i) => {
        if (taken[i]) return;
        const k = [...free.keys()].find((j) => this.seen[j] === l);
        if (k !== undefined) take(i, k);
      });
      if (loops.length === this.seen.length) now.forEach((_, i) => { if (!taken[i] && free.has(i)) take(i, i); });
      const pointsOf = (l) => (l.type === "path" ? nodesOf(l) : l.type === "rect" ? corners(l) : [[l.cx, l.cy]]);
      const gone = [...free].map(([k, id]) => ({ k, id, points: pointsOf(JSON.parse(this.seen[k])) }));
      const items = loops.map((loop, i) => {
        let item = taken[i] && byId.get(taken[i]);
        if (!item) {
          const kin = gone.find((g) => pointsOf(loop).some((p) => g.points.some((q) => dist(p, q) < 0.01)));
          const like = kin && byId.get(kin.id);
          if (kin && free.has(kin.k)) { free.delete(kin.k); item = like; }
          else {
            item = like ? { ...clone(like), id: B.genId("cad") } : B._createCadShapeObject({ cadKind: "sketch" });
            shapes.push(item);
          }
        }
        if (item.cadKind !== "sketch" || JSON.stringify(item.loop) !== now[i]) B.setCadLoop(item, clone(loop));
        return item;
      });
      if (free.size) {
        const out = new Set(free.values());
        B.board.cadShapes = shapes.filter((c) => !out.has(c.id));
      }
      return items;
    },

    writeRules(items, constraints) {
      const mine = new Map(items.map((c) => [c, []]));
      for (const c of constraints) {
        const owner = items[c.refs?.[0]?.loop];
        if (!owner || c.refs.some((r) => !items[r.loop])) continue;
        mine.get(owner).push({ ...clone(c), refs: c.refs.map(({ loop, ...r }) => (items[loop] === owner ? r : { ...r, item: items[loop].id })) });
      }
      const here = new Set(items.map((c) => c.id));
      for (const [item, rules] of mine) {
        // Restrição com um desenho oculto ou travado: não está no esboço, mas continua valendo
        rules.unshift(...(item.rules || []).filter((r) => r.refs?.some((x) => x.item && !here.has(x.item) && B.findItem("cad", x.item))));
        if (rules.length) item.rules = rules;
        else delete item.rules;
      }
    },

    // Guarda as cotas já desenhadas, em números, a partir do primeiro ponto do elemento
    writeDims(items, s) {
      const S = this.S, view = S.view, parser = new DOMParser();
      for (const item of items) delete item.dims;
      if (!s.constraints.some((c) => c.dim)) return;
      S.view = { ...view, planeScreen: (_, [u, v]) => [u, -v] };
      const kept = S.sketch;
      try {
        s.constraints.forEach((c, i) => {
          if (!c.dim) return;
          const item = items[c.refs[0].loop];
          if (!item) return;
          S.sketch = { ...s, constraints: s.constraints.map((o, j) => (j === i ? o : { ...o, dim: undefined })) };
          const [ax, ay] = B.cadLoopAnchor(item.loop);
          const read = (list) => list.trim().split(/\s+/).map((p) => p.split(",").map(Number)).map(([x, y]) => [f2(x - ax), f2(y - ay)]);
          const doc = parser.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${S.drawCotas((p) => `${p[0]},${-p[1]}`)}</svg>`, "image/svg+xml");
          for (const el of doc.documentElement.children) {
            const has = (name) => el.classList.contains(name);
            if (el.tagName === "polyline") (item.dims ||= []).push({ line: read(el.getAttribute("points")), ...((has("ext") || has("chord")) && { ext: 1 }), ...(has("chord") && { dash: 1 }) });
            else if (el.tagName === "polygon") (item.dims ||= []).push({ arrow: read(el.getAttribute("points")) });
            else if (el.tagName === "text") (item.dims ||= []).push({ at: [f2(el.getAttribute("x") - ax), f2(el.getAttribute("y") - ay)], text: el.textContent });
          }
        });
      } finally {
        S.sketch = kept;
        S.view = view;
      }
    },

    /* ---------- mudar um desenho selecionado que tem restrições ---------- */
    solve(it, item, loop, h) {
      const S = this.S, data = this.read(it.ids), at = data.ids.indexOf(item.id);
      const before = data.loops[at].r;
      const tagAt = (off) => r3(off >= before ? Math.max(off + loop.r - before, loop.r + 24) : off);
      // O raio puxado passa a ser o valor da cota de raio, e o texto dela se afasta junto
      const constraints = data.constraints.map((c) => (h[0] === "e" && loop.type === "circle" && c.type === "radius" && c.refs[0].loop === at ? (({ expr, ...rest }) => ({ ...rest, value: loop.r, ...(c.dim && { dim: { ...c.dim, off: tagAt(c.dim.off) } }) }))(c) : c));
      const loops = clone(data.loops);
      loops[at] = loop;
      S.sketch = { loops: data.loops, constraints, history: [], refs: [], plane: {}, multi: [] };
      try {
        const pinned = h[0] === "n" ? `p${at}_${h.slice(1)}` : loop.type === "circle" ? `o${at}` : undefined;
        if (!S.commit(loops, constraints, { pinned, remember: false, loose: true })) return;
        const items = data.ids.map((id) => B.findItem("cad", id));
        S.sketch.loops.forEach((l, i) => B.setCadLoop(items[i], clone(l)));
        this.writeRules(items, S.sketch.constraints);
      } finally {
        S.sketch = null;
      }
    },

    refreshDims(ids) {
      if (!this.S || this.S.sketch) return;
      const data = this.read(ids);
      this.S.sketch = { loops: data.loops, constraints: data.constraints, plane: {}, history: [], refs: [], multi: [] };
      try { this.writeDims(data.ids.map((id) => B.findItem("cad", id)), this.S.sketch); } finally { this.S.sketch = null; }
    },
  };

  window.CadSketch = CadSketch;
})();
