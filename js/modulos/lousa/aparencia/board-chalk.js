/**
 * Giz da Lousa e as manchas que ele deixa no Quadro negro.
 * O quadro é áspero: o giz só pega nas partes altas, e é a mesma aspereza que segura o pó depois de apagar.
 * Aqui ela é um grão fixo na Lousa (imagens que se repetem, presas às coordenadas dela), e o traço é um feixe de
 * riscos paralelos pintados com esse grão: falha por dentro, tem borda irregular e termina reto, como a ponta gasta do bastão.
 */
Object.assign(BoardEditor, {
  CHALK_TILE: 192, // lado do azulejo do grão, em unidades da Lousa
  // Quanto da superfície cada pintura cobre
  CHALK_PAINTS: { dust: 0.12, body: 0.5, core: 0.72, haze: 0 },
  _chalkGrain: null,
  _chalkTiles: new Map(),

  // Sequência de números fixa para cada traço: ele não muda de cara a cada redesenho
  chalkRandom(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  // Relevo do quadro: ruído em várias escalas, que se emenda nas bordas
  chalkGrain() {
    if (this._chalkGrain) return this._chalkGrain;
    const N = 384, rnd = this.chalkRandom(20261);
    const layer = (cell) => {
      const n = N / cell, grid = Float32Array.from({ length: n * n }, rnd), out = new Float32Array(N * N);
      const ease = (t) => t * t * (3 - 2 * t);
      for (let y = 0; y < N; y++) {
        const gy = Math.floor(y / cell), fy = ease(y / cell - gy), y0 = gy * n, y1 = ((gy + 1) % n) * n;
        for (let x = 0; x < N; x++) {
          const gx = Math.floor(x / cell), fx = ease(x / cell - gx), x1 = (gx + 1) % n;
          const top = grid[y0 + gx] + (grid[y0 + x1] - grid[y0 + gx]) * fx, low = grid[y1 + gx] + (grid[y1 + x1] - grid[y1 + gx]) * fx;
          out[y * N + x] = top + (low - top) * fy;
        }
      }
      return out;
    };
    const fine = layer(2), mid = layer(4), clump = layer(12), wide = layer(48);
    const height = new Float32Array(N * N);
    for (let i = 0; i < height.length; i++) height[i] = fine[i] * 0.52 + mid[i] * 0.3 + clump[i] * 0.11 + wide[i] * 0.07;
    return (this._chalkGrain = { N, height, sorted: Float32Array.from(height).sort(), wide, clump });
  },

  // Azulejo com a cor do giz: pega onde o relevo passa do corte; `haze` é a névoa contínua do pó espalhado
  chalkTile(kind, color) {
    const key = `${kind}-${color.replace(/[^\w]/g, "")}`;
    if (this._chalkTiles.has(key)) return this._chalkTiles.get(key);
    const { N, height, sorted, wide, clump } = this.chalkGrain();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = N;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, N, N);
    const image = ctx.getImageData(0, 0, N, N), cover = this.CHALK_PAINTS[kind];
    const cut = sorted[Math.floor((1 - cover) * (sorted.length - 1))], soft = 0.075;
    for (let i = 0; i < height.length; i++) {
      let a;
      if (kind === "haze") a = 0.35 + wide[i] * 0.35 + clump[i] * 0.15 + height[i] * 0.35 - 0.1;
      else { const t = Math.max(0, Math.min(1, (height[i] - cut + soft) / (soft * 2))); a = t * t * (3 - 2 * t); }
      image.data[i * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, a)));
    }
    ctx.putImageData(image, 0, 0);
    // A pintura do SVG fica num lugar só da página: a Lousa, a miniatura e as formas salvas usam a mesma
    let defs = document.getElementById("board-chalk-defs");
    if (!defs) {
      document.body.insertAdjacentHTML("beforeend", `<svg id="board-chalk-defs" width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none"></svg>`);
      defs = document.getElementById("board-chalk-defs");
    }
    const T = this.CHALK_TILE, id = `chalk-${key}`;
    defs.insertAdjacentHTML("beforeend", `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${T}" height="${T}"><image href="${canvas.toDataURL("image/png")}" width="${T}" height="${T}"/></pattern>`);
    const tile = { id, canvas };
    this._chalkTiles.set(key, tile);
    return tile;
  },

  // Prepara o grão antes do primeiro traço, num momento de folga, para ele não começar com um engasgo
  warmChalk() {
    if (this.drawPen !== "chalk" || this._chalkGrain) return;
    const color = this.resolveStrokeHex(this.drawColorId);
    (window.requestIdleCallback || setTimeout)(() => ["dust", "body", "core"].forEach(kind => this.chalkTile(kind, color)));
  },

  // Cópia das pinturas usadas dentro de um SVG que vai ser desenhado fora da página (exportar PNG)
  embedChalkPaints(svg) {
    const ids = new Set([...svg.innerHTML.matchAll(/url\(["']?#(chalk-[\w-]+)/g)].map(m => m[1]));
    ids.forEach(id => { const p = document.getElementById(id); if (p) svg.prepend(p.cloneNode(true)); });
  },

  // Curva ao lado da original. A face do bastão é chata: o feixe abre ou fecha um pouco conforme a direção do traço
  chalkSide(pts, by) {
    const last = pts.length - 1;
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(last, i + 2)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
      const face = by * (0.82 + 0.26 * Math.abs(dx * 0.57 + dy * 0.82));
      return [p[0] - dy * face, p[1] + dx * face];
    });
  },

  chalkPath(pts) {
    return `M${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}`;
  },

  // Falhas ao longo de um risco: começa e termina em ponto próprio e às vezes perde o contato com o quadro
  chalkGaps(total, w, rnd, { trim = 1, every = 22, gap = 1.6 } = {}) {
    const from = rnd() * w * trim, to = Math.max(from + 0.5, total - rnd() * w * trim);
    const dash = [0, Number(from.toFixed(1))];
    let at = from;
    while (at < to) {
      const run = Math.min(to - at, w * every * (0.25 + rnd() * 1.5)), hole = w * gap * (0.15 + rnd() * rnd() * 1.6);
      at += run + hole;
      dash.push(Number(run.toFixed(1)), Number((at >= to ? total + 50 : hole).toFixed(1)));
      if (dash.length > 400) break;
    }
    return dash;
  },

  // O feixe: onde vai cada risco, com que pintura e com que falhas. Cada um sorteia por conta própria, então o
  // desenho não muda enquanto o traço cresce; só as pontas dependem do comprimento
  chalkStrands(stroke, total) {
    const w = Number(stroke.width) || 3, full = w * 2.1;
    const seed = stroke.seed || Math.round(stroke.points[0][0] * 7 + stroke.points[0][1] * 13);
    const rnd = this.chalkRandom(seed), out = [];
    const strand = (by, width, kind, opacity, gaps) => out.push({ by: by * full, width: width * full, kind, opacity, dash: this.chalkGaps(total, w, this.chalkRandom(seed + (out.length + 1) * 7919), gaps) });
    const heavy = rnd() < 0.5 ? -1 : 1; // o bastão nunca apoia por igual: um dos lados marca mais
    strand(0, 1.5, "dust", 0.5, { trim: 1.4, every: 60 });
    for (let i = 0; i < 6; i++) strand((i / 5 - 0.5) * 0.84 + (rnd() - 0.5) * 0.06, 0.27, "body", 0.6 + rnd() * 0.3, { trim: 0.9, every: 26 });
    strand(heavy * 0.27, 0.3, "core", 0.78, { trim: 0.7, every: 34 });
    strand(heavy * 0.04, 0.34, "core", 0.55, { trim: 0.8, every: 24 });
    strand(-heavy * 0.3, 0.18, "core", 0.45, { trim: 1.2, every: 14, gap: 3 });
    return out;
  },

  chalkLayers(stroke, color) {
    const pts = this.densePenPoints(stroke.points);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return this.chalkStrands(stroke, total).map(l => ({ ...l, d: this.chalkPath(this.chalkSide(pts, l.by)), color, cap: "butt" }));
  },

  // Desenho ao vivo: o que já não muda fica numa tela de fundo, e cada quadro só pinta o pedaço novo
  drawLiveChalk(it) {
    const { ctx, liveCanvas, panX, panY, zoom, dpr, points } = it;
    const live = (it.chalk ||= (() => {
      const { canvas: base, ctx: brush } = this.inkBase(liveCanvas.width, liveCanvas.height);
      const color = this.resolveStrokeHex(it.colorId, it.colorTheme), scale = new DOMMatrix().scale(this.CHALK_TILE / this.chalkGrain().N);
      const paints = {};
      const strands = this.chalkStrands(it, 1e5).map(l => {
        if (!paints[l.kind]) { paints[l.kind] = ctx.createPattern(this.chalkTile(l.kind, color).canvas, "repeat"); paints[l.kind].setTransform(scale); }
        return { ...l, paint: paints[l.kind], run: 0 };
      });
      return { base, brush, strands, dense: [points[0]], raw: 1, done: 0 };
    })());
    // Curva: o trecho em volta de um ponto está pronto assim que o seguinte existe
    for (; live.raw < points.length - 1; live.raw++) this.densePiece(live.dense[live.dense.length - 1], points[live.raw], points[live.raw + 1], p => live.dense.push(p));
    const pts = [...live.dense, points[points.length - 1], ...this.penAhead(it)], safe = live.dense.length - 3;
    const paint = (to, first, last, keep) => {
      const lead = Math.max(0, first - 2), part = pts.slice(lead, last + 3);
      to.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * panX, dpr * panY);
      to.lineCap = "butt";
      to.lineJoin = "round";
      for (const l of live.strands) {
        const side = this.chalkSide(part, l.by).slice(first - lead, last - lead + 1);
        to.globalAlpha = l.opacity;
        to.strokeStyle = l.paint;
        to.lineWidth = l.width;
        to.setLineDash(l.dash);
        to.lineDashOffset = l.run;
        to.beginPath();
        side.forEach((p, i) => (i ? to.lineTo(p[0], p[1]) : to.moveTo(p[0], p[1])));
        to.stroke();
        if (keep) for (let i = 1; i < side.length; i++) l.run += Math.hypot(side[i][0] - side[i - 1][0], side[i][1] - side[i - 1][1]);
      }
    };
    if (safe > live.done + 8) { paint(live.brush, live.done, safe, true); live.done = safe; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    ctx.drawImage(live.base, 0, 0);
    paint(ctx, live.done, pts.length - 1, false);
  },

  /* ---------- manchas ---------- */
  // Guardadas junto com os traços (`pen: "smudge"`), para salvar, desfazer e exportar sem caminho próprio.
  // Só aparecem no Quadro negro; não se selecionam nem contam como elemento

  isSmudge(stroke) {
    return stroke?.pen === "smudge";
  },

  isChalkboard() {
    return this.bgStyle === "solid-chalk";
  },

  smudgeLayers(s, color) {
    const rnd = this.chalkRandom(s.seed), level = Math.max(0, Math.min(1, Number(s.level) || 0));
    const pts = this.densePenPoints(s.points), out = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s.kind === "wipe") {
      // Passada do apagador: feltro em tiras, cada uma solta pó até acabar o que carregava
      const band = Number(s.width) || 40, n = 16;
      for (let i = 0; i < n; i++) {
        const side = i / (n - 1) - 0.5, edge = 1 - Math.pow(Math.abs(side) * 2, 2) * 0.8;
        out.push({ d: this.chalkPath(this.chalkSide(pts, side * band * 0.9)), kind: "haze", color, width: band / n * (1.6 + rnd() * 2), cap: "butt", opacity: level * edge * (0.015 + rnd() * 0.04), dash: [0, rnd() * Math.min(40, total * 0.2), total * (0.35 + rnd() * 0.65), total + 50] });
      }
      for (let i = 0; i < 14; i++) {
        out.push({ d: this.chalkPath(this.chalkSide(pts, (rnd() - 0.5) * band)), kind: "dust", color, width: 0.6 + rnd() * 2.2, cap: "butt", opacity: level * (0.05 + rnd() * 0.13), dash: [0, rnd() * total * 0.3, total * (0.2 + rnd() * 0.5), total + 50] });
      }
      return out;
    }
    // O que estava escrito: um resto dele fica preso nos poros...
    const w = (Number(s.width) || 3) * 2.1, d = this.chalkPath(pts);
    out.push({ d, kind: "haze", color, width: w * 1.5, opacity: 0.1 * level, cap: "butt" }, { d, kind: "body", color, width: w * 0.95, opacity: 0.13 * level, cap: "butt" });
    // ...e o resto é arrastado no sentido em que o apagador passou, em riscos que vão se perdendo
    const [dx, dy] = s.dir || [1, 0], reach = Number(s.reach) || 30;
    const groups = [["haze", 0.045, 1, 2.6], ["haze", 0.05, 0.7, 1.8], ["haze", 0.06, 0.45, 3.2], ["haze", 0.05, 0.28, 5], ["body", 0.07, 0.4, 1.1], ["dust", 0.2, 0.75, 1.6]];
    for (const [kind, opacity, far, width] of groups) {
      let lines = "", run = 0, next = 0;
      for (let i = 1; i < pts.length; i++) {
        run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (run < next) continue;
        next = run + (0.7 + rnd() * width * 0.9) * Math.max(1, total / 700);
        const long = reach * far * (0.1 + rnd() * rnd() * 1.3), sway = (rnd() - 0.5) * 0.1;
        const x = pts[i][0] + (rnd() - 0.5) * w * 0.8, y = pts[i][1] + (rnd() - 0.5) * w * 0.8;
        lines += `M${x.toFixed(1)} ${y.toFixed(1)}l${((dx - dy * sway) * long).toFixed(1)} ${((dy + dx * sway) * long).toFixed(1)}`;
      }
      if (lines) out.push({ d: lines, kind, color, width, opacity: opacity * level, cap: "butt" });
    }
    return out;
  },

  // As manchas ficam por baixo de tudo o que está na Lousa: imagens na tela, e um SVG quando ela vai ser exportada
  renderSmudges(svg) {
    const world = svg?.parentElement;
    if (!world) return;
    let host = world.querySelector(".board-smudges");
    const list = this.isChalkboard() && !this._far?.on ? this.board.strokes.filter(s => this.isSmudge(s)) : [];
    if (!list.length) return host?.remove();
    if (!this._hold) return this.paintSmudges(world, list);
    if (host?.tagName === "DIV") { host.remove(); host = null; }
    if (!host) {
      host = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      host.setAttribute("class", "board-smudges");
      host.setAttribute("overflow", "visible");
      host.setAttribute("width", "1");
      host.setAttribute("height", "1");
      host.style.cssText = "position:absolute;left:0;top:0;overflow:visible;pointer-events:none;";
      world.prepend(host);
    }
    // Só refaz as que mudaram: elas são pesadas e quase sempre ficam iguais
    const theme = this.isDarkMode(), had = new Map([...host.children].map(g => [g.dataset.key, g]));
    list.forEach(s => {
      const key = `${s.id}:${s.level}:${s.points.length}:${theme}`;
      let g = had.get(key);
      if (g) had.delete(key);
      else {
        g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.dataset.key = key;
        g.innerHTML = this.layersMarkup(this.smudgeLayers(s, this.resolveStrokeHex(s.colorId, s.colorTheme)));
      }
      host.appendChild(g);
    });
    had.forEach(g => g.remove());
  },

  // Chamado a cada passo do apagador, antes de os traços sumirem
  wipeChalk(wp, hitStrokes, it) {
    if (!it || !this.isChalkboard()) return;
    const at = [Number(wp.x.toFixed(1)), Number(wp.y.toFixed(1))], prev = it.wipeAt;
    const moved = prev ? Math.hypot(at[0] - prev[0], at[1] - prev[1]) : 0;
    if (moved > 1.5) it.wipeDir = [(at[0] - prev[0]) / moved, (at[1] - prev[1]) / moved];
    if (!prev || moved > 1.5) it.wipeAt = at;
    const history = () => { if (!it.pushed) { this.pushHistory([...hitStrokes, ...this.board.strokes.filter(s => this.isSmudge(s))].map(s => ["stroke", s])); it.pushed = true; } };

    // Passar de novo sobre uma mancha tira mais um pouco dela
    it.wiped ||= new Set();
    let thinned = false;
    for (const s of this.board.strokes) {
      if (!this.isSmudge(s) || it.wiped.has(s.id)) continue;
      const near = s.points.some((p, i) => i && this.pointToSegmentDist(at[0], at[1], s.points[i - 1][0], s.points[i - 1][1], p[0], p[1]) < 18);
      if (!near) continue;
      history();
      it.wiped.add(s.id);
      s.level = Number((s.level * 0.55).toFixed(2));
      this.noteChange("stroke", s.id);
      thinned = true;
    }
    if (thinned) this.removeItems("stroke", new Set(this.board.strokes.filter(s => this.isSmudge(s) && !(s.level > 0.16)).map(s => s.id)));

    const chalk = hitStrokes.filter(s => s.pen === "chalk" && s.points.length > 1);
    if (chalk.length) {
      history();
      const seed = () => Math.floor(Math.random() * 1e9);
      chalk.forEach(s => {
        const stain = { id: this.genId("smg"), pen: "smudge", kind: "ghost", colorId: s.colorId, ...(s.colorTheme && { colorTheme: s.colorTheme }), width: s.width, points: s.points, dir: (it.wipeDir || [0.94, -0.34]).map(v => Number(v.toFixed(2))), reach: it.wipeDir ? 44 : 14, level: 1, seed: seed() };
        this.board.strokes.unshift(stain);
        this.noteChange("stroke", stain.id);
        it.wiped.add(stain.id);
      });
      // O apagador agora leva pó: a passada em si também marca, e dura mais quanto mais giz ele pegou
      if (!it.wipe) {
        it.wipe = { id: this.genId("smg"), pen: "smudge", kind: "wipe", colorId: chalk[0].colorId, ...(chalk[0].colorTheme && { colorTheme: chalk[0].colorTheme }), width: 42, points: [it.wipeFrom || at, at], level: 0.6, seed: seed() };
        this.board.strokes.unshift(it.wipe);
        this.noteChange("stroke", it.wipe.id);
        it.wiped.add(it.wipe.id);
      }
      it.wipe.level = Math.min(1, Number((it.wipe.level + 0.12 * chalk.length).toFixed(2)));
      it.wipeLeft = Math.min(420, (it.wipeLeft || 90) + 130);
      // Um quadro muito usado fica todo esbranquiçado, mas não para sempre: as mais antigas saem
      const stains = this.board.strokes.filter(s => this.isSmudge(s));
      if (stains.length > 140) { this.removeItems("stroke", new Set(stains.slice(140).map(s => s.id))); }
    }
    if (it.wipe && it.wipeLeft > 0 && moved > 1.5) {
      it.wipeLeft -= moved;
      it.wipe.points = [...it.wipe.points, at];
      this.noteChange("stroke", it.wipe.id);
    }
    it.wipeFrom = at;
    if (thinned || it.wipe) {
      this.scheduleSave(true);
      if (!it.wipeRaf) it.wipeRaf = requestAnimationFrame(() => { it.wipeRaf = 0; this.renderSmudges(document.getElementById("board-svg")); });
    }
  }
});
