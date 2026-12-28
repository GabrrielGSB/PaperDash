/* Desenho sobre a página: ferramentas, caneta laser, traços, formas, desfazer e refazer. */
Object.assign(window.PDFViewerParts ||= {}, {
  toggleMarkMode(forceState) {
    if (!this.pdfDoc && forceState !== false) return;
    const next = typeof forceState === "boolean" ? forceState : !APP.pdfMarkMode;
    APP.pdfMarkMode = next;
    if (!next) {
      APP.pendingPdfSelection = null;
      this.activeStroke = null;
      window.getSelection()?.removeAllRanges();
    }
    this.renderToolbar();
    this.renderSelectionPopover();
    if (!next) this.closePdfContextMenu();
    this.syncDrawLayersInteractive();
    showToast(
      next
        ? (APP.pdfMarkTool === "laser"
          ? "Caneta laser ativada — o traço some gradualmente após desenhar."
          : APP.pdfMarkTool === "select"
            ? "Modo de seleção — clique num desenho para mover ou redimensionar."
          : APP.pdfMarkTool === "link"
            ? "Modo de link — clique num ponto da página para criar um link."
          : APP.pdfMarkTool === "draw"
            ? "Modo mão livre ativado — desenhe sobre o PDF (duplo clique no centro para sair)."
            : "Modo de marcação ativado — selecione um trecho para grifar (duplo clique no centro para sair).")
        : "Modo de leitura normal.",
      next ? "success" : "info"
    );
  },

  setMarkTool(tool) {
    if (tool !== "text" && tool !== "draw" && tool !== "laser" && tool !== "select" && tool !== "link") return;
    APP.pdfMarkTool = tool;
    APP.pendingPdfSelection = null;
    this.activeStroke = null;
    window.getSelection()?.removeAllRanges();
    this.renderSelectionPopover();
    this.renderPdfContextMenu();
    this.syncDrawLayersInteractive();
  },

  resetLaserTimersAndReveal() {
    clearTimeout(this.laserHoldTimer);
    clearTimeout(this.laserFadeTimer);
    this.laserHoldTimer = null;
    this.laserFadeTimer = null;
    if (!Array.isArray(this.laserCanvases)) this.laserCanvases = [];
    this.laserCanvases = this.laserCanvases.filter(item => item?.canvas && item.canvas.isConnected);
    this.laserCanvases.forEach(item => {
      item.canvas.style.transition = "none";
      item.canvas.style.opacity = "1";
    });
  },

  restartLaserFadeTimer() {
    this.resetLaserTimersAndReveal();
    if (!this.laserCanvases.length) return;
    this.laserHoldTimer = setTimeout(() => {
      this.laserCanvases = this.laserCanvases.filter(item => item?.canvas && item.canvas.isConnected);
      if (!this.laserCanvases.length) return;
      void this.laserCanvases[0].canvas.offsetWidth;
      this.laserCanvases.forEach(item => {
        item.canvas.style.transition = "opacity 2000ms linear";
        item.canvas.style.opacity = "0";
      });
      this.laserFadeTimer = setTimeout(() => {
        this.clearLaserStrokes();
      }, 2020);
    }, 1000);
  },

  clearLaserStrokes() {
    clearTimeout(this.laserHoldTimer);
    clearTimeout(this.laserFadeTimer);
    this.laserHoldTimer = null;
    this.laserFadeTimer = null;
    if (Array.isArray(this.laserCanvases)) {
      this.laserCanvases.forEach(item => {
        try { item?.canvas?.remove(); } catch (_) { }
      });
    }
    this.laserCanvases = [];
  },

  getOrCreateLaserCanvas(pageNum, wrap, wr, strokeWidthPx) {
    if (!Array.isArray(this.laserCanvases)) this.laserCanvases = [];
    let existing = null;
    this.laserCanvases = this.laserCanvases.filter(item => {
      if (!item?.canvas || !item.canvas.isConnected) return false;
      if (item.wrap === wrap) {
        if (Math.abs(item.width - wr.width) < 1 && Math.abs(item.height - wr.height) < 1) {
          existing = item;
          return true;
        }
        try { item.canvas.remove(); } catch (_) { }
        return false;
      }
      return true;
    });
    if (existing) {
      if (existing.ctx) {
        existing.ctx.strokeStyle = "#ef4444";
        existing.ctx.lineWidth = strokeWidthPx;
        existing.ctx.lineCap = "round";
        existing.ctx.lineJoin = "round";
      }
      return existing;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    canvas.className = "pdf-laser-canvas";
    canvas.width = Math.max(1, Math.round(wr.width * dpr));
    canvas.height = Math.max(1, Math.round(wr.height * dpr));
    canvas.style.opacity = "1";
    wrap.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = strokeWidthPx;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    const entry = { page: pageNum, wrap, canvas, ctx, width: wr.width, height: wr.height };
    this.laserCanvases.push(entry);
    return entry;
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

  buildSmoothSvgPath(points, useCache = true) {
    if (!points || points.length === 0) return "";
    if (useCache && this._strokePathCache) {
      const cached = this._strokePathCache.get(points);
      if (cached !== undefined) return cached;
    }
    let d;
    if (points.length === 1) {
      const [x, y] = points[0];
      d = `M ${x} ${y} L ${x + 0.0005} ${y}`;
    } else {
      d = `M ${points[0][0]} ${points[0][1]}`;
      for (let i = 1; i < points.length - 1; i++) {
        const xc = +((points[i][0] + points[i + 1][0]) / 2).toFixed(5);
        const yc = +((points[i][1] + points[i + 1][1]) / 2).toFixed(5);
        d += ` Q ${points[i][0]} ${points[i][1]}, ${xc} ${yc}`;
      }
      const last = points[points.length - 1];
      d += ` L ${last[0]} ${last[1]}`;
    }
    if (useCache && this._strokePathCache) {
      this._strokePathCache.set(points, d);
    }
    return d;
  },

  renderPageDraws(pageNum, svgOverride = null) {
    const vp = document.getElementById("pdf-viewport");
    const svg = svgOverride || vp?.querySelector(`.pdf-page-wrap[data-page="${pageNum}"] .pdf-draw-layer`);
    if (!svg) return;

    const strokes = (APP.currentPdfAnnotations || []).filter(a => a.kind === "stroke" && a.page === pageNum);
    const zoom = APP.pdfZoom || 1;
    svg.querySelectorAll(":scope > path:not(.pdf-laser-path)").forEach(p => p.remove());
    const firstLaser = svg.querySelector(":scope > path.pdf-laser-path");
    const ns = "http://www.w3.org/2000/svg";

    strokes.forEach(st => {
      const cfg = this.HIGHLIGHT_COLORS[st.color] || this.HIGHLIGHT_COLORS.yellow;
      const isPen = st.style === "pen";
      const baseWidth = typeof st.width === "number" && st.width > 0 ? st.width : (isPen ? 2.4 : 14);
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", this.buildSmoothSvgPath(st.points));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", isPen ? cfg.strokePen : cfg.strokeHi);
      path.setAttribute("stroke-width", String(baseWidth * zoom));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      if (firstLaser) svg.insertBefore(path, firstLaser);
      else svg.appendChild(path);
    });
    this.renderSelectionBox(svg.closest(".pdf-page-wrap"));
  },

  // Miniatura do desenho para o painel de marcações. Traços encostados (ex.: seta feita em duas
  // vezes) aparecem juntos, com o traço do item em destaque e os vizinhos mais apagados.
  strokePreviewSvg(ann) {
    if (!ann.points?.length) return "";
    const wrap = document.querySelector(`#pdf-viewport .pdf-page-wrap[data-page="${Number(ann.page)}"]`);
    const zoom = APP.pdfZoom || 1;
    const W = wrap?.clientWidth ? wrap.clientWidth / zoom : 612;
    const H = wrap?.clientHeight ? wrap.clientHeight / zoom : 792;
    const boxOf = st => {
      const xs = st.points.map(pt => Number(pt[0]) * W);
      const ys = st.points.map(pt => Number(pt[1]) * H);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    let others = (APP.currentPdfAnnotations || [])
      .filter(a => a.kind === "stroke" && a.page === ann.page && a.id !== ann.id && a.points?.length)
      .map(st => ({ st, box: boxOf(st) }));
    const box = boxOf(ann);
    const group = [ann];
    for (let grew = true; grew;) {
      grew = false;
      others = others.filter(o => {
        const [x0, y0, x1, y1] = o.box;
        if (x0 > box[2] + 6 || x1 < box[0] - 6 || y0 > box[3] + 6 || y1 < box[1] - 6) return true;
        box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0);
        box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
        group.unshift(o.st);
        grew = true;
        return false;
      });
    }
    // tamanho mínimo para um ponto ou traço curto não virar um borrão enorme
    const w = Math.max(box[2] - box[0] + 14, 60);
    const h = Math.max(box[3] - box[1] + 14, 30);
    const x = (box[0] + box[2]) / 2 - w / 2;
    const y = (box[1] + box[3]) / 2 - h / 2;
    const paths = group.map(st => {
      const cfg = this.HIGHLIGHT_COLORS[st.color] || this.HIGHLIGHT_COLORS.yellow;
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

  cancelActiveStroke() {
    const st = this.activeStroke;
    if (!st) return;
    this.activeStroke = null;
    if (st.rafId) cancelAnimationFrame(st.rafId);
    if (st.isLaser) {
      this.restartLaserFadeTimer();
    } else {
      try { st.liveCanvas?.remove(); } catch (_) { }
    }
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
    await this.persistCurrentPdfAnnotations();
    this.renderPageDraws(next.item.page);
    this.renderToolbar();
    this.renderPdfContextMenu();
    showToast("Traço refeito.", "info");
  },

  async undoLastStroke() {
    const list = APP.currentPdfAnnotations || [];
    let lastIdx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].kind === "stroke") { lastIdx = i; break; }
    }
    if (lastIdx < 0) return;
    const page = list[lastIdx].page;
    const [removed] = list.splice(lastIdx, 1);
    this.strokeRedoStack.push({ item: removed, expected: this.getAnnotationsSignature() });
    await this.persistCurrentPdfAnnotations();
    this.renderPageDraws(page);
    this.renderPageHighlights(page);
    this.renderToolbar();
    this.renderPdfContextMenu();
    showToast("Último traço desfeito.", "info");
  }
});
