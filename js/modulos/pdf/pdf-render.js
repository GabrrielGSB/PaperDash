/* Desenhar as páginas: uma por vez, a mais perto primeiro, e só as que continuam à vista. As que ficam longe devolvem a memória: uma
   página desenhada ocupa de 10 a 50 MB, e um PDF longo, lido até o fim, enchia um aparelho simples.
   Enquanto a caneta está na tela, o desenho das páginas espera: ele divide com o traço o mesmo tempo de processador. */
Object.assign(window.PDFViewerParts ||= {}, {
  lowMemory: (globalThis.navigator?.deviceMemory || 8) <= 4,
  PAGE_MARGIN: 400, // px além da tela em que uma página já é desenhada
  nearPages: new Set(), // as que estão nessa faixa (Tira longa)
  livePages: new Set(), // as que têm desenho agora
  renderWaits: new Map(), // página → { page, wanted, promise, done }
  rendersOn: false,
  ahead: null, // a próxima página, já pronta: { page, zoom, doc, wrap, ready } (Uma página)
  turnWrap: null,

  // Pontos de uma página, e de todas juntas, no máximo
  pagePixels() { return this.lowMemory ? 8e6 : 12e6; },
  pageBudget() { return this.lowMemory ? 16e6 : 45e6; },

  /* ---------- achar as páginas ---------- */
  pageWraps() {
    return [...document.getElementById("pdf-pages-stage")?.children || []].filter((wrap) => !wrap.classList.contains("pdf-turn-ghost"));
  },
  pageWrap(pageNum) {
    const direct = document.getElementById("pdf-pages-stage")?.children[pageNum - 1]; // na Tira longa, a ordem é a das páginas
    if (direct?.dataset.page === String(pageNum) && !direct.classList.contains("pdf-turn-ghost")) return direct;
    return this.pageWraps().find((wrap) => wrap.dataset.page === String(pageNum)) || null;
  },
  // Largura e altura com zoom de 100%
  pageSize(pageNum) {
    return this.pageWrap(pageNum)?._size || (this.page1Size ? [this.page1Size.width, this.page1Size.height] : [612, 792]);
  },
  // As que estão na tela, com uma folga. Na Tira longa a busca é por metades: centenas de páginas não pesam na rolagem
  wrapsNear(margin = 0) {
    const vp = document.getElementById("pdf-viewport"), all = document.getElementById("pdf-pages-stage")?.children;
    if (!vp || !all) return [];
    if (APP.pdfViewMode !== "scroll") return this.pageWraps();
    const box = vp.getBoundingClientRect(), top = box.top - margin, bottom = box.bottom + margin, near = [];
    let a = 0, b = all.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (all[m].getBoundingClientRect().bottom < top) a = m + 1;
      else b = m;
    }
    for (; a < all.length && all[a].getBoundingClientRect().top <= bottom; a++) near.push(all[a]);
    return near;
  },

  /* ---------- a fila ---------- */
  // force: mesmo que já esteja desenhada; wanted: mesmo que não esteja à vista
  renderPage(pageNum, force = false, wanted = force) {
    if (!this.pdfDoc || !(pageNum >= 1 && pageNum <= this.numPages)) return Promise.resolve();
    if (this.scrubbing && !force) return Promise.resolve(); // a bolinha está só passando; ao parar, settleScrub() desenha as que ficaram à vista
    if (!force && this.renderedPages.has(pageNum)) return Promise.resolve();
    let job = this.renderWaits.get(pageNum);
    if (!job) {
      job = { page: pageNum, wanted: false };
      job.promise = new Promise((done) => { job.done = done; });
      this.renderWaits.set(pageNum, job);
    }
    job.wanted ||= wanted;
    this.runRenders();
    return job.promise;
  },

  nextRender() {
    let best = null;
    for (const job of this.renderWaits.values()) if (!best || Math.abs(job.page - this.currentPage) < Math.abs(best.page - this.currentPage)) best = job;
    return best;
  },

  async runRenders() {
    if (this.rendersOn) return;
    this.rendersOn = true;
    while (this.renderWaits.size) {
      const job = this.nextRender(), doc = this.pdfDoc, wrap = this.pageWrap(job.page);
      const passed = !job.wanted && !!this.observer && APP.pdfViewMode === "scroll" && !this.nearPages.has(job.page); // já saiu da tela
      let again = false;
      if (doc && wrap && !passed) {
        try {
          this.dropFarPages(job.page);
          const ok = await this.renderPageIntoWrap(job.page, wrap);
          if (ok && this.pdfDoc === doc && wrap.isConnected) this.renderedPages.add(job.page);
          else again = true; // interrompida, ou o zoom, a página ou o documento mudou no meio: a volta seguinte vê se ela ainda é precisa
        } catch (err) {
          if (this.pdfDoc !== doc) again = true;
          else console.warn(`Erro na página ${job.page}:`, err);
        }
      }
      if (again) continue;
      this.renderWaits.delete(job.page);
      job.done();
    }
    this.rendersOn = false;
  },

  // A página em desenho para já. Ela volta à fila se ainda for preciso
  stopRender(pageNum) { this.pageWrap(pageNum)?._render?.cancel(); },

  // A pessoa está com a mão na página?
  rendersHeld() {
    return !!(this.activeStroke || this.erasing || this.pinchState) || performance.now() - (this.lastStrokeFinishTime || -Infinity) < 200;
  },
  whenQuiet(go) {
    if (this.rendersHeld()) setTimeout(() => this.whenQuiet(go), 40);
    else go();
  },

  /* ---------- uma página ---------- */
  // Devolve false se foi interrompida ou se o zoom mudou enquanto isso
  async renderPageIntoWrap(pageNum, wrap) {
    const page = await this.pdfDoc.getPage(pageNum), { width, height } = page.getViewport({ scale: 1 });
    wrap._size = [width, height];

    const scale = APP.pdfZoom, viewport = page.getViewport({ scale }), maxDim = 8192;
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2.5, maxDim / Math.max(1, viewport.width), maxDim / Math.max(1, viewport.height), Math.sqrt(this.pagePixels() / Math.max(1, viewport.width * viewport.height))));
    const canvas = document.createElement("canvas"), drop = () => { canvas.width = canvas.height = 0; };
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    const ctx = canvas.getContext("2d", { alpha: false }); // a página é opaca: o navegador não a mistura com o que está atrás
    if (!ctx) throw new Error("Sem memória para desenhar a página.");

    wrap._render?.cancel();
    const task = wrap._render = page.render({ canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
    task.onContinue = (go) => this.whenQuiet(go);
    try {
      await task.promise;
    } catch (err) {
      drop();
      if (err?.name === "RenderingCancelledException") return false;
      throw err;
    } finally {
      if (wrap._render === task) wrap._render = null;
    }
    if (Math.abs(scale - APP.pdfZoom) > 0.02) {
      drop();
      return false;
    }

    wrap.style.width = `${Math.floor(viewport.width)}px`;
    wrap.style.height = `${Math.floor(viewport.height)}px`;

    const highlightLayerDiv = document.createElement("div");
    highlightLayerDiv.className = "pdf-highlight-layer";

    const drawSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawSvg.setAttribute("class", "pdf-draw-layer");
    drawSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    drawSvg.setAttribute("preserveAspectRatio", "none");
    drawSvg.setAttribute("data-drawing", this.drawLayerMode());
    drawSvg._size = [width, height];

    const textLayerDiv = document.createElement("div");
    textLayerDiv.className = "textLayer";
    textLayerDiv.style.setProperty("--scale-factor", String(viewport.scale));

    const old = [...wrap.children].filter((el) => el.tagName === "CANVAS");
    wrap._text?.cancel?.();
    wrap.replaceChildren(canvas, highlightLayerDiv, drawSvg, textLayerDiv);
    for (const c of old) c.width = c.height = 0;
    Object.assign(wrap, { _page: page, _zoom: scale, _pixels: canvas.width * canvas.height });
    if (wrap.isConnected) this.livePages.add(pageNum);

    this.renderPageHighlights(pageNum, highlightLayerDiv);
    this.renderPageDraws(pageNum, drawSvg);
    if (APP.pdfSearchQuery) this.highlightPageText(textLayerDiv, pageNum);
    this.whenStill(() => this.addTextLayer(page, viewport, wrap, textLayerDiv));
    return true;
  },

  // O texto que se seleciona vem depois que a rolagem para: a página já aparece sem ele, e ninguém seleciona rolando
  lastScrollAt: -Infinity,
  whenStill(go) {
    if (this.rendersHeld() || performance.now() - this.lastScrollAt < 150) setTimeout(() => this.whenStill(go), 60);
    else go();
  },

  async addTextLayer(page, viewport, wrap, layer) {
    if (layer.parentElement !== wrap) return; // a página já saiu, ou foi desenhada de novo
    try {
      const task = wrap._text = window.pdfjsLib.renderTextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport, textDivs: [] });
      await task?.promise;
    } catch (err) {
      if (layer.parentElement === wrap && err?.name !== "AbortException") console.warn("TextLayer aviso:", err);
    }
  },

  /* ---------- devolver a memória ---------- */
  // Zerar o canvas libera na hora; só tirá-lo da página pode demorar
  freeCanvases(root) { for (const canvas of root?.querySelectorAll("canvas") || []) canvas.width = canvas.height = 0; },

  // Um texto selecionado, uma área em escolha ou um traço prendem a página
  isPageBusy(pageNum, wrap) {
    if ([APP.pendingPdfSelection?.page, this.areaDraft?.page, this.activeStroke?.page].includes(pageNum)) return true;
    const picked = window.getSelection?.();
    return !!picked && picked.rangeCount > 0 && !picked.isCollapsed && picked.containsNode(wrap, true);
  },

  releasePage(pageNum, wrap = this.pageWrap(pageNum)) {
    this.renderedPages.delete(pageNum);
    this.livePages.delete(pageNum);
    if (!wrap) return;
    wrap._render?.cancel();
    wrap._text?.cancel?.();
    this.freeCanvases(wrap);
    wrap.innerHTML = `<div class="w-full h-full flex items-center justify-center text-xs text-slate-500 bg-white">Página ${pageNum}</div>`;
    try { wrap._page?.cleanup(); } catch (_) { /* o documento já fechou */ }
    wrap._page = wrap._text = null;
    wrap._pixels = 0;
  },

  // Passou do limite: saem as mais distantes. As que estão à vista ficam sempre. next: a que vai ser desenhada agora
  dropFarPages(next = 0) {
    if (APP.pdfViewMode !== "scroll") return;
    const size = (p) => this.pageWrap(p)?._pixels || 0;
    let total = next ? Math.max(0, ...[...this.livePages].map(size)) : 0; // a nova deve ter o tamanho das outras
    for (const p of this.livePages) total += size(p);
    if (total <= this.pageBudget()) return;
    for (const p of [...this.livePages].sort((a, b) => Math.abs(b - this.currentPage) - Math.abs(a - this.currentPage))) {
      if (total <= this.pageBudget()) return;
      const wrap = this.pageWrap(p);
      if (p === next || this.nearPages.has(p) || this.isPageBusy(p, wrap)) continue;
      total -= size(p);
      this.releasePage(p, wrap);
    }
  },

  // Tudo o que estava desenhado: o documento, o modo ou o tamanho da página vai mudar
  resetRenders() {
    this.dropAhead();
    this.turnWrap?._render?.cancel();
    this.turnWrap = null;
    for (const job of this.renderWaits.values()) job.wanted = false;
    for (const wrap of this.pageWraps()) { wrap._render?.cancel(); wrap._text?.cancel?.(); }
    this.freeCanvases(document.getElementById("pdf-viewport"));
    this.renderedPages.clear();
    this.livePages.clear();
    this.nearPages.clear();
  },

  /* ---------- a próxima página, no modo Uma página ---------- */
  // Fica pronta enquanto a pessoa lê, e a passagem é imediata
  prepareAhead(dir = 1) {
    clearTimeout(this.aheadTimer);
    if (APP.pdfViewMode !== "single" || (this.lowMemory && APP.pdfZoom > 1.6)) return;
    this.aheadTimer = setTimeout(() => this.whenQuiet(() => {
      const page = this.currentPage + dir;
      if (!this.pdfDoc || APP.pdfViewMode !== "single" || page < 1 || page > this.numPages || !this.isPanelVisible()) return;
      if (this.ahead?.page === page && this.ahead.zoom === APP.pdfZoom && this.ahead.doc === this.pdfDoc) return;
      this.dropAhead();
      const wrap = this.newTurnWrap(page);
      this.ahead = { page, zoom: APP.pdfZoom, doc: this.pdfDoc, wrap, ready: this.renderPageIntoWrap(page, wrap).catch(() => false) };
    }), 350);
  },
  dropAhead() {
    clearTimeout(this.aheadTimer);
    const ahead = this.ahead;
    this.ahead = null;
    if (!ahead) return;
    ahead.wrap._render?.cancel();
    ahead.wrap._text?.cancel?.();
    this.freeCanvases(ahead.wrap);
  },
  // A página que estava pronta, com as marcações de agora; ou null
  async takeAhead(page) {
    const ahead = this.ahead;
    if (!ahead || ahead.page !== page || ahead.zoom !== APP.pdfZoom || ahead.doc !== this.pdfDoc) return null;
    this.ahead = null;
    this.turnWrap = ahead.wrap;
    if (!(await ahead.ready)) return null;
    const { wrap } = ahead, part = (name) => wrap.querySelector(`:scope > .${name}`), svg = part("pdf-draw-layer");
    svg.setAttribute("data-drawing", this.drawLayerMode());
    this.renderPageHighlights(page, part("pdf-highlight-layer"));
    this.renderPageDraws(page, svg);
    this.highlightPageText(part("textLayer"), page);
    return wrap;
  },
  newTurnWrap(page) {
    const wrap = document.createElement("div");
    wrap.className = "pdf-page-wrap border border-slate-200 dark:border-slate-800 shrink-0 relative z-10";
    wrap.dataset.page = String(page);
    return wrap;
  }
});
