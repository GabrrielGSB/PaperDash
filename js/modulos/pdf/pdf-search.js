/* A busca no texto do PDF e o realce do que foi encontrado. */
Object.assign(window.PDFViewerParts ||= {}, {
  toggleSearchBar() {
    this.searchOpen = !this.searchOpen;
    this.renderToolbar();
    if (this.searchOpen) {
      setTimeout(() => document.getElementById("pdf-search-input")?.focus(), 20);
    } else {
      this.searchRun++;
      APP.pdfSearchQuery = "";
      this.searchMatches = [];
      this.searchOccurrences = [];
      this.searchOptionsOpen = false;
      this.searchMatchIdx = -1;
      this.refreshAllHighlights();
    }
  },

  toggleSearchOptions() {
    this.searchOptionsOpen = !this.searchOptionsOpen;
    this.renderToolbar();
  },

  cycleSearchHighlightColor() {
    const order = this.markColors;
    const idx = order.indexOf(this.searchHighlightColor);
    this.searchHighlightColor = order[(idx + 1) % order.length];
    this.renderToolbar();
  },

  async toggleSearchCaseSensitive() {
    this.searchCaseSensitive = !this.searchCaseSensitive;
    await this.runSearch(APP.pdfSearchQuery, 1);
  },

  addSearchOccurrenceHighlight(occ, color) {
    if (!occ?.rects?.length) return false;
    if (!Array.isArray(APP.currentPdfAnnotations)) APP.currentPdfAnnotations = [];
    const firstR = occ.rects[0];
    const dup = APP.currentPdfAnnotations.some(a =>
      a.kind !== "stroke" &&
      a.page === occ.page &&
      Array.isArray(a.rects) &&
      a.rects[0] &&
      Math.abs(a.rects[0].x - firstR.x) < 0.004 &&
      Math.abs(a.rects[0].y - firstR.y) < 0.004 &&
      Math.abs(a.rects[0].w - firstR.w) < 0.004
    );
    if (dup) return false;

    APP.currentPdfAnnotations.push({
      id: `hl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: "highlight",
      page: occ.page,
      rects: occ.rects.map(r => ({ ...r })),
      text: occ.text,
      color,
      comment: "",
      createdAt: new Date().toISOString()
    });
    return true;
  },

  async autoHighlightCurrentSearchResult() {
    const occ = this.searchOccurrences[this.searchMatchIdx];
    if (!this.pdfDoc || !occ) return;
    const color = this.isMarkColor(this.searchHighlightColor) ? this.searchHighlightColor : "yellow";
    if (this.addSearchOccurrenceHighlight(occ, color)) {
      await this.persistCurrentPdfAnnotations();
      this.refreshAllAnnotations();
      this.renderToolbar();
      showToast("Ocorrência selecionada marcada.", "success");
    } else {
      showToast("Esta ocorrência já está marcada.", "info");
    }
  },

  async autoHighlightSearchResults() {
    if (!this.pdfDoc || !this.searchOccurrences.length) return;
    const color = this.isMarkColor(this.searchHighlightColor) ? this.searchHighlightColor : "yellow";
    let added = 0;

    for (const occ of this.searchOccurrences) {
      if (this.addSearchOccurrenceHighlight(occ, color)) added++;
    }

    if (added > 0) {
      await this.persistCurrentPdfAnnotations();
      this.refreshAllAnnotations();
      this.renderToolbar();
      showToast(`${added} marcação(ões) adicionada(s).`, "success");
    } else {
      showToast("Todas as ocorrências encontradas já estão marcadas.", "info");
    }
  },

  onSearchInputChange(q) {
    this.syncSearchInputMirror(false, false);
    this.scheduleSearch(q);
  },

  syncSearchMirrorScroll() {
    const inp = document.getElementById("pdf-search-input");
    const mirror = document.getElementById("pdf-search-mirror");
    if (inp && mirror) {
      mirror.scrollLeft = inp.scrollLeft;
    }
  },

  syncSearchInputMirror(fromComposition = false, skipAnim = false) {
    const inp = document.getElementById("pdf-search-input");
    const mirror = document.getElementById("pdf-search-mirror");
    if (!inp || !mirror) return;

    const val = inp.value || "";
    const prev = this._searchMirrorPrevVal || "";
    if (val === prev && mirror.childNodes.length === val.length) {
      this.syncSearchMirrorScroll();
      return;
    }

    let p = 0;
    const minLen = Math.min(prev.length, val.length);
    while (p < minLen && prev[p] === val[p]) p++;

    let s = 0;
    while (s < (minLen - p) && prev[prev.length - 1 - s] === val[val.length - 1 - s]) s++;

    const removeCount = prev.length - p - s;
    const shell = mirror.parentElement;

    if (!skipAnim && !this._searchComposing && removeCount > 0 && typeof spawnCharExitGhosts === "function") {
      spawnCharExitGhosts(shell, mirror, p, removeCount);
    }

    for (let i = 0; i < removeCount; i++) {
      if (mirror.childNodes[p]) mirror.removeChild(mirror.childNodes[p]);
    }

    const insertCount = val.length - p - s;
    const animateChars = !skipAnim && !this._searchComposing && insertCount > 0 && insertCount <= 6;
    const refNode = mirror.childNodes[p] || null;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < insertCount; i++) {
      const sp = document.createElement("span");
      sp.className = animateChars ? "pdf-search-char-enter" : "pdf-search-char";
      sp.textContent = val[p + i];
      frag.appendChild(sp);
    }
    mirror.insertBefore(frag, refNode);

    this._searchMirrorPrevVal = val;
    this.syncSearchMirrorScroll();
  },

  scheduleSearch(q) {
    APP.pdfSearchQuery = q;
    clearTimeout(this._searchDebounce);
    this._searchDebounce = setTimeout(() => this.runSearch(q, 1), 220);
  },

  searchRun: 0, // a busca em andamento: uma nova interrompe a anterior
  searchTexts: new Map(), // página → { doc, low, raw }: o texto dela, para nem abrir as que não têm o que se procura

  async runSearch(query, dir = 1) {
    const run = ++this.searchRun, doc = this.pdfDoc, slot = this.searchCaseSensitive ? "raw" : "low";
    APP.pdfSearchQuery = query || "";
    const rawTerm = APP.pdfSearchQuery.trim();
    const term = this.searchCaseSensitive ? rawTerm : rawTerm.toLowerCase();
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchMatchIdx = -1;

    if (!term || !this.pdfDoc) {
      if (!rawTerm) this.searchOptionsOpen = false;
      await this.refreshAllHighlights();
      this.renderToolbar();
      return;
    }

    const ctx = this.getSearchMeasureCtx();
    let occCounter = 0;

    for (let p = 1; p <= this.numPages; p++) {
      const known = this.searchTexts.get(p);
      if (known?.doc === doc && known[slot] !== undefined && !known[slot].includes(term)) continue;
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      if (run !== this.searchRun || this.pdfDoc !== doc) return;
      const { fullStr, rawStr, chunks, styles } = this.buildSearchTextData(tc, this.searchCaseSensitive);
      this.searchTexts.set(p, { ...(known?.doc === doc ? known : {}), doc, [slot]: fullStr });
      if (!fullStr.includes(term)) continue;

      const viewport = page.getViewport({ scale: 1 });
      const pageW = viewport.width || 1;
      const pageH = viewport.height || 1;
      let pos = 0;

      while (pos <= fullStr.length - term.length) {
        const idx = fullStr.indexOf(term, pos);
        if (idx === -1) break;
        const matchEnd = idx + term.length;
        const rects = [];

        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          if (ch.end <= idx) continue;
          if (ch.start >= matchEnd) break;

          const localStart = Math.max(0, idx - ch.start);
          const localEnd = Math.min(ch.end - ch.start, matchEnd - ch.start);
          if (localEnd <= localStart) continue;

          const it = ch.item;
          const tr = window.pdfjsLib.Util.transform(viewport.transform, it.transform || [1, 0, 0, 1, 0, 0]);
          const fontH = Math.hypot(tr[2], tr[3]) || it.height || 12;
          const itemW = it.width || 0;
          const ff = styles[it.fontName]?.fontFamily || "sans-serif";

          let ratioStart = localStart / it.str.length;
          let ratioWidth = (localEnd - localStart) / it.str.length;
          if (ctx) {
            ctx.font = `${fontH}px ${ff}`;
            const totalW = ctx.measureText(it.str).width;
            if (totalW > 0) {
              const prefixW = localStart > 0 ? ctx.measureText(it.str.slice(0, localStart)).width : 0;
              const matchW = ctx.measureText(it.str.slice(localStart, localEnd)).width;
              ratioStart = prefixW / totalW;
              ratioWidth = matchW / totalW;
            }
          }

          const rectX = tr[4] + ratioStart * itemW;
          const rectW = Math.max(1.5, ratioWidth * itemW);
          const rectY = tr[5] - fontH * 0.88;
          const rectH = fontH * 1.15;

          rects.push({
            x: +(rectX / pageW).toFixed(5),
            y: +(rectY / pageH).toFixed(5),
            w: +(rectW / pageW).toFixed(5),
            h: +(rectH / pageH).toFixed(5)
          });
        }

        if (rects.length) {
          this.searchOccurrences.push({
            occIdx: occCounter++,
            page: p,
            text: rawStr.slice(idx, matchEnd),
            rects
          });
        }
        pos = idx + Math.max(1, term.length);
      }
    }

    this.searchMatches = this.searchOccurrences;
    if (this.searchMatches.length > 0) {
      this.searchMatchIdx = dir >= 0 ? 0 : this.searchMatches.length - 1;
      await this.goToPage(this.searchMatches[this.searchMatchIdx].page, true);
    }
    await this.refreshAllHighlights();
    this.scrollToActiveSearchHit();
    this.renderToolbar();
    const inp = document.getElementById("pdf-search-input");
    if (inp && document.activeElement !== inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  },

  async stepSearch(dir) {
    if (!this.searchMatches.length) {
      if (APP.pdfSearchQuery.trim()) await this.runSearch(APP.pdfSearchQuery, dir);
      return;
    }
    this.searchMatchIdx = (this.searchMatchIdx + dir + this.searchMatches.length) % this.searchMatches.length;
    await this.goToPage(this.searchMatches[this.searchMatchIdx].page, true);
    await this.refreshAllHighlights();
    this.scrollToActiveSearchHit();
    this.renderToolbar();
  },

  scrollToActiveSearchHit() {
    const vp = document.getElementById("pdf-viewport");
    const activeOcc = this.searchOccurrences[this.searchMatchIdx];
    if (!vp || !activeOcc) return;
    const hit = vp.querySelector(`.pdf-page-wrap[data-page="${activeOcc.page}"] .pdf-search-rect.active-hit`);
    if (hit) {
      hit.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    }
  },

  buildSearchTextData(tc, caseSensitive = false) {
    const items = tc?.items || [];
    const chunks = [];
    let fullStr = "";
    let rawStr = "";
    let prevEndX = null;
    let prevY = null;
    let prevH = 12;
    let prevStr = "";
    let prevHasEOL = false;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || typeof it.str !== "string" || it.str.length === 0) {
        if (it?.hasEOL) prevHasEOL = true;
        continue;
      }
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const curX = tr[4];
      const curY = tr[5];
      const curH = Math.hypot(tr[2], tr[3]) || it.height || 12;

      if (chunks.length > 0 && !/\s$/.test(prevStr) && !/^\s/.test(it.str)) {
        const lineChanged = prevHasEOL || (prevY !== null && Math.abs(curY - prevY) > Math.max(2, prevH * 0.45));
        const wordGap = prevEndX !== null && (curX - prevEndX) >= Math.max(1.2, prevH * 0.14);
        if (lineChanged || wordGap) {
          fullStr += " ";
          rawStr += " ";
        }
      }

      const start = fullStr.length;
      fullStr += caseSensitive ? it.str : it.str.toLowerCase();
      rawStr += it.str;
      chunks.push({ item: it, start, end: fullStr.length });
      prevEndX = curX + (it.width || 0);
      prevY = curY;
      prevH = curH;
      prevStr = it.str;
      prevHasEOL = !!it.hasEOL;
    }

    return { fullStr, rawStr, chunks, styles: tc?.styles || {} };
  },

  getSearchMeasureCtx() {
    if (!this._searchMeasureCtx) {
      const c = document.createElement("canvas");
      this._searchMeasureCtx = c.getContext("2d");
    }
    return this._searchMeasureCtx;
  },

  async highlightPageText(textLayerDiv, pageNum) {
    const wrap = textLayerDiv?.closest(".pdf-page-wrap");
    if (!wrap || !this.pdfDoc) return;

    let searchLayer = wrap.querySelector(".pdf-search-layer");
    const term = APP.pdfSearchQuery.trim();
    if (!term) {
      if (searchLayer) searchLayer.innerHTML = "";
      return;
    }

    if (!searchLayer) {
      searchLayer = document.createElement("div");
      searchLayer.className = "pdf-search-layer";
      wrap.insertBefore(searchLayer, textLayerDiv);
    }

    searchLayer.innerHTML = "";
    const pageOccurrences = this.searchOccurrences.filter(o => o.page === pageNum);
    if (!pageOccurrences.length) return;

    const frag = document.createDocumentFragment();
    for (const occ of pageOccurrences) {
      const isActive = occ.occIdx === this.searchMatchIdx;
      for (const r of occ.rects) {
        const box = document.createElement("div");
        box.className = `pdf-search-rect${isActive ? " active-hit" : ""}`;
        box.style.left = `${(r.x * 100).toFixed(3)}%`;
        box.style.top = `${(r.y * 100).toFixed(3)}%`;
        box.style.width = `${(r.w * 100).toFixed(3)}%`;
        box.style.height = `${(r.h * 100).toFixed(3)}%`;
        frag.appendChild(box);
      }
    }

    searchLayer.appendChild(frag);
  },

  async refreshAllHighlights() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    const tasks = [];
    this.pageWraps().filter((wrap) => wrap._pixels).forEach(wrap => {
      const pageNum = parseInt(wrap.dataset.page, 10);
      const tl = wrap.querySelector(".textLayer");
      if (tl && Number.isFinite(pageNum)) tasks.push(this.highlightPageText(tl, pageNum));
    });
    await Promise.all(tasks);
  }
});
