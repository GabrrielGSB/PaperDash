/* Desenho sobre a página: ferramentas, traços prontos, formas, desfazer e refazer. O traço ao vivo e o laser estão em pdf-ink.js. */
Object.assign(window.PDFViewerParts ||= {}, {
  toggleMarkMode(forceState) {
    if (!this.pdfDoc && forceState !== false) return;
    const next = typeof forceState === "boolean" ? forceState : !APP.pdfMarkMode;
    APP.pdfMarkMode = next;
    this.clearAreaDraft();
    this.cancelActiveStroke();
    if (!next) {
      APP.pendingPdfSelection = null;
      this.freeInk("ink");
      window.getSelection()?.removeAllRanges();
    }
    this.renderToolbar();
    this.renderSelectionPopover();
    if (!next) this.closePdfContextMenu();
    this.syncDrawLayersInteractive();
    showToast(next ? "Modo de marcação ativado." : "Modo de leitura normal.", next ? "success" : "info");
  },

  setMarkTool(tool) {
    if (!["text", "draw", "laser", "select", "link", "erase", "area"].includes(tool)) return;
    this.clearAreaDraft();
    this.cancelActiveStroke();
    APP.pdfMarkTool = tool;
    APP.pendingPdfSelection = null;
    window.getSelection()?.removeAllRanges();
    this.renderSelectionPopover();
    this.renderPdfContextMenu();
    this.syncDrawLayersInteractive();
  },

  setDrawStyle(style) {
    if (style !== "highlighter" && style !== "pen") return;
    APP.pdfDrawStyle = style;
    this.renderPdfContextMenu();
  },

  simplifyPdfPoints(points, tolerance = 0.0014) {
    if (!points || points.length <= 2) return points ? points.map(([x, y]) => [x, y]) : [];
    const sqTol = tolerance * tolerance;
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [first, last] = stack.pop();
      if (last - first <= 1) continue;
      const [ax, ay] = points[first];
      const [bx, by] = points[last];
      const dx = bx - ax;
      const dy = by - ay;
      const segLenSq = dx * dx + dy * dy;
      let maxSqDist = -1;
      let maxIdx = -1;
      for (let i = first + 1; i < last; i++) {
        const [px, py] = points[i];
        let sqDist;
        if (segLenSq === 0) {
          const fx = px - ax;
          const fy = py - ay;
          sqDist = fx * fx + fy * fy;
        } else {
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / segLenSq));
          const projX = ax + t * dx;
          const projY = ay + t * dy;
          const fx = px - projX;
          const fy = py - projY;
          sqDist = fx * fx + fy * fy;
        }
        if (sqDist > maxSqDist) {
          maxSqDist = sqDist;
          maxIdx = i;
        }
      }
      if (maxSqDist > sqTol && maxIdx !== -1) {
        keep[maxIdx] = 1;
        stack.push([first, maxIdx], [maxIdx, last]);
      }
    }
    const out = [];
    for (let i = 0; i < points.length; i++) {
      if (keep[i]) out.push(points[i]);
    }
    return out;
  },

  // W e H: o tamanho da página na unidade do desenho; sem eles, o caminho vai de 0 a 1 e fica guardado
  buildSmoothSvgPath(points, useCache = true, W = 1, H = 1) {
    if (!points || points.length === 0) return "";
    const keep = (useCache && W === 1 && H === 1 && this._strokePathCache) || null;
    const cached = keep?.get(points);
    if (cached !== undefined) return cached;
    const round = W === 1 && H === 1 ? 1e5 : 1e3, at = (v) => Math.round(v * round) / round;
    const x = (p) => at(p[0] * W), y = (p) => at(p[1] * H), last = points[points.length - 1];
    let d = `M ${x(points[0])} ${y(points[0])}`;
    if (points.length === 1) d += ` L ${at((last[0] + 0.0005) * W)} ${y(last)}`;
    else {
      for (let i = 1; i < points.length - 1; i++) {
        const p = points[i], q = points[i + 1];
        d += ` Q ${x(p)} ${y(p)}, ${at((p[0] + q[0]) / 2 * W)} ${at((p[1] + q[1]) / 2 * H)}`;
      }
      d += ` L ${x(last)} ${y(last)}`;
    }
    keep?.set(points, d);
    return d;
  },

  // O espaço que um traço ocupa na página: [x0, y0, x1, y1], de 0 a 1. Os pontos nunca são mudados no lugar: quem move um traço troca a lista
  strokeBox(points) {
    let box = this._strokeBoxes.get(points);
    if (box) return box;
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of points) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    this._strokeBoxes.set(points, box);
    return box;
  },
  _strokeBoxes: new WeakMap(),

  strokeWidth(st) { return typeof st.width === "number" && st.width > 0 ? st.width : st.style === "pen" ? 2.4 : 14; },

  // Os traços prontos. Cada um continua no elemento que já tem: só entra, sai ou muda o que mudou, por mais traços que a página tenha.
  // O desenho está na medida da página, e não na da tela: o zoom não obriga a refazer nada
  renderPageDraws(pageNum, svgOverride = null) {
    const wrap = svgOverride ? null : this.pageWrap(pageNum), svg = svgOverride || wrap?.querySelector(":scope > .pdf-draw-layer");
    if (!svg) return;
    const [W, H] = svg._size || [1, 1], had = svg._strokes || new Map(), now = new Map();
    for (const st of APP.currentPdfAnnotations || []) if (st.kind === "stroke" && st.page === pageNum && st.points?.length) now.set(st, had.get(st) || null);
    for (const [st, one] of had) if (!now.has(st)) one.el.remove();
    let next = svg.firstElementChild;
    for (let [st, one] of now) {
      if (!one) {
        one = { el: document.createElementNS("http://www.w3.org/2000/svg", "path"), points: null, look: "" };
        now.set(st, one);
      }
      if (one.points !== st.points) {
        one.points = st.points;
        one.el.setAttribute("d", this.buildSmoothSvgPath(st.points, false, W, H));
      }
      const cfg = this.colorCfg(st.color), color = st.style === "pen" ? cfg.strokePen : cfg.strokeHi, width = this.strokeWidth(st), look = `${color}|${width}`;
      if (one.look !== look) {
        one.look = look;
        one.el.setAttribute("stroke", color);
        one.el.setAttribute("stroke-width", String(width));
      }
      if (one.el === next) next = next.nextElementSibling;
      else svg.insertBefore(one.el, next);
    }
    svg._strokes = now;
    this.renderSelectionBox(wrap || svg.closest(".pdf-page-wrap"));
  },

  // Miniatura do desenho para o painel de marcações. Traços encostados (ex.: seta feita em duas
  // vezes) aparecem juntos, com o traço do item em destaque e os vizinhos mais apagados.
  // neighbors: os traços da página dela, se quem chama já os tiver
  strokePreviewGroup(ann, neighbors = (APP.currentPdfAnnotations || []).filter((a) => a.kind === "stroke" && a.page === ann.page && a.points?.length)) {
    const [W, H] = this.pageSize(ann.page), boxOf = (st) => { const b = this.strokeBox(st.points); return [b[0] * W, b[1] * H, b[2] * W, b[3] * H]; };
    const box = boxOf(ann), group = [ann], inside = new Set(group), MAX = 40; // mais que isso não se distingue em uma miniatura
    for (let grew = true; grew && group.length < MAX;) {
      grew = false;
      for (const st of neighbors) {
        if (inside.has(st)) continue;
        const [x0, y0, x1, y1] = boxOf(st);
        if (x0 > box[2] + 6 || x1 < box[0] - 6 || y0 > box[3] + 6 || y1 < box[1] - 6) continue;
        box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0);
        box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
        group.unshift(st);
        inside.add(st);
        grew = true;
        if (group.length >= MAX) break;
      }
    }
    return { group, box, W, H };
  },

  strokePreviewSvg(ann, found = null) {
    if (!ann.points?.length) return "";
    const { group, box, W, H } = found || this.strokePreviewGroup(ann);
    // tamanho mínimo para um ponto ou traço curto não virar um borrão enorme
    const w = Math.max(box[2] - box[0] + 14, 60);
    const h = Math.max(box[3] - box[1] + 14, 30);
    const x = (box[0] + box[2]) / 2 - w / 2;
    const y = (box[1] + box[3]) / 2 - h / 2;
    const paths = group.map(st => {
      const cfg = this.colorCfg(st.color);
      const isPen = st.style === "pen";
      return `<path d="${escapeHtml(this.buildSmoothSvgPath(st.points))}" transform="scale(${W} ${H})" fill="none" stroke="${isPen ? cfg.strokePen : cfg.strokeHi}" stroke-width="${isPen ? 2 : 6}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="${st === ann ? 1 : 0.45}"/>`;
    }).join("");
    return `<svg class="pdf-annot-preview" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-label="Desenho">${paths}</svg>`;
  },

  // Formas: viram pontos de um traço comum, então salvar, apagar, desfazer e o painel já funcionam.
  // Cada vértice é repetido para os cantos saírem retos no suavizador dos traços.
  buildShapePoints(shape, start, end, wr, keepRatio) {
    const ax = start[0] * wr.width, ay = start[1] * wr.height;
    let bx = end[0] * wr.width, by = end[1] * wr.height;
    if (keepRatio && shape === "arrow") {
      const len = Math.hypot(bx - ax, by - ay);
      const ang = Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) * (Math.PI / 4);
      bx = ax + len * Math.cos(ang); by = ay + len * Math.sin(ang);
    } else if (keepRatio) {
      const side = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      bx = ax + side * Math.sign(bx - ax || 1); by = ay + side * Math.sign(by - ay || 1);
    }
    let pts;
    if (shape === "rect") {
      pts = [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]].flatMap(v => [v, v]);
    } else if (shape === "circle") {
      const cx = (ax + bx) / 2, cy = (ay + by) / 2, rx = Math.abs(bx - ax) / 2, ry = Math.abs(by - ay) / 2;
      pts = Array.from({ length: 49 }, (_, i) => [cx + rx * Math.cos(i / 48 * Math.PI * 2), cy + ry * Math.sin(i / 48 * Math.PI * 2)]);
    } else {
      const len = Math.hypot(bx - ax, by - ay);
      const head = Math.min(16, len * 0.35);
      const ang = Math.atan2(by - ay, bx - ax);
      const wing = turn => [bx - head * Math.cos(ang + turn), by - head * Math.sin(ang + turn)];
      pts = [[ax, ay], [bx, by], wing(0.5), [bx, by], wing(-0.5)].flatMap(v => [v, v]);
    }
    return pts.map(([x, y]) => [+(x / wr.width).toFixed(4), +(y / wr.height).toFixed(4)]);
  },

  // Identifica o estado das marcações, para o refazer só valer logo depois de um desfazer
  getAnnotationsSignature() {
    return `${this.getPdfKey()}|${(APP.currentPdfAnnotations || []).map(a => a.id).join(",")}`;
  },

  async redoStroke() {
    const next = this.strokeRedoStack.pop();
    if (!next) return;
    if (next.expected !== this.getAnnotationsSignature()) {
      this.strokeRedoStack = [];
      return;
    }
    APP.currentPdfAnnotations.push(next.item);
    this.renderPageDraws(next.item.page);
    if (next.item.comment) this.renderPageHighlights(next.item.page);
    await this.persistCurrentPdfAnnotations();
    this.renderPdfContextMenu();
    showToast("Traço refeito.", "info");
  },

  async undoLastStroke() {
    if (this.canUndoErase()) return this.undoErase();
    const list = APP.currentPdfAnnotations || [];
    let lastIdx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].kind === "stroke") { lastIdx = i; break; }
    }
    if (lastIdx < 0) return;
    const page = list[lastIdx].page;
    const [removed] = list.splice(lastIdx, 1);
    this.strokeRedoStack.push({ item: removed, expected: this.getAnnotationsSignature() });
    this.renderPageDraws(page);
    if (removed.comment) this.renderPageHighlights(page);
    await this.persistCurrentPdfAnnotations();
    this.renderPdfContextMenu();
    showToast("Último traço desfeito.", "info");
  }
});
