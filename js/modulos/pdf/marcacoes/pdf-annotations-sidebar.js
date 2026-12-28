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

    const rawItems = Array.isArray(APP.currentPdfAnnotations) ? [...APP.currentPdfAnnotations] : [];
    rawItems.sort((a, b) => {
      const pageDiff = (a.page || 1) - (b.page || 1);
      if (pageDiff !== 0) return pageDiff;
      return this.getAnnotationVerticalPos(a) - this.getAnnotationVerticalPos(b);
    });

    if (APP.pdfAnnotsSidebarCollapsed) {
      sidebar.classList.remove("is-expanded");
      sidebar.classList.add("is-collapsed");
      sidebar.innerHTML = `
        <div class="h-full min-h-0 flex flex-col items-center py-2.5 gap-3">
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir painel de marcações" aria-label="Expandir painel de marcações"
            class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(false)"
            title="Expandir marcações (${rawItems.length})"
            class="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition">
            <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300">${rawItems.length}</span>
            <span style="writing-mode: vertical-rl; transform: rotate(180deg);" class="text-[11px] font-semibold tracking-wide select-none">Marcações</span>
          </button>
        </div>
      `;
      return;
    }

    sidebar.classList.remove("is-collapsed");
    sidebar.classList.add("is-expanded");

    const listHtml = rawItems.length
      ? rawItems.map(ann => {
        const cfg = this.HIGHLIGHT_COLORS[ann.color] || this.HIGHLIGHT_COLORS.yellow;
        const isStroke = ann.kind === "stroke";
        const typeLabel = ann.kind === "link" ? "Link" : ann.shape ? ({ rect: "Retângulo", circle: "Elipse", arrow: "Seta" }[ann.shape] || "Forma") : isStroke ? "À mão livre" : "Destaque";
        const comment = (ann.comment || "").trim();
        const commentHtml = comment
          ? `<div class="text-[11px] text-slate-700 dark:text-slate-200 leading-snug pdf-annot-comment-clamp">${escapeHtml(comment)}</div>`
          : `<div class="text-[11px] italic text-slate-400 dark:text-slate-500 leading-snug">Sem comentários...</div>`;

        return `
          <button type="button" onclick="PDFViewer.jumpToAnnotation('${escapeHtml(ann.id)}')"
            class="w-full text-left p-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-brand-400 dark:hover:border-brand-500 hover:bg-brand-50/40 dark:hover:bg-brand-950/30 transition space-y-1 shrink-0">
            <div class="flex items-center justify-between gap-1.5">
              <span class="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <span class="w-2 h-2 rounded-full shrink-0 border border-black/10" style="background:${cfg.swatch};"></span>
                ${typeLabel}
              </span>
              <span class="text-[10px] font-semibold tabular-nums text-slate-400 dark:text-slate-500 shrink-0">Pág. ${ann.page}</span>
            </div>
            ${isStroke ? this.strokePreviewSvg(ann) : ""}
            ${ann.kind === "link" ? `<div class="text-[11px] font-semibold text-slate-700 dark:text-slate-200">🔗 ${escapeHtml(ann.text)}</div>` : ""}
            ${commentHtml}
          </button>
        `;
      }).join("")
      : `<div class="py-8 px-3 text-center text-xs text-slate-400 dark:text-slate-500">Nenhuma marcação neste documento.</div>`;

    sidebar.innerHTML = `
      <div class="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">Marcações</span>
          <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${rawItems.length}</span>
        </div>
        <button type="button" onclick="PDFViewer.toggleAnnotationsSidebarCollapsed(true)"
          title="Recolher para a direita" aria-label="Recolher para a direita"
          class="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
      <div class="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
        ${listHtml}
      </div>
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
