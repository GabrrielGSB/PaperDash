/* As páginas: montar, desenhar, ir de uma a outra e o zoom. */
Object.assign(window.PDFViewerParts ||= {}, {
  async ensureRendered(forceReload = false) {
    this.renderHeaderIndicator();
    this.renderToolbar();

    if (!APP.currentPdfRecord) {
      this.renderEmptyUpload();
      return;
    }

    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;

    if (!window.pdfjsLib) {
      vp.innerHTML = `
        <div class="max-w-md mx-auto my-10 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <div class="text-sm font-bold text-slate-900 dark:text-white">Leitor PDF.js indisponível offline</div>
          <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            O arquivo <strong>${escapeHtml(APP.currentPdfRecord.fileName)}</strong> está salvo no seu <code class="font-mono">IndexedDB</code>, mas a biblioteca PDF.js precisa de conexão para carregar nesta versão de arquivo único.
          </p>
          <div class="flex items-center justify-center gap-2">
            <button onclick="PDFViewer.ensureRendered(true)" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 text-white">Tentar novamente</button>
            <button onclick="triggerPdfUpload()" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">Trocar PDF</button>
          </div>
        </div>
      `;
      return;
    }

    const key = `${APP.currentPdfRecord.updatedAt}_${APP.currentPdfRecord.size}`;
    if (!forceReload && this.pdfDoc && this.renderedKey === key && vp.querySelector(".pdf-page-wrap")) {
      if (APP.pdfFitWidth) this.onViewportResized();
      return;
    }

    vp.innerHTML = `<div class="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Carregando páginas do PDF...</div>`;

    try {
      this.ensureWorker();
      if (this.pdfDoc) {
        try { await this.pdfDoc.destroy(); } catch (_) { }
      }
      const copy = new Uint8Array(APP.currentPdfRecord.data.slice(0));
      const loadingTask = window.pdfjsLib.getDocument({ data: copy });
      this.pdfDoc = await loadingTask.promise;
      this.numPages = this.pdfDoc.numPages;
      const p1 = await this.pdfDoc.getPage(1);
      const vp1 = p1.getViewport({ scale: 1 });
      this.page1Size = { width: vp1.width, height: vp1.height };
      this.renderedKey = key;
      if (this.currentPage > this.numPages) this.currentPage = 1;
      await this.buildPageContainers();
    } catch (err) {
      console.error("Erro ao abrir PDF com PDF.js:", err);
      vp.innerHTML = `
        <div class="max-w-md mx-auto my-10 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 text-center space-y-3">
          <div class="text-sm font-bold text-rose-600 dark:text-rose-400">Erro ao renderizar PDF</div>
          <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(err.message || "Arquivo inválido ou corrompido.")}</p>
          <button onclick="triggerPdfUpload()" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 text-white">Carregar outro PDF</button>
        </div>
      `;
    }
  },

  getVisiblePagesForMode() {
    if (!this.numPages) return [];
    if (APP.pdfViewMode === "single") {
      return [Math.max(1, Math.min(this.numPages, this.currentPage))];
    }
    if (APP.pdfViewMode === "double") {
      const cur = Math.max(1, Math.min(this.numPages, this.currentPage));
      const left = cur % 2 === 1 ? cur : cur - 1;
      return left + 1 <= this.numPages ? [left, left + 1] : [left];
    }
    return Array.from({ length: this.numPages }, (_, idx) => idx + 1);
  },

  computeBaseScaleSync() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp || !this.pdfDoc || !this.page1Size) return APP.pdfZoom || 1;
    const isDouble = APP.pdfViewMode === "double" && this.numPages > 1;
    const availWidth = isDouble
      ? Math.max(240, (vp.clientWidth - 52) / 2)
      : Math.max(260, vp.clientWidth - 36);
    this.lastViewportWidth = vp.clientWidth;
    if (APP.pdfFitWidth) {
      const minZoom = isDouble ? 0.35 : 0.5;
      APP.pdfZoom = Math.min(2.2, Math.max(minZoom, availWidth / this.page1Size.width));
    }
    return APP.pdfZoom;
  },

  async buildPageContainers(preserveScroll = false) {
    const vp = document.getElementById("pdf-viewport");
    if (!vp || !this.pdfDoc) return;
    vp.style.touchAction = "pan-x pan-y";

    if (!this.page1Size) {
      const p1 = await this.pdfDoc.getPage(1);
      const vp1 = p1.getViewport({ scale: 1 });
      this.page1Size = { width: vp1.width, height: vp1.height };
    }

    if (this.observer) this.observer.disconnect();
    this.renderedPages.clear();
    this.renderingPages.clear();

    const scale = this.computeBaseScaleSync();
    this.renderedZoom = scale;
    this.renderToolbar();

    vp.innerHTML = "";
    const stage = document.createElement("div");
    stage.id = "pdf-pages-stage";
    if (APP.pdfViewMode === "double") {
      stage.className = "flex items-start justify-center gap-4 w-max min-w-full";
    } else if (APP.pdfViewMode === "single") {
      stage.className = "relative flex flex-col items-center";
    } else {
      stage.className = "space-y-4";
    }

    const pageW = Math.floor(this.page1Size.width * scale);
    const pageH = Math.floor(this.page1Size.height * scale);
    const pagesToBuild = this.getVisiblePagesForMode();

    for (const i of pagesToBuild) {
      const wrap = document.createElement("div");
      wrap.className = "pdf-page-wrap border border-slate-200 dark:border-slate-800 shrink-0";
      wrap.dataset.page = String(i);
      wrap.style.width = `${pageW}px`;
      wrap.style.height = `${pageH}px`;
      wrap.innerHTML = `<div class="w-full h-full flex items-center justify-center text-xs text-slate-400 bg-white">Página ${i}</div>`;
      stage.appendChild(wrap);
    }
    vp.appendChild(stage);

    if (APP.pdfViewMode === "scroll") {
      this.observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const p = parseInt(entry.target.dataset.page, 10);
            this.renderPage(p);
          }
        });
      }, { root: vp, rootMargin: "250px 0px" });

      vp.querySelectorAll(".pdf-page-wrap").forEach(el => this.observer.observe(el));

      vp.onscroll = () => {
        if (this.scrollTimer) return;
        this.scrollTimer = requestAnimationFrame(() => {
          this.scrollTimer = null;
          this.syncCurrentPageFromScroll();
        });
      };

      if (!preserveScroll) {
        await this.renderPage(this.currentPage);
        if (this.currentPage > 1) {
          this.scrollToPage(this.currentPage, false);
        }
      }
    } else {
      vp.onscroll = null;
      if (!preserveScroll) vp.scrollTop = 0;
      await Promise.all(pagesToBuild.map(p => this.renderPage(p)));
    }
  },

  async renderPageIntoWrap(pageNum, wrap) {
    const page = await this.pdfDoc.getPage(pageNum);
    const unscaled = page.getViewport({ scale: 1 });
    wrap.dataset.unscaledW = String(unscaled.width);
    wrap.dataset.unscaledH = String(unscaled.height);

    const scale = APP.pdfZoom;
    const viewport = page.getViewport({ scale });
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const maxDim = 8192;
    const maxArea = 12000000;
    const dimLimit = Math.min(maxDim / Math.max(1, viewport.width), maxDim / Math.max(1, viewport.height));
    const areaLimit = Math.sqrt(maxArea / Math.max(1, viewport.width * viewport.height));
    const dpr = Math.max(0.5, Math.min(rawDpr, dimLimit, areaLimit));

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);

    await page.render({
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
    }).promise;

    if (Math.abs(scale - APP.pdfZoom) > 0.02) return false;

    wrap.style.width = `${Math.floor(viewport.width)}px`;
    wrap.style.height = `${Math.floor(viewport.height)}px`;

    const highlightLayerDiv = document.createElement("div");
    highlightLayerDiv.className = "pdf-highlight-layer";

    const drawSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawSvg.setAttribute("class", "pdf-draw-layer");
    drawSvg.setAttribute("viewBox", "0 0 1 1");
    drawSvg.setAttribute("preserveAspectRatio", "none");
    drawSvg.setAttribute("data-drawing", !APP.pdfMarkMode || APP.pdfMarkTool === "text" ? "false" : APP.pdfMarkTool === "select" ? "select" : "true");

    const textLayerDiv = document.createElement("div");
    textLayerDiv.className = "textLayer";
    textLayerDiv.style.setProperty("--scale-factor", String(viewport.scale));

    wrap.replaceChildren(canvas, highlightLayerDiv, drawSvg, textLayerDiv);
    this.renderPageHighlights(pageNum, highlightLayerDiv);
    this.renderPageDraws(pageNum, drawSvg);

    try {
      const textDivs = [];
      const task = window.pdfjsLib.renderTextLayer({
        textContentSource: page.streamTextContent(),
        container: textLayerDiv,
        viewport,
        textDivs
      });
      if (task && task.promise) await task.promise;
      if (APP.pdfSearchQuery) this.highlightPageText(textLayerDiv, pageNum);
    } catch (txtErr) {
      console.warn("TextLayer aviso:", txtErr);
    }
    return true;
  },

  async renderPage(pageNum, force = false) {
    if (!this.pdfDoc || pageNum < 1 || pageNum > this.numPages) return;
    if ((!force && this.renderedPages.has(pageNum)) || this.renderingPages.has(pageNum)) return;

    const vp = document.getElementById("pdf-viewport");
    const wrap = vp?.querySelector(`.pdf-page-wrap[data-page="${pageNum}"]`);
    if (!wrap) return;

    this.renderingPages.add(pageNum);
    try {
      const ok = await this.renderPageIntoWrap(pageNum, wrap);
      if (ok) this.renderedPages.add(pageNum);
    } catch (err) {
      console.warn(`Erro na página ${pageNum}:`, err);
    } finally {
      this.renderingPages.delete(pageNum);
    }
  },

  syncCurrentPageFromScroll() {
    if (APP.pdfViewMode !== "scroll") return;
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    const vpRect = vp.getBoundingClientRect();
    const centerY = vpRect.top + vpRect.height * 0.35;
    let bestPage = this.currentPage;
    let bestDist = Infinity;

    vp.querySelectorAll(".pdf-page-wrap").forEach(el => {
      const r = el.getBoundingClientRect();
      const dist = Math.abs((r.top + r.bottom) / 2 - centerY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = parseInt(el.dataset.page, 10);
      }
    });

    if (bestPage !== this.currentPage) {
      this.currentPage = bestPage;
      const inp = document.getElementById("pdf-page-input");
      if (inp && document.activeElement !== inp) inp.value = String(bestPage);
    }
  },

  scrollToPage(pageNum, pulse = true) {
    const vp = document.getElementById("pdf-viewport");
    const wrap = vp?.querySelector(`.pdf-page-wrap[data-page="${pageNum}"]`);
    if (!wrap) return;
    wrap.scrollIntoView({ behavior: "smooth", block: "start" });
    if (pulse) {
      wrap.classList.add("ring-2", "ring-brand-500");
      setTimeout(() => wrap.classList.remove("ring-2", "ring-brand-500"), 1200);
    }
  },

  async stepPage(dir) {
    if (!this.pdfDoc) return;
    if (APP.pdfViewMode === "double") {
      const left = this.currentPage % 2 === 1 ? this.currentPage : this.currentPage - 1;
      const target = Math.max(1, Math.min(this.numPages, left + (dir >= 0 ? 2 : -2)));
      await this.goToPage(target);
    } else {
      await this.goToPage(this.currentPage + (dir >= 0 ? 1 : -1));
    }
  },

  async turnSinglePage(targetPage, prevPage, pulse = false) {
    const vp = document.getElementById("pdf-viewport");
    const stage = document.getElementById("pdf-pages-stage");
    const prevWrap = stage?.querySelector(`.pdf-page-wrap:not(.pdf-turn-ghost)`);
    if (!vp || !stage || !prevWrap) {
      await this.buildPageContainers();
      return;
    }

    const dir = targetPage > prevPage ? 1 : -1;
    this.renderToolbar();

    const newWrap = document.createElement("div");
    newWrap.className = "pdf-page-wrap border border-slate-200 dark:border-slate-800 shrink-0 relative z-10";
    newWrap.dataset.page = String(targetPage);

    const ok = await this.renderPageIntoWrap(targetPage, newWrap);
    if (!ok || this.currentPage !== targetPage) return;

    stage.querySelectorAll(".pdf-turn-ghost").forEach(el => el.remove());

    const prevLeft = prevWrap.offsetLeft;
    prevWrap.classList.remove("pdf-turn-next", "pdf-turn-prev");
    prevWrap.style.left = `${prevLeft}px`;
    prevWrap.classList.add("pdf-turn-ghost");

    newWrap.classList.add(dir > 0 ? "pdf-turn-next" : "pdf-turn-prev");
    stage.appendChild(newWrap);
    vp.scrollTop = 0;

    this.renderedPages.clear();
    this.renderedPages.add(targetPage);

    requestAnimationFrame(() => {
      prevWrap.classList.add(dir > 0 ? "out-next" : "out-prev");
    });

    setTimeout(() => {
      if (prevWrap.parentNode) prevWrap.remove();
    }, 310);

    if (pulse) {
      newWrap.classList.add("ring-2", "ring-brand-500");
      setTimeout(() => newWrap.classList.remove("ring-2", "ring-brand-500"), 1200);
    }
  },

  async goToPage(pageNum, pulse = false) {
    if (!this.pdfDoc || Number.isNaN(pageNum)) return;
    const prevPage = this.currentPage;
    const clamped = Math.max(1, Math.min(this.numPages, pageNum));
    this.currentPage = clamped;

    if (APP.pdfViewMode === "scroll") {
      const inp = document.getElementById("pdf-page-input");
      if (inp) inp.value = String(clamped);
      await this.renderPage(clamped);
      this.scrollToPage(clamped, pulse);
    } else if (APP.pdfViewMode === "single") {
      if (clamped !== prevPage) {
        await this.turnSinglePage(clamped, prevPage, pulse);
      }
    } else {
      await this.buildPageContainers();
      if (pulse) {
        const vp = document.getElementById("pdf-viewport");
        const wrap = vp?.querySelector(`.pdf-page-wrap[data-page="${clamped}"]`);
        if (wrap) {
          wrap.classList.add("ring-2", "ring-brand-500");
          setTimeout(() => wrap.classList.remove("ring-2", "ring-brand-500"), 1200);
        }
      }
    }
  },

  getZoomAnchor(clientX, clientY) {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return null;
    const vpRect = vp.getBoundingClientRect();
    const fx = typeof clientX === "number" ? clientX : vpRect.left + vpRect.width / 2;
    const fy = typeof clientY === "number" ? clientY : vpRect.top + vpRect.height / 2;

    const wraps = Array.from(vp.querySelectorAll(".pdf-page-wrap"));
    if (!wraps.length) return null;

    let bestWrap = wraps[0];
    let bestDist = Infinity;
    for (const w of wraps) {
      const r = w.getBoundingClientRect();
      const dx = fx < r.left ? r.left - fx : fx > r.right ? fx - r.right : 0;
      const dy = fy < r.top ? r.top - fy : fy > r.bottom ? fy - r.bottom : 0;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestWrap = w;
        if (d === 0) break;
      }
    }

    const r = bestWrap.getBoundingClientRect();
    return {
      page: parseInt(bestWrap.dataset.page, 10),
      fracX: r.width > 0 ? (fx - r.left) / r.width : 0.5,
      fracY: r.height > 0 ? (fy - r.top) / r.height : 0.5,
      vpOffsetX: fx - vpRect.left,
      vpOffsetY: fy - vpRect.top
    };
  },

  applyZoomAtAnchor(nextZoom, anchor) {
    if (!this.pdfDoc || !this.page1Size) return;
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;

    APP.pdfFitWidth = false;
    APP.pdfZoom = nextZoom;

    const zoomBtn = document.getElementById("pdf-zoom-btn");
    if (zoomBtn) {
      zoomBtn.textContent = `${Math.round(nextZoom * 100)}%`;
      zoomBtn.className = "px-1.5 py-1 rounded-lg text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
    }

    const textScale = this.renderedZoom > 0 ? nextZoom / this.renderedZoom : 1;
    vp.querySelectorAll(".pdf-page-wrap").forEach(wrap => {
      const uw = parseFloat(wrap.dataset.unscaledW) || this.page1Size.width;
      const uh = parseFloat(wrap.dataset.unscaledH) || this.page1Size.height;
      wrap.style.width = `${Math.floor(uw * nextZoom)}px`;
      wrap.style.height = `${Math.floor(uh * nextZoom)}px`;
      const tl = wrap.querySelector(".textLayer");
      if (tl) {
        tl.style.transformOrigin = "0 0";
        tl.style.transform = `scale(${textScale})`;
      }
    });

    if (anchor) {
      const newWrap = vp.querySelector(`.pdf-page-wrap[data-page="${anchor.page}"]`);
      if (newWrap) {
        const vpRect2 = vp.getBoundingClientRect();
        const wrapRect2 = newWrap.getBoundingClientRect();
        const targetScrollX = vp.scrollLeft + (wrapRect2.left - vpRect2.left) + anchor.fracX * wrapRect2.width - anchor.vpOffsetX;
        const targetScrollY = vp.scrollTop + (wrapRect2.top - vpRect2.top) + anchor.fracY * wrapRect2.height - anchor.vpOffsetY;
        vp.scrollLeft = Math.max(0, targetScrollX);
        vp.scrollTop = Math.max(0, targetScrollY);
      }
    }
  },

  previewZoom(nextZoom, clientX, clientY, fixedAnchor = null) {
    if (!this.pdfDoc || !this.page1Size) return;
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;

    const vpRect = vp.getBoundingClientRect();
    const fx = typeof clientX === "number" ? clientX : vpRect.left + vpRect.width / 2;
    const fy = typeof clientY === "number" ? clientY : vpRect.top + vpRect.height / 2;
    this.lastFocusClient = { x: fx, y: fy };

    const anchor = fixedAnchor || this.getZoomAnchor(fx, fy);
    this.applyZoomAtAnchor(nextZoom, anchor);
  },

  async commitZoom(targetZoom, clientX, clientY, fixedAnchor = null) {
    if (!this.pdfDoc) return;
    const clamped = Math.min(this.maxZoom, Math.max(this.minZoom, +(targetZoom || APP.pdfZoom).toFixed(2)));
    if (Math.abs(clamped - APP.pdfZoom) >= 0.001) {
      this.previewZoom(clamped, clientX ?? this.lastFocusClient?.x, clientY ?? this.lastFocusClient?.y, fixedAnchor);
    } else {
      APP.pdfZoom = clamped;
    }
    this.lastFocusClient = null;
    this.renderedZoom = APP.pdfZoom;
    this.renderedPages.clear();
    this.renderToolbar();

    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    const vpRect = vp.getBoundingClientRect();
    const visible = [];
    vp.querySelectorAll(".pdf-page-wrap").forEach(wrap => {
      const r = wrap.getBoundingClientRect();
      if (r.bottom >= vpRect.top - 250 && r.top <= vpRect.bottom + 250) {
        visible.push(parseInt(wrap.dataset.page, 10));
      }
    });
    await Promise.all(visible.map(p => this.renderPage(p, true)));
  },

  async changeZoom(delta) {
    if (!this.pdfDoc) return;
    await this.commitZoom((APP.pdfZoom || 1) + delta);
  },

  async fitWidth() {
    if (!this.pdfDoc) return;
    APP.pdfFitWidth = true;
    await this.buildPageContainers();
  },

  onViewportResized() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp || !this.pdfDoc || !APP.pdfFitWidth) return;
    if (Math.abs(vp.clientWidth - this.lastViewportWidth) < 24) return;
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.buildPageContainers(), 150);
  }
});
