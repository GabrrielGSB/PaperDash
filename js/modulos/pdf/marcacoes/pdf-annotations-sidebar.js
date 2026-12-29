/* O painel lateral com a lista das marcações. A lista é montada aos poucos, conforme se rola, e cada item continua no elemento que já
   tem enquanto não mudar: com centenas de desenhos, refazer todas as miniaturas a cada traço travava a escrita. */
Object.assign(window.PDFViewerParts ||= {}, {
  getAnnotationVerticalPos(ann) {
    if (!ann) return 0;
    if (ann.kind === "link") return ann.y;
    if (ann.kind === "stroke" && Array.isArray(ann.points) && ann.points.length) {
      return this.strokeBox(ann.points)[1];
    }
    if (Array.isArray(ann.rects) && ann.rects.length) {
      return Math.min(...ann.rects.map(r => r?.y || 0));
    }
    return 0;
  },

  SIDE_STEP: 60, // itens a mais a cada vez que a rolagem chega perto do fim
  sideShown: 60,
  sideTimer: 0,
  sideItems: new Map(), // marcação → { key, el }

  reflowForSidebarChange() {
    if (!this.pdfDoc || !APP.pdfFitWidth) return;
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.buildPageContainers(), 220);
  },

  toggleAnnotationsSidebar(forceOpen) {
    const next = typeof forceOpen === "boolean" ? forceOpen : !APP.pdfAnnotsSidebarOpen;
    APP.pdfAnnotsSidebarOpen = next;
    localStorage.setItem("paperdash-pdf-annots-sidebar", next ? "1" : "0");
    renderPdfSettingsOptions();
    this.renderAnnotationsSidebar();
    this.reflowForSidebarChange();
  },

  toggleAnnotationsSidebarCollapsed(forceCollapsed) {
    const next = typeof forceCollapsed === "boolean" ? forceCollapsed : !APP.pdfAnnotsSidebarCollapsed;
    APP.pdfAnnotsSidebarCollapsed = next;
    localStorage.setItem("paperdash-pdf-annots-collapsed", next ? "1" : "0");
    this.renderAnnotationsSidebar();
    this.reflowForSidebarChange();
  },

  renderAnnotationsSidebar() {
    const sidebar = document.getElementById("pdf-annotations-sidebar");
    if (!sidebar) return;

    if (!APP.pdfAnnotsSidebarOpen || !this.pdfDoc) {
      sidebar.classList.add("hidden");
      sidebar.classList.remove("flex", "is-collapsed", "is-expanded");
      return;
    }

    sidebar.classList.remove("hidden");
    sidebar.classList.add("flex");

    if (APP.pdfAnnotsSidebarCollapsed) {
      sidebar.classList.remove("is-expanded");
      sidebar.classList.add("is-collapsed");
      const count = this.getMarks().length;
      sidebar.innerHTML = `
        <div class="pdf-side-strip">
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir painel de marcações" aria-label="Expandir painel de marcações" class="pdf-btn is-small">${pdfIcon("prev")}</button>
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir marcações (${count})" class="pdf-side-label">
            <span class="pdf-side-count">${count}</span>
            <span class="pdf-side-name">Marcações</span>
          </button>
        </div>
      `;
      return;
    }

    sidebar.classList.remove("is-collapsed");
    sidebar.classList.add("is-expanded");

    if (sidebar.querySelector(".pdf-side-list")) return this.queueSideList();
    sidebar.innerHTML = `
      <div class="pdf-side-head">
        <b>Marcações</b>
        <span class="pdf-side-count"></span>
        <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(true)"
          title="Recolher para a direita" aria-label="Recolher para a direita" class="pdf-btn is-small">${pdfIcon("next")}</button>
      </div>
      <div class="pdf-side-list"></div>
    `;
    this.sideShown = this.SIDE_STEP;
    this.sideItems.clear();
    const list = sidebar.querySelector(".pdf-side-list");
    list.addEventListener("scroll", () => {
      if (this.sideShown >= this.getMarks().length || list.scrollTop + list.clientHeight < list.scrollHeight - 500) return;
      this.sideShown += this.SIDE_STEP;
      this.drawSideList();
    }, { passive: true });
    this.drawSideList();
  },

  // Várias mudanças seguidas viram uma só, e nunca durante um traço
  queueSideList() {
    clearTimeout(this.sideTimer);
    this.sideTimer = setTimeout(() => (this.rendersHeld() ? this.queueSideList() : this.drawSideList()), 150);
  },

  // Na ordem do documento
  sideOrder(marks) {
    return marks.map((mark, i) => ({ mark, i, page: mark.page || 1, y: this.getAnnotationVerticalPos(mark) })).sort((a, b) => a.page - b.page || a.y - b.y || a.i - b.i).map((one) => one.mark);
  },

  drawSideList() {
    const sidebar = document.getElementById("pdf-annotations-sidebar"), list = sidebar?.querySelector(".pdf-side-list");
    if (!list || !APP.pdfAnnotsSidebarOpen) return;
    const marks = this.sideOrder(this.getMarks()), shown = marks.slice(0, this.sideShown), strokes = new Map(), had = this.sideItems, now = new Map();
    for (const m of marks) if (m.kind === "stroke" && m.points?.length) strokes.has(m.page) ? strokes.get(m.page).push(m) : strokes.set(m.page, [m]);
    sidebar.querySelector(".pdf-side-count").textContent = marks.length;
    if (!marks.length) {
      had.clear();
      list.innerHTML = `<div class="pdf-side-empty">Nenhuma marcação neste documento.</div>`;
      return;
    }
    const els = shown.map((mark) => {
      const found = mark.kind === "stroke" && mark.points?.length ? this.strokePreviewGroup(mark, strokes.get(mark.page)) : null;
      const key = [mark.id, mark.kind, mark.page, mark.color, mark.shape, mark.text, mark.comment, ...(found ? [found.W, found.H, ...found.group.map((st) => `${this.pointsTag(st.points)}${st.color}${st.style}`)] : [])].join("|");
      let one = had.get(mark);
      if (one?.key !== key) {
        const holder = document.createElement("div");
        holder.innerHTML = this.sideItemHtml(mark, found);
        one = { key, el: holder.firstElementChild };
      }
      now.set(mark, one);
      return one.el;
    });
    this.sideItems = now;
    if (els.length === list.children.length && els.every((el, i) => list.children[i] === el)) return;
    const top = list.scrollTop;
    list.replaceChildren(...els);
    list.scrollTop = top;
  },

  // Um número para cada lista de pontos: mover um traço troca a lista, e a miniatura é refeita
  pointsTag(points) {
    if (!this._pointsTags.has(points)) this._pointsTags.set(points, ++this._pointsTagLast);
    return this._pointsTags.get(points);
  },
  _pointsTags: new WeakMap(),
  _pointsTagLast: 0,

  sideItemHtml(ann, found) {
    const cfg = this.colorCfg(ann.color), isStroke = ann.kind === "stroke", comment = (ann.comment || "").trim();
    const typeLabel = ann.kind === "link" ? "Link" : ann.shape ? ({ rect: "Retângulo", circle: "Elipse", arrow: "Seta" }[ann.shape] || "Forma") : isStroke ? "À mão livre" : "Destaque";
    return `<button type="button" onclick="PDFViewer.jumpToAnnotation('${escapeHtml(ann.id)}')" class="pdf-mark" style="--c:${cfg.swatch}">
      <span class="pdf-mark-head"><b>${typeLabel}</b><span>Pág. ${ann.page}</span></span>
      ${isStroke ? this.strokePreviewSvg(ann, found) : ""}
      ${ann.kind === "link" ? `<div class="pdf-mark-link">🔗 ${escapeHtml(ann.text)}</div>` : ""}
      ${comment ? `<div class="pdf-mark-note pdf-annot-comment-clamp">${escapeHtml(comment)}</div>` : `<div class="pdf-mark-note is-empty">Sem comentários</div>`}
    </button>`;
  },

  async jumpToAnnotation(annId) {
    const ann = (APP.currentPdfAnnotations || []).find(a => a.id === annId);
    if (!ann || !this.pdfDoc) return;
    await this.goToPage(ann.page, true);
    const vp = document.getElementById("pdf-viewport");
    const wrap = this.pageWrap(ann.page);
    if (vp && wrap) {
      const yNorm = this.getAnnotationVerticalPos(ann);
      const vpRect = vp.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      const targetTop = Math.max(0, vp.scrollTop + (wrapRect.top - vpRect.top) + yNorm * wrapRect.height - vp.clientHeight * 0.25);
      vp.scrollTo({ top: targetTop, behavior: "smooth" });
    }
  }
});
