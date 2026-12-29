/**
 * Setas e retas presas no corpo de outra seta. A ponta guarda { arrowId, t }: em qual está e em que ponto dela, de 0 (começo)
 * a 1 (fim) do comprimento. Quando a de baixo se move, muda de forma ou de tamanho, a ponta vai junto.
 * As pontas presas em blocos usam { nodeId, rx, ry } e ficam em board-arrows.js.
 */
Object.assign(BoardEditor, {
  JOINT_RADIUS_PX: 14, // a que distância do corpo a ponta é atraída, em px de tela
  JOINT_SPOT_PX: 9,    // perto do meio ou das pontas da outra, vai exatamente para lá

  // O corpo de uma seta como uma sequência de pontos
  arrowBody(arr) {
    if (arr.style === "elbow") return this.getElbowPoints(arr);
    if (arr.style !== "curved") return [[arr.x1, arr.y1], [arr.x2, arr.y2]];
    // O mesmo caminho do desenho, cortado em pedaços pequenos: "M x y" e depois trechos "Q" (2 pontos) ou "C" (3 pontos)
    const { fullD } = this.getCurveGeometry(arr), size = fullD.includes("C") ? 3 : 2;
    const n = fullD.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g).map(Number), pts = [[n[0], n[1]]];
    for (let i = 2; i + size * 2 <= n.length; i += size * 2) {
      const from = pts.at(-1), ctrl = [from, ...Array.from({ length: size }, (_, k) => [n[i + k * 2], n[i + k * 2 + 1]])];
      for (let s = 1; s <= 20; s++) {
        let row = ctrl; // de Casteljau
        while (row.length > 1) row = row.slice(1).map((p, k) => [row[k][0] + (p[0] - row[k][0]) * s / 20, row[k][1] + (p[1] - row[k][1]) * s / 20]);
        pts.push(row[0]);
      }
    }
    return pts;
  },

  // Onde fica a fração t do corpo
  pointOnArrow(arr, t) {
    const pts = this.arrowBody(arr), sizes = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let left = Math.max(0, Math.min(1, Number(t) || 0)) * sizes.reduce((a, b) => a + b, 0);
    for (let i = 0; i < sizes.length; i++) {
      if (left <= sizes[i] && sizes[i]) return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * left / sizes[i], y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * left / sizes[i] };
      left -= sizes[i];
    }
    return { x: pts.at(-1)[0], y: pts.at(-1)[1] };
  },

  // O ponto do corpo mais perto de (x, y): { x, y, t, dist }
  nearestOnArrow(arr, x, y) {
    const pts = this.arrowBody(arr);
    let done = 0, best = null;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, size = Math.hypot(dx, dy);
      const k = size ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / size ** 2)) : 0;
      const px = ax + dx * k, py = ay + dy * k, dist = Math.hypot(x - px, y - py);
      if (!best || dist < best.dist) best = { x: px, y: py, at: done + size * k, dist };
      done += size;
    }
    return best && done ? { x: best.x, y: best.y, t: best.at / done, dist: best.dist } : null;
  },

  // A própria seta e as que dependem dela: prender-se a uma dessas faria uma puxar a outra sem fim
  jointFamily(id) {
    const family = new Set(id ? [id] : []);
    for (let grew = !!id; grew;) {
      grew = false;
      for (const a of [...family].flatMap(host => this.arrowsOnArrow(host))) {
        if (!family.has(a.id)) { family.add(a.id); grew = true; }
      }
    }
    return family;
  },

  // O corpo de seta que atrai uma ponta solta em (x, y), ou null. selfId: a seta dona da ponta
  findArrowJoint(x, y, selfId = null) {
    const zoom = this.board.viewport?.zoom || 1, skip = this.jointFamily(selfId);
    let best = null;
    for (const arr of this.itemsNear("arrow", x, y, this.JOINT_RADIUS_PX / zoom + 40)) {
      if (skip.has(arr.id) || this.isHidden(arr)) continue;
      const hit = this.nearestOnArrow(arr, x, y);
      if (hit && hit.dist * zoom <= this.JOINT_RADIUS_PX && (!best || hit.dist < best.dist)) best = { ...hit, arr };
    }
    if (!best) return null;
    let { t } = best;
    for (const spot of [0, 0.5, 1]) {
      const p = this.pointOnArrow(best.arr, spot);
      if (Math.hypot(p.x - best.x, p.y - best.y) * zoom <= this.JOINT_SPOT_PX) t = spot;
    }
    const p = this.pointOnArrow(best.arr, t), round = v => Number(v.toFixed(1));
    return { x: round(p.x), y: round(p.y), bind: { arrowId: best.arr.id, t: Number(t.toFixed(4)) } };
  },

  // As setas com alguma ponta presa em outra
  jointedArrows() {
    if (!this.board?.arrows?.length) return [];
    this.listIndex("arrow");
    const out = new Set();
    for (const [key, set] of this._ix.links) if (key[0] === ">") for (const e of set) out.add(e.item);
    return [...out];
  },

  // Leva cada ponta presa para o lugar dela. Uma seta presa em outra que também está presa espera a de baixo.
  // Devolve as que mudaram de lugar, ou false
  syncArrowJoints() {
    const arrows = this.jointedArrows(), moved = [];
    if (!arrows.length) return false;
    const seen = new Set();
    const settle = (arr) => {
      if (seen.has(arr.id)) return;
      seen.add(arr.id);
      const { x1, y1, x2, y2 } = arr;
      for (const [bind, x, y] of [["startBind", "x1", "y1"], ["endBind", "x2", "y2"]]) {
        const id = arr[bind]?.arrowId;
        if (!id) continue;
        const host = this.arrowById(id);
        if (!host || host === arr) { delete arr[bind]; this.touchItem("arrow", arr); continue; } // a outra foi apagada: a ponta fica onde está
        if (host.startBind?.arrowId || host.endBind?.arrowId) settle(host);
        const p = this.pointOnArrow(host, arr[bind].t);
        arr[x] = Number(p.x.toFixed(1));
        arr[y] = Number(p.y.toFixed(1));
      }
      if (arr.x1 === x1 && arr.y1 === y1 && arr.x2 === x2 && arr.y2 === y2) return;
      moved.push(arr);
      this.touchItem("arrow", arr);
    };
    arrows.forEach(settle);
    return moved.length ? moved : false;
  },

  // Numa animação, a ponta presa acompanha a seta que está se movendo
  followPoseJoints(pose) {
    const { arrows: byId, jointed } = window.BoardAnimCore.indexOf(this.board), seen = new Set();
    if (!jointed.length || !pose.arrows.size) return;
    const moved = p => p && ["x1", "y1", "x2", "y2"].some(k => p[k] !== undefined);
    const settle = (arr) => {
      if (seen.has(arr.id)) return;
      seen.add(arr.id);
      for (const [bind, x, y] of [["startBind", "x1", "y1"], ["endBind", "x2", "y2"]]) {
        const host = byId.get(arr[bind]?.arrowId);
        if (!host) continue;
        settle(host);
        const patch = pose.arrows.get(host.id);
        if (!moved(patch)) continue;
        const p = this.pointOnArrow({ ...host, ...patch }, arr[bind].t);
        pose.arrows.set(arr.id, { ...pose.arrows.get(arr.id), [x]: p.x, [y]: p.y });
      }
    };
    jointed.forEach(settle);
  },

  // Enquanto se arrasta uma ponta: a seta que a atraiu, realçada, e o ponto do encaixe
  jointPreviewHtml(bind) {
    const host = bind?.arrowId && this.findItem("arrow", bind.arrowId);
    if (!host) return "";
    const p = this.pointOnArrow(host, bind.t), points = this.arrowBody(host).map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
    return `<polyline points="${points}" fill="none" stroke="#2563eb" stroke-opacity="0.35" stroke-width="${(host.width || 2.5) + 7}" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${p.x}" cy="${p.y}" r="8" fill="#2563eb" fill-opacity="0.22" stroke="#2563eb" stroke-width="2" /><circle cx="${p.x}" cy="${p.y}" r="4" fill="#2563eb" />`;
  }
});
