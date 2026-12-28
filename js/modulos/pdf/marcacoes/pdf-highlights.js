/* Grifos do texto e os comentários deles. */
Object.assign(window.PDFViewerParts ||= {}, {
  renderSelectionPopover() {
    const pop = document.getElementById("pdf-selection-popover");
    if (!pop) return;
    const pending = APP.pendingPdfSelection;
    const hlModal = document.getElementById("pdf-highlight-modal");
    const hlModalOpen = hlModal && !hlModal.classList.contains("hidden");
    if (!APP.pdfMarkMode || !pending || !this.isPanelVisible() || hlModalOpen) {
      pop.classList.add("hidden");
      pop.classList.remove("flex");
      pop.innerHTML = "";
      return;
    }

    const swatches = Object.entries(this.HIGHLIGHT_COLORS).map(([k, cfg]) => {
      const active = APP.pdfHighlightColor === k;
      return `<button type="button" onclick="PDFViewer.commitPendingHighlight(false, '${k}')" title="Grifar em ${cfg.label}" aria-label="Grifar em ${cfg.label}" class="w-6 h-6 rounded-full border-2 transition hover:scale-110 ${active ? 'border-slate-900 dark:border-white ring-2 ring-brand-500/30' : 'border-white dark:border-slate-800 shadow-sm'}" style="background:${cfg.swatch}"></button>`;
    }).join("");

    pop.innerHTML = `
      <div class="flex items-center gap-1.5">${swatches}</div>
      <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
      <button type="button" onclick="PDFViewer.commitPendingHighlight(true)" title="Grifar e adicionar comentário" aria-label="Grifar e adicionar comentário"
        class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-600 hover:bg-brand-700 text-white transition">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
      </button>
      <button type="button" onclick="PDFViewer.clearPendingSelection()" title="Cancelar seleção" aria-label="Cancelar seleção"
        class="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    `;

    pop.classList.remove("hidden");
    pop.classList.add("flex");
    this.positionSelectionPopover();
  },

  positionSelectionPopover() {
    const pop = document.getElementById("pdf-selection-popover");
    const vp = document.getElementById("pdf-viewport");
    if (!pop || pop.classList.contains("hidden") || !APP.pendingPdfSelection) return;

    let rect = APP.pendingPdfSelection.anchorRect;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0)) {
        rect = r;
        APP.pendingPdfSelection.anchorRect = {
          left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height
        };
      }
    }
    if (!rect) return;

    if (vp) {
      const vpr = vp.getBoundingClientRect();
      const outOfView = rect.bottom < vpr.top || rect.top > vpr.bottom;
      pop.style.opacity = outOfView ? "0" : "1";
      pop.style.pointerEvents = outOfView ? "none" : "auto";
    }

    const popW = pop.offsetWidth || 220;
    const popH = pop.offsetHeight || 38;
    let left = rect.right + 10;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }

    let top = rect.top - popH - 44;
    if (top < 12) {
      top = Math.min(window.innerHeight - popH - 12, rect.bottom + 44);
    }

    // posição escolhida arrastando a barra (relativa à seleção, como na Trilha de Seções)
    const savedOff = getSecPopoverOffset("paperdash-pdf-popover-offset");
    if (savedOff) {
      left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.right + savedOff.dx));
      top = Math.max(12, Math.min(window.innerHeight - popH - 12, rect.top + savedOff.dy));
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  },

  setHighlightColor(colorKey) {
    if (!this.HIGHLIGHT_COLORS[colorKey]) return;
    APP.pdfHighlightColor = colorKey;
    this.renderSelectionPopover();
    this.renderPdfContextMenu();
  },

  clearPendingSelection() {
    APP.pendingPdfSelection = null;
    window.getSelection()?.removeAllRanges();
    this.renderSelectionPopover();
  },

  captureSelectionForHighlight() {
    if (!APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc) return;
    const hlModal = document.getElementById("pdf-highlight-modal");
    if (hlModal && !hlModal.classList.contains("hidden")) return;
    const vp = document.getElementById("pdf-viewport");
    const sel = window.getSelection();
    if (!vp || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      if (APP.pendingPdfSelection) {
        APP.pendingPdfSelection = null;
        this.renderSelectionPopover();
      }
      return;
    }

    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (!text) return;

    const range = sel.getRangeAt(0);
    if (!vp.contains(range.commonAncestorContainer)) return;

    const clientRects = Array.from(range.getClientRects()).filter(r => r.width >= 2 && r.height >= 4);
    if (!clientRects.length) return;

    const wraps = Array.from(vp.querySelectorAll(".pdf-page-wrap"));
    let bestPage = null;
    let bestRects = [];

    for (const wrap of wraps) {
      const wr = wrap.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) continue;
      const pageRects = [];
      for (const cr of clientRects) {
        const ix1 = Math.max(cr.left, wr.left);
        const iy1 = Math.max(cr.top, wr.top);
        const ix2 = Math.min(cr.right, wr.right);
        const iy2 = Math.min(cr.bottom, wr.bottom);
        if (ix2 - ix1 >= 2 && iy2 - iy1 >= 4) {
          pageRects.push({
            x: +((ix1 - wr.left) / wr.width).toFixed(5),
            y: +((iy1 - wr.top) / wr.height).toFixed(5),
            w: +((ix2 - ix1) / wr.width).toFixed(5),
            h: +((iy2 - iy1) / wr.height).toFixed(5)
          });
        }
      }
      if (pageRects.length > bestRects.length) {
        bestRects = pageRects;
        bestPage = parseInt(wrap.dataset.page, 10);
      }
    }

    if (!bestPage || !bestRects.length) return;

    const bRect = range.getBoundingClientRect();
    APP.pendingPdfSelection = {
      page: bestPage,
      rects: bestRects,
      text,
      anchorRect: {
        left: bRect.left,
        top: bRect.top,
        right: bRect.right,
        bottom: bRect.bottom,
        width: bRect.width,
        height: bRect.height
      }
    };
    this.renderSelectionPopover();
  },

  async commitPendingHighlight(withComment = false, colorOverride = null) {
    const pending = APP.pendingPdfSelection;
    if (!pending) return;

    if (colorOverride && this.HIGHLIGHT_COLORS[colorOverride]) {
      APP.pdfHighlightColor = colorOverride;
    }

    if (withComment) {
      APP.editingHighlightId = null;
      APP.editingHighlightColor = APP.pdfHighlightColor;
      this.openHighlightModalWithData({
        isNew: true,
        page: pending.page,
        text: pending.text,
        color: APP.pdfHighlightColor,
        comment: ""
      });
      return;
    }

    const item = {
      id: "hl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      page: pending.page,
      rects: pending.rects,
      color: APP.pdfHighlightColor,
      text: pending.text,
      comment: "",
      createdAt: new Date().toISOString()
    };

    APP.currentPdfAnnotations.push(item);
    APP.pendingPdfSelection = null;
    window.getSelection()?.removeAllRanges();
    await this.persistCurrentPdfAnnotations();
    this.renderPageHighlights(item.page);
    this.renderToolbar();
    this.renderSelectionPopover();
    showToast("Trecho grifado no PDF.", "success");
  },

  renderPageHighlights(pageNum, layerOverride = null) {
    const vp = document.getElementById("pdf-viewport");
    const layer = layerOverride || vp?.querySelector(`.pdf-page-wrap[data-page="${pageNum}"] .pdf-highlight-layer`);
    if (!layer) return;

    const list = (APP.currentPdfAnnotations || []).filter(h => h.page === pageNum);
    layer.innerHTML = "";
    this.renderPageLinks(layer.closest(".pdf-page-wrap"), pageNum);
    if (!list.length) return;

    const frag = document.createDocumentFragment();
    list.forEach(hl => {
      const cfg = this.HIGHLIGHT_COLORS[hl.color] || this.HIGHLIGHT_COLORS.yellow;
      if (hl.kind === "stroke") {
        if (hl.comment && Array.isArray(hl.points) && hl.points.length) {
          const lastPt = hl.points[hl.points.length - 1];
          const badge = document.createElement("span");
          badge.className = "pdf-highlight-badge bg-slate-900 text-white dark:bg-white dark:text-slate-900";
          badge.style.left = `${(lastPt[0] * 100).toFixed(3)}%`;
          badge.style.top = `${(lastPt[1] * 100).toFixed(3)}%`;
          badge.textContent = "💬";
          frag.appendChild(badge);
        }
        return;
      }
      const rects = hl.rects || [];
      rects.forEach((r, idx) => {
        const box = document.createElement("div");
        box.className = `pdf-highlight-rect${hl.comment ? " has-comment" : ""}`;
        box.style.left = `${(r.x * 100).toFixed(3)}%`;
        box.style.top = `${(r.y * 100).toFixed(3)}%`;
        box.style.width = `${(r.w * 100).toFixed(3)}%`;
        box.style.height = `${(r.h * 100).toFixed(3)}%`;
        box.style.background = cfg.bg;
        frag.appendChild(box);

        if (hl.comment && idx === rects.length - 1) {
          const badge = document.createElement("span");
          badge.className = "pdf-highlight-badge bg-slate-900 text-white dark:bg-white dark:text-slate-900";
          badge.style.left = `${((r.x + r.w) * 100).toFixed(3)}%`;
          badge.style.top = `${(r.y * 100).toFixed(3)}%`;
          badge.textContent = "💬";
          frag.appendChild(badge);
        }
      });
    });
    layer.appendChild(frag);
  },

  openHighlightModal(hlId) {
    const hl = (APP.currentPdfAnnotations || []).find(h => h.id === hlId);
    if (!hl) return;
    APP.editingHighlightId = hl.id;
    APP.editingHighlightColor = hl.color || "yellow";
    const displayText = hl.kind === "stroke"
      ? `Traço à mão livre (${hl.style === "pen" ? "Caneta" : "Marca-texto"})`
      : hl.text;
    this.openHighlightModalWithData({
      isNew: false,
      isStroke: hl.kind === "stroke",
      page: hl.page,
      text: displayText,
      color: APP.editingHighlightColor,
      comment: hl.comment || ""
    });
  },

  openHighlightModalWithData({ isNew, isStroke = false, page, text, color, comment }) {
    document.getElementById("pdf-hl-modal-title").textContent = isNew
      ? "Novo grifo com comentário"
      : (isStroke ? "Traço à mão livre" : "Marcação no PDF");
    document.getElementById("pdf-hl-modal-meta").textContent = `Página ${page}`;
    document.getElementById("pdf-hl-quote").textContent = isStroke ? text : `"${text}"`;
    document.getElementById("pdf-hl-comment").value = comment || "";
    document.getElementById("pdf-hl-delete-btn").classList.toggle("hidden", isNew);
    APP.editingHighlightColor = color || "yellow";
    this.renderHighlightModalColors();
    openModal("pdf-highlight-modal");
    this.renderSelectionPopover();
    setTimeout(() => document.getElementById("pdf-hl-comment")?.focus(), 20);
  },

  renderHighlightModalColors() {
    const el = document.getElementById("pdf-hl-color-picker");
    if (!el) return;
    el.innerHTML = Object.entries(this.HIGHLIGHT_COLORS).map(([k, cfg]) => {
      const active = APP.editingHighlightColor === k;
      return `<button type="button" onclick="APP.editingHighlightColor='${k}'; PDFViewer.renderHighlightModalColors();" title="${cfg.label}" class="px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}"><span class="w-3 h-3 rounded-full" style="background:${cfg.swatch}"></span><span>${cfg.label}</span></button>`;
    }).join("");
  },

  async saveHighlightModal() {
    const commentVal = document.getElementById("pdf-hl-comment").value.trim();
    const colorVal = APP.editingHighlightColor || "yellow";

    if (APP.editingHighlightId) {
      const hl = (APP.currentPdfAnnotations || []).find(h => h.id === APP.editingHighlightId);
      if (!hl) return;
      hl.color = colorVal;
      hl.comment = commentVal;
      await this.persistCurrentPdfAnnotations();
      this.renderPageHighlights(hl.page);
      if (hl.kind === "stroke") this.renderPageDraws(hl.page);
      closeModal("pdf-highlight-modal");
      showToast("Marcação atualizada.", "success");
      return;
    }

    const pending = APP.pendingPdfSelection;
    if (!pending) {
      closeModal("pdf-highlight-modal");
      return;
    }

    const item = {
      id: "hl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      page: pending.page,
      rects: pending.rects,
      color: colorVal,
      text: pending.text,
      comment: commentVal,
      createdAt: new Date().toISOString()
    };

    APP.currentPdfAnnotations.push(item);
    APP.pdfHighlightColor = colorVal;
    APP.pendingPdfSelection = null;
    window.getSelection()?.removeAllRanges();
    await this.persistCurrentPdfAnnotations();
    this.renderPageHighlights(item.page);
    this.renderToolbar();
    this.renderSelectionPopover();
    closeModal("pdf-highlight-modal");
    showToast("Marcação e comentário salvos.", "success");
  },

  async deleteEditingHighlight() {
    if (!APP.editingHighlightId) return;
    const idx = (APP.currentPdfAnnotations || []).findIndex(h => h.id === APP.editingHighlightId);
    if (idx < 0) return;
    const removed = APP.currentPdfAnnotations[idx];
    const page = removed.page;
    APP.currentPdfAnnotations.splice(idx, 1);
    APP.editingHighlightId = null;
    await this.persistCurrentPdfAnnotations();
    this.renderPageHighlights(page);
    if (removed.kind === "stroke") this.renderPageDraws(page);
    this.renderToolbar();
    closeModal("pdf-highlight-modal");
    showToast("Marcação removida.", "info");
  }
});
