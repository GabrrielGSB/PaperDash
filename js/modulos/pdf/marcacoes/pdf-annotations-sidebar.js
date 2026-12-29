/* O painel lateral com a lista das marcações. */
Object.assign(window.PDFViewerParts ||= {}, {
  getAnnotationVerticalPos(ann) {
    if (!ann) return 0;
    if (ann.kind === "link") return ann.y;
    if (ann.kind === "stroke" && Array.isArray(ann.points) && ann.points.length) {
      return Math.min(...ann.points.map(p => (Array.isArray(p) ? p[1] : 0)));
    }
    if (Array.isArray(ann.rects) && ann.rects.length) {
      return Math.min(...ann.rects.map(r => r?.y || 0));
    }
    return 0;
  },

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

    const rawItems = this.getMarks();
    rawItems.sort((a, b) => {
      const pageDiff = (a.page || 1) - (b.page || 1);
      if (pageDiff !== 0) return pageDiff;
      return this.getAnnotationVerticalPos(a) - this.getAnnotationVerticalPos(b);
    });

    if (APP.pdfAnnotsSidebarCollapsed) {
      sidebar.classList.remove("is-expanded");
      sidebar.classList.add("is-collapsed");
      sidebar.innerHTML = `
        <div class="pdf-side-strip">
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir painel de marcações" aria-label="Expandir painel de marcações" class="pdf-btn is-small">${pdfIcon("prev")}</button>
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir marcações (${rawItems.length})" class="pdf-side-label">
            <span class="pdf-side-count">${rawItems.length}</span>
            <span class="pdf-side-name">Marcações</span>
          </button>
        </div>
      `;
      return;
    }

    sidebar.classList.remove("is-collapsed");
    sidebar.classList.add("is-expanded");

    const listHtml = rawItems.length
      ? rawItems.map(ann => {
        const cfg = this.colorCfg(ann.color);
        const isStroke = ann.kind === "stroke";
        const typeLabel = ann.kind === "link" ? "Link" : ann.shape ? ({ rect: "Retângulo", circle: "Elipse", arrow: "Seta" }[ann.shape] || "Forma") : isStroke ? "À mão livre" : "Destaque";
        const comment = (ann.comment || "").trim();
        const commentHtml = comment
          ? `<div class="pdf-mark-note pdf-annot-comment-clamp">${escapeHtml(comment)}</div>`
          : `<div class="pdf-mark-note is-empty">Sem comentários</div>`;

        return `
          <button type="button" onclick="PDFViewer.jumpToAnnotation('${escapeHtml(ann.id)}')" class="pdf-mark" style="--c:${cfg.swatch}">
            <span class="pdf-mark-head"><b>${typeLabel}</b><span>Pág. ${ann.page}</span></span>
            ${isStroke ? this.strokePreviewSvg(ann) : ""}
            ${ann.kind === "link" ? `<div class="pdf-mark-link">🔗 ${escapeHtml(ann.text)}</div>` : ""}
            ${commentHtml}
          </button>
        `;
      }).join("")
      : `<div class="pdf-side-empty">Nenhuma marcação neste documento.</div>`;

    sidebar.innerHTML = `
      <div class="pdf-side-head">
        <b>Marcações</b>
        <span class="pdf-side-count">${rawItems.length}</span>
        <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(true)"
          title="Recolher para a direita" aria-label="Recolher para a direita" class="pdf-btn is-small">${pdfIcon("next")}</button>
      </div>
      <div class="pdf-side-list">${listHtml}</div>
    `;
  },

  async jumpToAnnotation(annId) {
    const ann = (APP.currentPdfAnnotations || []).find(a => a.id === annId);
    if (!ann || !this.pdfDoc) return;
    await this.goToPage(ann.page, true);
    const vp = document.getElementById("pdf-viewport");
    const wrap = vp?.querySelector(`.pdf-page-wrap[data-page="${ann.page}"]`);
    if (vp && wrap) {
      const yNorm = this.getAnnotationVerticalPos(ann);
      const vpRect = vp.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      const targetTop = Math.max(0, vp.scrollTop + (wrapRect.top - vpRect.top) + yNorm * wrapRect.height - vp.clientHeight * 0.25);
      vp.scrollTo({ top: targetTop, behavior: "smooth" });
    }
  }
});
