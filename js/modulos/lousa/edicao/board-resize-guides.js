/**
 * Linhas de alinhamento ao redimensionar um elemento da Lousa e ao arrastar as pontas das setas. No redimensionar, as bordas que se movem encaixam nas dos outros elementos
 * (tracejado roxo, como ao mover) e a largura ou a altura encaixa na de outro (medida em verde nos dois).
 * Segue a opção "Linhas de alinhamento"; com Shift ou com o modo snap ligado as linhas aparecem, mas não puxam.
 */
Object.assign(BoardEditor, {
  // Os outros blocos à vista, lidos uma vez por gesto
  resizeNeighbors(it) {
    if (it.neighbors) return it.neighbors;
    this.listIndex("node");
    const near = this.entriesIn(...this.viewBox(), { only: "node" });
    // Com gente demais à vista, só os mais perto do bloco
    const me = this.entryOf("node", it.nodeId), far = e => Math.abs(e.x0 - me.x0) + Math.abs(e.y0 - me.y0);
    if (near.length > this.ALIGN_NEAR && me) near.sort((a, b) => far(a) - far(b)).length = this.ALIGN_NEAR;
    it.neighbors = near.filter(({ item: n }) => n.id !== it.nodeId && n.w && n.h && !this.isHidden(n)).map(e => ({ node: e.item, minX: e.x0, minY: e.y0, maxX: e.x1, maxY: e.y1 }));
    return it.neighbors;
  },

  screenToWorldLocal(x, y) {
    const { panX, panY, zoom } = this.board.viewport;
    return { x: (x - panX) / zoom, y: (y - panY) / zoom };
  },

  // Recebe a caixa pedida pelo mouse e devolve a encaixada
  snapResize(it, node, box, { minW, minH, zoom, free, keepRatio }) {
    if (!this.alignGuidesEnabled || free || this.snapEnabled) return box;
    const tol = Math.max(3, Math.min(8, 6 / zoom)), others = this.resizeNeighbors(it), out = { ...box };
    const axis = (pos, size, min, max, startSide, endSide, least) => {
      if (!startSide && !endSide) return;
      const edge = startSide ? out[pos] : out[pos] + out[size];
      let best = tol + 0.001, delta = 0;
      const pull = (d) => { if (Math.abs(d) < best) { best = Math.abs(d); delta = d; } };
      // Igualar o tamanho vem primeiro: em empate, é ele que vale
      for (const o of others) pull((o.node[size] - out[size]) * (startSide ? -1 : 1));
      // As bordas de um bloco girado não são horizontais nem verticais: nele só o tamanho encaixa
      if (!node.angle) for (const o of others) { pull(o[min] - edge); pull(o[max] - edge); }
      const next = out[size] + (startSide ? -delta : delta);
      if (!delta || next < least) return;
      if (startSide) out[pos] += delta;
      out[size] = next;
    };
    const dir = it.dir;
    axis("x", "w", "minX", "maxX", dir.includes("w"), dir.includes("e"), minW);
    // Imagem pelo canto: a altura vem da proporção
    if (!keepRatio) axis("y", "h", "minY", "maxY", dir.includes("n"), dir.includes("s"), minH);
    return out;
  },

  drawResizeGuides(it, node, zoom) {
    if (!this.alignGuidesEnabled) {
      if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
      return;
    }
    const others = this.resizeNeighbors(it), dir = it.dir, eps = 0.6, u = 1 / zoom, f = v => v.toFixed(2);
    const line = (x1, y1, x2, y2, extra) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" ${extra} />`;
    let html = "";

    if (!node.angle) {
      const me = this.getElementBox("node", node), pad = 14 * u, tick = 3.5 * u;
      const solid = `stroke="#c084fc" stroke-width="${f(1.3 * u)}"`, dashed = `${solid} stroke-dasharray="${f(4.5 * u)} ${f(3 * u)}"`;
      const guide = (at, vertical) => {
        const [from, to, min, max] = vertical ? ["minY", "maxY", "minX", "maxX"] : ["minX", "maxX", "minY", "maxY"];
        const hits = others.filter(o => Math.abs(o[min] - at) <= eps || Math.abs(o[max] - at) <= eps);
        if (!hits.length) return;
        const a = Math.min(me[from], ...hits.map(o => o[from])) - pad, b = Math.max(me[to], ...hits.map(o => o[to])) + pad;
        html += vertical
          ? line(at, a, at, b, dashed) + line(at - tick, a, at + tick, a, solid) + line(at - tick, b, at + tick, b, solid)
          : line(a, at, b, at, dashed) + line(a, at - tick, a, at + tick, solid) + line(b, at - tick, b, at + tick, solid);
      };
      if (dir.includes("w")) guide(me.minX, true);
      if (dir.includes("e")) guide(me.maxX, true);
      if (dir.includes("n")) guide(me.minY, false);
      if (dir.includes("s")) guide(me.maxY, false);
    }

    // Mesmo tamanho: a medida dentro de cada um, junto da borda
    const green = `stroke="#10b981" stroke-width="${f(1.6 * u)}"`;
    const measure = (n, wide) => {
      const t = 5 * u, inset = 11 * u, rw = 44 * u, rh = 16 * u, cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      const [x1, y1, x2, y2] = wide ? [n.x, n.y + n.h - inset, n.x + n.w, n.y + n.h - inset] : [n.x + n.w - inset, n.y, n.x + n.w - inset, n.y + n.h];
      const ends = wide ? line(x1, y1 - t, x1, y1 + t, green) + line(x2, y1 - t, x2, y1 + t, green) : line(x1 - t, y1, x1 + t, y1, green) + line(x1 - t, y2, x1 + t, y2, green);
      const lx = wide ? cx : x1, ly = wide ? y1 : cy;
      return `<g${n.angle ? ` transform="rotate(${n.angle} ${f(cx)} ${f(cy)})"` : ""}>${line(x1, y1, x2, y2, green)}${ends}
        <rect x="${f(lx - rw / 2)}" y="${f(ly - rh / 2)}" width="${f(rw)}" height="${f(rh)}" rx="${f(4 * u)}" fill="#064e3b" stroke="#10b981" stroke-width="${f(u)}" />
        <text x="${f(lx)}" y="${f(ly)}" text-anchor="middle" dominant-baseline="central" fill="#ecfdf5" font-size="${f(10 * u)}" font-weight="700" font-family="ui-monospace,monospace">${Math.round(wide ? n.w : n.h)}px</text></g>`;
    };
    const near = o => Math.hypot(o.node.x - node.x, o.node.y - node.y);
    for (const [size, moves] of [["w", /[we]/.test(dir)], ["h", /[ns]/.test(dir)]]) {
      const same = moves ? others.filter(o => Math.abs(o.node[size] - node[size]) <= eps).sort((a, b) => near(a) - near(b)).slice(0, 4) : [];
      if (same.length) html += [node, ...same.map(o => o.node)].map(n => measure(n, size === "w")).join("");
    }
    this.setAlignGuidesHtml(html);
  },

  // O ponto a que a ponta está ligada: a outra ponta ou, se houver, o ponto do meio vizinho
  arrowEndRef(arr, which) {
    const middle = arr.style === "elbow" ? arr.waypoints : arr.style === "curved" ? arr.curvePoints : null;
    if (middle?.length) return which === "start" ? middle[0] : middle[middle.length - 1];
    return which === "start" ? { x: arr.x2, y: arr.y2 } : { x: arr.x1, y: arr.y1 };
  },

  // Ponta de seta ou reta: é atraída para deixar o traço a 0° ou 90° e para as linhas dos outros elementos.
  // Shift solta; uma ponta já presa a um bloco e o modo snap ligado mandam mais que o alinhamento
  alignArrowEnd(it, point, ref, free) {
    if (free || point.bind || this.snapEnabled || !this.alignGuidesEnabled) {
      if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
      return point;
    }
    const zoom = this.board.viewport?.zoom || 1, u = 1 / zoom, out = { ...point }, lines = [];
    const dx = point.x - ref.x, dy = point.y - ref.y, len = Math.hypot(dx, dy);
    // Perto do reto por distância ou, nos traços longos, por ângulo (uns 3°)
    const magnet = Math.min(16 * u, Math.max(8 * u, len * 0.05));
    let axis = null;
    if (len > 12 * u) axis = Math.abs(dy) <= Math.abs(dx) ? (Math.abs(dy) <= magnet ? "y" : null) : (Math.abs(dx) <= magnet ? "x" : null);
    if (axis) out[axis] = ref[axis];

    const others = this.resizeNeighbors(it), tol = 6 * u;
    for (const [k, min, mid, max] of [["x", "minX", "midX", "maxX"], ["y", "minY", "midY", "maxY"]]) {
      if (axis === k) continue;
      let best = tol, at = null;
      for (const o of others) for (const v of [o[min], o[mid] ?? (o[min] + o[max]) / 2, o[max]]) {
        if (Math.abs(v - point[k]) <= best) { best = Math.abs(v - point[k]); at = v; }
      }
      if (at !== null) out[k] = at;
    }

    const cross = { x: ["y", "minY", "maxY"], y: ["x", "minX", "maxX"] };
    for (const [k, min, max] of [["x", "minX", "maxX"], ["y", "minY", "maxY"]]) {
      const [c, from, to] = cross[k];
      const hits = others.filter(o => [o[min], (o[min] + o[max]) / 2, o[max]].some(v => Math.abs(v - out[k]) <= 0.6));
      const ends = hits.flatMap(o => [o[from], o[to]]);
      if (axis === k) ends.push(ref[c]);
      if (ends.length) lines.push({ k, at: out[k], a: Math.min(out[c], ...ends) - 14 * u, b: Math.max(out[c], ...ends) + 14 * u });
    }
    this.setAlignGuidesHtml(lines.map(({ k, at, a, b }) => {
      const [x1, y1, x2, y2] = (k === "x" ? [at, a, at, b] : [a, at, b, at]).map(v => v.toFixed(2));
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c084fc" stroke-width="${(1.3 * u).toFixed(2)}" stroke-dasharray="${(4.5 * u).toFixed(2)} ${(3 * u).toFixed(2)}" />`;
    }).join(""));
    return out;
  }
});
