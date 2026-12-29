/* O traço enquanto é feito: caneta, marca-texto, formas e laser. Como na Lousa, ele nasce em uma tela só, do tamanho do leitor, que é
   sempre a mesma: uma tela nova por traço, do tamanho da página ampliada, gastava memória e atrasava o começo de cada letra.

   A cada quadro só a ponta muda. O que já está firme fica como está; o retângulo da ponta é limpo, os pedaços do traço que passam por
   ele voltam, e a ponta é desenhada de novo, até onde a caneta está. Com caneta ou dedo depressa, ela vai um pouco além, para onde o
   navegador calcula que a caneta estará quando o quadro aparecer. Essa previsão nunca entra na marcação.

   Os pontos vão de 0 a 1 na página; as contas de tela são em pontos da tela de desenho. */
Object.assign(window.PDFViewerParts ||= {}, {
  INK_DPR: 1.5, // nitidez da tela ao vivo; a marcação pronta sai na nitidez do aparelho
  INK_CHUNK: 16, // trechos por pedaço do traço
  INK_STEP: 1.5, // px: um movimento menor que isto não vira ponto, só leva a ponta
  _inks: {}, // "ink" e "laser" → { canvas, ctx, fast, box, dpr, strokes }
  laserHoldTimer: null,
  laserFadeTimer: null,

  /* ---------- a tela ---------- */
  // fast: com caneta, o navegador mostra o traço sem esperar o resto da página
  inkCanvas(kind, fast) {
    const vp = document.getElementById("pdf-viewport"), host = vp?.parentElement;
    if (!host) return null;
    let ink = this._inks[kind];
    if (!ink || ink.canvas.parentElement !== host || ink.fast !== fast) {
      const strokes = ink?.strokes || [];
      if (ink) this.freeInk(kind);
      const canvas = document.createElement("canvas");
      canvas.className = `pdf-live-ink${kind === "laser" ? ` is-laser${this.lowMemory ? " is-lite" : ""}` : ""}`;
      ink = this._inks[kind] = { canvas, ctx: canvas.getContext("2d", { desynchronized: fast }), fast, strokes };
      host.appendChild(canvas);
    }
    this.fitInk(ink, vp);
    ink.canvas.style.display = "";
    return ink;
  },

  // Do tamanho do leitor. Mudar o tamanho de um canvas o limpa e pede memória nova: só quando precisa
  fitInk(ink, vp = document.getElementById("pdf-viewport")) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.INK_DPR), w = Math.max(1, Math.round(vp.clientWidth * dpr)), h = Math.max(1, Math.round(vp.clientHeight * dpr));
    if (ink.canvas.width !== w) ink.canvas.width = w;
    if (ink.canvas.height !== h) ink.canvas.height = h;
    ink.box = vp.getBoundingClientRect();
    ink.dpr = dpr;
    const css = `${vp.offsetLeft}|${vp.offsetTop}|${vp.clientWidth}|${vp.clientHeight}`;
    if (ink.css === css) return;
    ink.css = css;
    Object.assign(ink.canvas.style, { left: `${vp.offsetLeft}px`, top: `${vp.offsetTop}px`, width: `${vp.clientWidth}px`, height: `${vp.clientHeight}px` });
  },

  // Devolve a memória na hora: alguns navegadores demoram a recolher um canvas que saiu da página
  freeInk(kind) {
    const ink = this._inks[kind];
    if (!ink) return;
    delete this._inks[kind];
    ink.canvas.remove();
    ink.canvas.width = ink.canvas.height = 0;
  },

  // Some no mesmo quadro em que a marcação pronta aparece. Limpar o canvas aqui faria o traço piscar
  hideInk() {
    const ink = this._inks.ink;
    if (!ink) return;
    ink.canvas.style.display = "none";
    ink.strokes = [];
  },

  /* ---------- o traço ---------- */
  // look: { color, opacity, width (com zoom de 100%) }
  startInk(kind, wrap, look, fast) {
    const ink = this.inkCanvas(kind, fast), st = { ink, wrap, ...look, points: [], raw: null, guess: [], chunks: [], done: 0, tip: null, rafId: 0, movedAt: 0 };
    if (!ink) return st;
    if (kind === "ink") {
      ink.strokes = [];
      ink.ctx?.clearRect(0, 0, ink.canvas.width, ink.canvas.height);
      if (ink.opacity !== look.opacity) ink.canvas.style.opacity = String(ink.opacity = look.opacity);
    }
    ink.strokes.push(st);
    this.aimInk(st);
    return st;
  },

  // Onde a página está agora na tela de desenho. Vale a camada dos traços prontos: a página tem uma borda, que não conta
  aimInk(st) {
    const rect = st.rect = (st.wrap.querySelector(":scope > .pdf-draw-layer") || st.wrap).getBoundingClientRect();
    if (!st.ink) return;
    const { box, dpr, canvas } = st.ink;
    Object.assign(st, { sx: rect.width * dpr, sy: rect.height * dpr, ox: (rect.left - box.left) * dpr, oy: (rect.top - box.top) * dpr, line: st.width * (APP.pdfZoom || 1) * dpr });
    st.clip = [Math.max(0, Math.floor(st.ox)), Math.max(0, Math.floor(st.oy)), Math.min(canvas.width, Math.ceil(st.ox + st.sx)), Math.min(canvas.height, Math.ceil(st.oy + st.sy))];
  },

  // Onde um evento cai na página, de 0 a 1
  inkPoint(st, x, y) {
    const { rect } = st, at = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1e5) / 1e5;
    return [at((x - rect.left) / rect.width), at((y - rect.top) / rect.height)];
  },
  inkGap(st, a, b) { return Math.hypot((a[0] - b[0]) * st.rect.width, (a[1] - b[1]) * st.rect.height); },

  // samples: os movimentos que o navegador juntou em um evento; ahead: os que ele prevê
  feedInk(st, samples, ahead = []) {
    const from = st.raw || st.points[0];
    for (const ev of samples) {
      const p = this.inkPoint(st, ev.clientX, ev.clientY), last = st.points[st.points.length - 1];
      st.raw = p;
      if (!last || this.inkGap(st, p, last) >= this.INK_STEP) st.points.push(p);
    }
    st.movedAt = performance.now();
    st.guess = [];
    const moved = from ? this.inkGap(st, st.raw, from) : 0;
    if (moved < 5) return; // devagar, a ponta já acompanha, e a previsão só tremeria
    for (const ev of ahead) {
      const p = this.inkPoint(st, ev.clientX, ev.clientY);
      if (this.inkGap(st, p, st.raw) > Math.min(moved, 28)) break;
      st.guess.push(p);
    }
  },

  queueInk(st) {
    if (st.rafId) return;
    st.rafId = requestAnimationFrame(() => {
      st.rafId = 0;
      if (st.shape) return this.drawInkShape(st);
      this.drawInk(st);
      if (!st.guess.length) return;
      if (performance.now() - st.movedAt > 40) st.guess = []; // a caneta parou: a previsão sai da tela
      this.queueInk(st);
    });
  },

  inkX: (st, p) => p[0] * st.sx + st.ox,
  inkY: (st, p) => p[1] * st.sy + st.oy,

  // Os trechos de `from` a `to`. O trecho k faz a curva no ponto k, do meio do anterior ao meio do seguinte, como na marcação pronta
  traceInk(ctx, st, from, to) {
    const p = st.points, x = (i) => this.inkX(st, p[i]), y = (i) => this.inkY(st, p[i]);
    ctx.beginPath();
    if (from === 1) ctx.moveTo(x(0), y(0));
    else ctx.moveTo((x(from - 1) + x(from)) / 2, (y(from - 1) + y(from)) / 2);
    for (let k = from; k <= to; k++) ctx.quadraticCurveTo(x(k), y(k), (x(k) + x(k + 1)) / 2, (y(k) + y(k + 1)) / 2);
    ctx.stroke();
  },

  // O pedaço passa pelo retângulo?
  inkTouches(st, { box }, [x0, y0, x1, y1]) {
    const r = st.line / 2 + 2;
    return box[0] * st.sx + st.ox - r <= x1 && box[2] * st.sx + st.ox + r >= x0 && box[1] * st.sy + st.oy - r <= y1 && box[3] * st.sy + st.oy + r >= y0;
  },

  styleInk(ctx, st) {
    ctx.strokeStyle = st.color;
    ctx.lineWidth = st.line;
    ctx.lineCap = ctx.lineJoin = "round";
  },

  // Limpa o retângulo da ponta e devolve os pedaços firmes que passam por ele
  wipeInkTip(ctx, st) {
    if (!st.tip) return;
    const [x0, y0, x1, y1] = st.tip;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    for (const other of st.ink.strokes) {
      this.styleInk(ctx, other);
      for (const chunk of other.chunks) if (this.inkTouches(other, chunk, st.tip)) this.traceInk(ctx, other, chunk.from, chunk.to);
    }
    ctx.restore();
    st.tip = null;
  },

  // Guarda o retângulo em que a ponta foi desenhada. spots: pontos na tela de desenho
  keepInkTip(st, spots) {
    const r = st.line / 2 + 2, xs = spots.map((s) => s[0]), ys = spots.map((s) => s[1]), [cx0, cy0, cx1, cy1] = st.clip;
    const tip = [Math.max(cx0, Math.floor(Math.min(...xs) - r)), Math.max(cy0, Math.floor(Math.min(...ys) - r)), Math.min(cx1, Math.ceil(Math.max(...xs) + r)), Math.min(cy1, Math.ceil(Math.max(...ys) + r))];
    st.tip = tip[2] > tip[0] && tip[3] > tip[1] ? tip : null;
  },

  clipInk(ctx, [x0, y0, x1, y1]) {
    ctx.beginPath();
    ctx.rect(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    ctx.clip();
  },

  // Um quadro do traço
  drawInk(st) {
    const ctx = st.ink?.ctx, p = st.points, n = p.length;
    if (!ctx || !n) return;
    ctx.save();
    this.clipInk(ctx, st.clip);
    this.wipeInkTip(ctx, st);
    this.styleInk(ctx, st);

    // O que não depende mais dos próximos pontos fica firme
    const from = st.done + 1, to = n - 2;
    if (to >= from) {
      this.traceInk(ctx, st, from, to);
      for (let k = from; k <= to; k++) {
        let chunk = st.chunks[st.chunks.length - 1];
        if (!chunk || chunk.to - chunk.from + 1 >= this.INK_CHUNK) st.chunks.push(chunk = { from: k, to: k, box: [Infinity, Infinity, -Infinity, -Infinity] });
        chunk.to = k;
        for (const q of [p[k - 1], p[k], p[k + 1]]) chunk.box = [Math.min(chunk.box[0], q[0]), Math.min(chunk.box[1], q[1]), Math.max(chunk.box[2], q[0]), Math.max(chunk.box[3], q[1])];
      }
      st.done = to;
    }

    // A ponta: do fim da parte firme até a caneta
    const last = p[n - 1], ahead = [...(n > 1 ? [last] : []), ...(st.raw && st.raw !== last ? [st.raw] : []), ...st.guess];
    if (ahead.length) {
      const at = (q) => [this.inkX(st, q), this.inkY(st, q)], spots = ahead.map(at), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const start = n > 2 ? mid(at(p[n - 2]), spots[0]) : at(p[0]);
      ctx.beginPath();
      ctx.moveTo(...start);
      for (let i = 0; i < spots.length - 1; i++) ctx.quadraticCurveTo(...spots[i], ...mid(spots[i], spots[i + 1]));
      ctx.lineTo(...spots[spots.length - 1]);
      ctx.stroke();
      this.keepInkTip(st, [start, ...spots]);
    }
    ctx.restore();
  },

  // Uma forma muda inteira a cada quadro
  drawInkShape(st) {
    const ctx = st.ink?.ctx, points = st.shapePoints;
    if (!ctx || !points?.length) return;
    ctx.save();
    this.clipInk(ctx, st.clip);
    this.wipeInkTip(ctx, st);
    this.styleInk(ctx, st);
    const spots = points.map((p) => [this.inkX(st, p), this.inkY(st, p)]);
    ctx.beginPath();
    spots.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x, y));
    ctx.stroke();
    ctx.restore();
    this.keepInkTip(st, spots);
  },

  // A página andou ou mudou de tamanho por baixo de um traço, ou do laser que ainda não sumiu: tudo é refeito no lugar novo
  realignInk() {
    if (this.inkMoveRaf || !Object.values(this._inks).some((ink) => ink.strokes.length)) return;
    this.inkMoveRaf = requestAnimationFrame(() => {
      this.inkMoveRaf = 0;
      for (const ink of Object.values(this._inks)) {
        ink.strokes = ink.strokes.filter((st) => st.wrap.isConnected);
        if (!ink.strokes.length || !ink.ctx) continue;
        this.fitInk(ink);
        ink.ctx.clearRect(0, 0, ink.canvas.width, ink.canvas.height);
        for (const st of ink.strokes) {
          this.aimInk(st);
          st.tip = null;
          ink.ctx.save();
          this.clipInk(ink.ctx, st.clip);
          this.styleInk(ink.ctx, st);
          for (const chunk of st.chunks) this.traceInk(ink.ctx, st, chunk.from, chunk.to);
          ink.ctx.restore();
          if (st.shape) this.drawInkShape(st);
          else this.drawInk(st);
        }
      }
    });
  },

  /* ---------- a cor ---------- */
  // Igual à da marcação pronta, para o traço não mudar de cor ao soltar. A transparência é da tela inteira: o traço não escurece onde se cruza
  inkLook(color, style) {
    const cfg = this.colorCfg(color);
    if (style === "pen") return { color: cfg.strokePen, opacity: 1 };
    const soft = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/.exec(cfg.strokeHi);
    return soft ? { color: `rgb(${soft[1]}, ${soft[2]}, ${soft[3]})`, opacity: Number(soft[4]) } : { color: cfg.strokePen, opacity: 0.38 };
  },

  /* ---------- os gestos ---------- */
  bindDrawing(vp) {
    vp.addEventListener("pointerdown", (e) => this.beginStroke(e));
    vp.addEventListener("pointermove", (e) => this.moveStroke(e));
    vp.addEventListener("pointerup", (e) => this.finishStroke(e));
    vp.addEventListener("pointercancel", (e) => this.finishStroke(e));
    vp.addEventListener("scroll", () => this.realignInk(), { passive: true });
  },

  beginStroke(e) {
    if (!APP.pdfMarkMode || !["draw", "laser"].includes(APP.pdfMarkTool) || !this.pdfDoc) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (this.activeStroke?.pointerType === "pen" && e.pointerType !== "pen") return; // a mão apoiada não corta o traço da caneta
    const svg = e.target.closest(".pdf-draw-layer"), wrap = svg?.closest(".pdf-page-wrap");
    if (!wrap) return;
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (_) { }

    const laser = APP.pdfMarkTool === "laser", shape = !laser && this.activeShape ? this.activeShape : null, style = shape ? "pen" : APP.pdfDrawStyle;
    if (laser) this.resetLaserTimersAndReveal();
    const look = laser ? { color: "#ef4444", opacity: 1, width: this.getDrawStrokeWidth("laser") } : { ...this.inkLook(APP.pdfHighlightColor, style), width: this.getDrawStrokeWidth(style) };
    const st = this.startInk(laser ? "laser" : "ink", wrap, look, !laser && e.pointerType === "pen");
    if (!(st.rect?.width > 0 && st.rect.height > 0)) {
      if (!laser) this.hideInk();
      return;
    }
    st.points.push(this.inkPoint(st, e.clientX, e.clientY));
    this.activeStroke = Object.assign(st, { shape, style, svg, isLaser: laser, pointerId: e.pointerId, pointerType: e.pointerType, page: parseInt(wrap.dataset.page, 10), startClient: { x: e.clientX, y: e.clientY }, maxDistPx: 0 });
  },

  moveStroke(e) {
    const st = this.activeStroke;
    if (!st || e.pointerId !== st.pointerId) return;
    const joined = e.getCoalescedEvents?.() || [], samples = joined.length ? joined : [e];
    for (const ev of samples) st.maxDistPx = Math.max(st.maxDistPx, Math.hypot(ev.clientX - st.startClient.x, ev.clientY - st.startClient.y));
    if (st.shape) st.shapePoints = this.buildShapePoints(st.shape, st.points[0], this.inkPoint(st, e.clientX, e.clientY), st.rect, e.shiftKey);
    else this.feedInk(st, samples, e.pointerType === "mouse" ? [] : e.getPredictedEvents?.() || []);
    this.queueInk(st);
  },

  finishStroke(e) {
    const st = this.activeStroke;
    if (!st || e.pointerId !== st.pointerId) return;
    this.activeStroke = null;
    cancelAnimationFrame(st.rafId);
    st.rafId = 0;
    st.guess = [];
    try { st.svg.releasePointerCapture(e.pointerId); } catch (_) { }
    // O traço acaba onde a caneta saiu. Em um cancelamento, a posição que vem no evento não vale
    const end = !st.shape && (e.type === "pointerup" ? this.inkPoint(st, e.clientX, e.clientY) : st.raw), last = st.points[st.points.length - 1];
    if (end && this.inkGap(st, end, last) >= 0.5) st.points.push(end);
    st.raw = null;
    this.lastStrokeFinishTime = performance.now();

    if (st.isLaser) {
      if (st.points.length === 1) st.points.push([st.points[0][0] + 0.0005, st.points[0][1]]); // um toque deixa um ponto
      this.drawInk(st);
      return this.restartLaserFadeTimer();
    }
    if (st.maxDistPx < 6 || (st.shape ? !st.shapePoints : st.points.length < 2)) {
      this.lastStrokeFinishTime = 0; // foi um clique
      return this.hideInk();
    }

    const item = {
      id: "hl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      kind: "stroke",
      page: st.page,
      // Ampliado, o desvio aceito diminui junto: a letra pequena não perde a forma
      points: st.shape ? st.shapePoints : this.simplifyPdfPoints(st.points, Math.min(0.0012, 1 / st.rect.width)),
      color: APP.pdfHighlightColor,
      style: st.style,
      width: st.width,
      ...(st.shape ? { shape: st.shape } : {}),
      comment: "",
      createdAt: new Date().toISOString()
    };
    APP.currentPdfAnnotations.push(item);
    this.renderPageDraws(item.page);
    this.hideInk();
    this.persistSoon();
  },

  cancelActiveStroke() {
    this.finishErase(true);
    if (this.areaDrag) this.clearAreaDraft();
    const st = this.activeStroke;
    if (!st) return;
    this.activeStroke = null;
    cancelAnimationFrame(st.rafId);
    if (st.isLaser) this.restartLaserFadeTimer();
    else this.hideInk();
  },

  /* ---------- laser ---------- */
  resetLaserTimersAndReveal() {
    clearTimeout(this.laserHoldTimer);
    clearTimeout(this.laserFadeTimer);
    const canvas = this._inks.laser?.canvas;
    if (canvas) Object.assign(canvas.style, { transition: "none", opacity: "1" });
  },

  restartLaserFadeTimer() {
    this.resetLaserTimersAndReveal();
    if (!this._inks.laser) return;
    this.laserHoldTimer = setTimeout(() => {
      const canvas = this._inks.laser?.canvas;
      if (!canvas) return;
      void canvas.offsetWidth;
      Object.assign(canvas.style, { transition: "opacity 2000ms linear", opacity: "0" });
      this.laserFadeTimer = setTimeout(() => this.clearLaserStrokes(), 2020);
    }, 1000);
  },

  clearLaserStrokes() {
    clearTimeout(this.laserHoldTimer);
    clearTimeout(this.laserFadeTimer);
    this.freeInk("laser");
  }
});
