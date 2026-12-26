/**
 * Estilos do desenho livre da Lousa. O traço guarda só os pontos, a cor, a grossura e o estilo (`pen`);
 * aqui ele vira camadas, as mesmas para o desenho ao vivo (canvas) e para o que fica na Lousa (SVG).
 */
Object.assign(BoardEditor, {
  drawPen: "pen",

  // `reach`: quantas vezes a grossura escolhida o traço ocupa de verdade
  PEN_STYLES: [
    { id: "pen", label: "Caneta", reach: 1, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>` },
    { id: "pencil", label: "Lápis", reach: 1.2, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 20l1.2-4.6L16 4.6l3.4 3.4L8.6 18.8 4 20zM13.6 7l3.4 3.4M5.2 15.4l3.4 3.4"/>` },
    { id: "marker", label: "Marca-texto", reach: 5, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 13l6.5-8.5 4 3.2L13 16.2 9 17zM9 13l-2.5 4H9"/><path stroke-width="3.6" stroke-opacity="0.45" d="M3 20.5h18"/>` },
    { id: "brush", label: "Pincel", reach: 2, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M20.5 3.5L11 12.5l1.5 1.5 8-10.5z"/><path fill="currentColor" fill-opacity="0.3" stroke-linejoin="round" d="M11 12.5c-3-.500-5 1.2-5.2 3.7C5.7 18 4.8 19 3.5 19.5c4 1.8 9 .500 9-3.8z"/>` },
    { id: "nib", label: "Caneta tinteiro", reach: 1.6, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 21l-5-9 2.5-7h5L17 12l-5 9zM12 21v-8"/><circle cx="12" cy="11.5" r="1.4"/>` },
    { id: "chalk", label: "Giz", reach: 2.3, icon: `<rect x="9" y="2.5" width="6" height="12" rx="2" transform="rotate(35 12 8.5)"/><path stroke-linecap="round" stroke-dasharray="1.5 2.2" d="M3 18.5h13M5 21.5h9"/>` },
    { id: "neon", label: "Neon", reach: 3, icon: `<path stroke-width="6" stroke-opacity="0.28" stroke-linecap="round" d="M4 16c4-10 7 4 10-3s4-5 6-5"/><path stroke-linecap="round" d="M4 16c4-10 7 4 10-3s4-5 6-5"/>` },
    { id: "dashed", label: "Tracejado", reach: 1, icon: `<path stroke-width="2.4" stroke-linecap="round" stroke-dasharray="4 4" d="M4 18C8 6 14 20 20 6"/>` },
    { id: "dotted", label: "Pontilhado", reach: 1.4, icon: `<path stroke-width="3" stroke-linecap="round" stroke-dasharray="0.01 4.6" d="M4 18C8 6 14 20 20 6"/>` }
  ],

  penOf(stroke) {
    return this.PEN_STYLES.find(p => p.id === (stroke?.pen || "pen")) || this.PEN_STYLES[0];
  },

  // Grossura que o traço ocupa na tela, com o estilo dele
  strokeReach(stroke) {
    return (Number(stroke?.width) || 3) * this.penOf(stroke).reach;
  },

  setDrawPen(id) {
    if (!this.PEN_STYLES.some(p => p.id === id)) return;
    this.drawPen = id;
    this.savePrefs();
    this.setTool("draw");
    this.updateViewportCursor();
  },

  // Pontos ao longo da mesma curva do buildSmoothPath, próximos o bastante para dar largura a ela
  densePenPoints(points) {
    if (points.length < 3) return points;
    const out = [points[0]];
    let from = points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const c = points[i], to = [(c[0] + points[i + 1][0]) / 2, (c[1] + points[i + 1][1]) / 2];
      const n = Math.max(2, Math.min(12, Math.ceil((Math.hypot(c[0] - from[0], c[1] - from[1]) + Math.hypot(to[0] - c[0], to[1] - c[1])) / 4)));
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t;
        out.push([u * u * from[0] + 2 * u * t * c[0] + t * t * to[0], u * u * from[1] + 2 * u * t * c[1] + t * t * to[1]]);
      }
      from = to;
    }
    out.push(points[points.length - 1]);
    return out;
  },

  // Contorno fechado em volta da curva; `half(i, dx, dy, s, total)` devolve o afastamento [x, y] em cada ponto
  penOutline(points, half) {
    const pts = this.densePenPoints(points);
    const run = [0];
    for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = run[run.length - 1] || 1;
    const left = [], right = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [hx, hy] = half((b[0] - a[0]) / len, (b[1] - a[1]) / len, run[i], total);
      left.push(`${(p[0] + hx).toFixed(1)} ${(p[1] + hy).toFixed(1)}`);
      right.push(`${(p[0] - hx).toFixed(1)} ${(p[1] - hy).toFixed(1)}`);
    });
    return `M${left.join("L")}L${right.reverse().join("L")}Z`;
  },

  // Cópia da curva deslocada para o lado
  penShift(points, by) {
    return this.buildSmoothPath(points.map((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - (b[1] - a[1]) / len * by, p[1] + (b[0] - a[0]) / len * by];
    }));
  },

  // Camadas do traço, de baixo para cima: { d, color, width, opacity, dash, cap } ou { d, color, fill: true, width }.
  // `kind` pinta com o grão do quadro em vez da cor lisa (board-chalk.js)
  penLayers(stroke, color) {
    const points = stroke.points || [];
    const w = Number(stroke.width) || 3;
    const pen = points.length < 2 ? "pen" : this.penOf(stroke).id;
    const d = () => this.buildSmoothPath(points);
    if (pen === "marker") return [{ d: d(), color, width: w * 5, opacity: 0.38, cap: "butt" }];
    if (pen === "pencil") return [
      { d: d(), color, width: w * 0.8, opacity: 0.6 },
      { d: this.penShift(points, w * 0.28), color, width: w * 0.4, opacity: 0.5, dash: [w * 5, w * 0.8, w * 2, w * 0.5] },
      { d: this.penShift(points, -w * 0.32), color, width: w * 0.3, opacity: 0.4, dash: [w * 2.5, w * 1.1, w * 6, w * 0.7] }
    ];
    if (pen === "brush") return [{
      // Afina nas pontas e engrossa um pouco nas descidas, como a pressão da mão
      d: this.penOutline(points, (dx, dy, s, total) => {
        const tip = Math.min(1, Math.min(s, total - s) / Math.min(total / 2, w * 9));
        const h = w * (0.08 + 0.92 * Math.sin(tip * Math.PI / 2)) * (0.72 + 0.28 * Math.abs(dy));
        return [-dy * h, dx * h];
      }), color, fill: true, width: w * 0.15
    }];
    if (pen === "nib") {
      // Pena chata, sempre no mesmo ângulo: a grossura depende da direção do traço
      const hx = Math.cos(-Math.PI / 4) * w * 0.75, hy = Math.sin(-Math.PI / 4) * w * 0.75;
      return [{ d: this.penOutline(points, () => [hx, hy]), color, fill: true, width: w * 0.3 }];
    }
    if (pen === "chalk") return this.chalkLayers(stroke, color);
    if (pen === "neon") return [
      { d: d(), color, width: w * 5, opacity: 0.14 },
      { d: d(), color, width: w * 3, opacity: 0.26 },
      { d: d(), color, width: w * 1.4, opacity: 1 },
      { d: d(), color: "#ffffff", width: w * 0.55, opacity: 0.9 }
    ];
    if (pen === "dashed") return [{ d: d(), color, width: w, dash: [w * 3, w * 2.8] }];
    if (pen === "dotted") return [{ d: d(), color, width: w * 1.4, dash: [0.01, w * 2.9] }];
    return [{ d: d(), color, width: w }];
  },

  // O giz custa mais para montar e quase nunca muda: guarda o resultado de cada traço
  _penCache: new WeakMap(),

  penMarkup(stroke, color) {
    if (stroke.pen !== "chalk") return this.layersMarkup(this.penLayers(stroke, color));
    const p = stroke.points, last = p[p.length - 1] || [];
    const key = [color, stroke.width, stroke.seed, p.length, p[0], last, p[p.length >> 1]].join();
    const had = this._penCache.get(stroke);
    if (had?.key === key) return had.html;
    const html = this.layersMarkup(this.penLayers(stroke, color));
    this._penCache.set(stroke, { key, html });
    return html;
  },

  layersMarkup(layers) {
    return layers.map(l => `<path d="${l.d}" fill="${l.fill ? l.color : "none"}" stroke="${l.kind ? `url(#${this.chalkTile(l.kind, l.color).id})` : l.color}" stroke-width="${Number(l.width.toFixed(2))}"${l.opacity < 1 ? ` opacity="${Number(l.opacity.toFixed(3))}"` : ""}${l.dash ? ` stroke-dasharray="${l.dash.map(n => Number(n.toFixed(2))).join(" ")}"` : ""} stroke-linecap="${l.cap || "round"}" stroke-linejoin="round" />`).join("");
  },

  // Desenho ao vivo dos estilos que não dá para ir emendando: refaz o traço inteiro a cada quadro
  drawLivePen(it) {
    if (it.pen === "chalk") return this.drawLiveChalk(it);
    const { ctx, liveCanvas, panX, panY, zoom, dpr } = it;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * panX, dpr * panY);
    for (const l of this.penLayers(it, this.resolveStrokeHex(it.colorId))) {
      const path = new Path2D(l.d);
      ctx.globalAlpha = l.opacity ?? 1;
      ctx.strokeStyle = ctx.fillStyle = l.color;
      ctx.lineWidth = l.width;
      ctx.lineCap = l.cap || "round";
      ctx.setLineDash(l.dash || []);
      if (l.fill) ctx.fill(path);
      ctx.stroke(path);
    }
  }
});
