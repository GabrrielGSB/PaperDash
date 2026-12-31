/* Grifos do texto e os comentários deles. */
Object.assign(window.PDFViewerParts ||= {}, {
  setHighlightColor(colorKey) {
    if (!this.isMarkColor(colorKey)) return;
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
    if (this.pickingColor) return;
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

    const wraps = this.pageWraps().filter((wrap) => wrap._pixels); // só as desenhadas têm texto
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

    if (colorOverride && this.isMarkColor(colorOverride)) {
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
    this.renderPageHighlights(item.page);
    this.renderSelectionPopover();
    await this.persistCurrentPdfAnnotations();
    showToast("Trecho grifado no PDF.", "success");
  },

  renderPageHighlights(pageNum, layerOverride = null) {
    const layer = layerOverride || this.pageWrap(pageNum)?.querySelector(":scope > .pdf-highlight-layer");
    if (!layer) return;

    const list = (APP.currentPdfAnnotations || []).filter(h => h.page === pageNum);
    layer.innerHTML = "";
    this.renderPageLinks(layer.closest(".pdf-page-wrap"), pageNum);
    if (!list.length) return;

    const frag = document.createDocumentFragment();
    list.forEach(hl => {
      const cfg = this.colorCfg(hl.color);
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

  // Como a cor da capa, no Quadro: amostras, o + com a borda colorida, e segurar uma cor mostra o × de apagar
  renderHighlightModalColors() {
    const el = document.getElementById("pdf-hl-color-picker");
    if (!el) return;
    this.bindHighlightModalColors(el);
    const plus = '<svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg>';
    // A cor da marcação aparece mesmo que já tenha saído da paleta (se for uma capturada, ela já está entre elas)
    const captured = this.capturedColors?.().includes(APP.editingHighlightColor);
    const normal = [...new Set(captured ? this.markColors : [...this.markColors, APP.editingHighlightColor])];
    el.innerHTML = normal.map((color) => {
      const cfg = this.colorCfg(color), on = APP.editingHighlightColor === color, fixed = !this.markColors.includes(color) || this.markColors.length < 2;
      return `<div class="pdf-cover" data-color="${color}"${fixed ? " data-fixed" : ""}>
        <button type="button" class="pdf-cover-btn${on ? " is-active" : ""}" data-do="pick" style="background:${cfg.swatch}; border-color:${cfg.swatch}" title="${cfg.label}${fixed ? "" : " · segure para apagar"}" aria-label="${cfg.label}" aria-pressed="${on}"></button>
        <button type="button" class="pdf-arc-delete" data-do="delete" title="Apagar cor" aria-label="Apagar cor ${cfg.label}" tabindex="-1"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
      </div>`;
    }).join("") + `<button type="button" class="pdf-cover-btn is-custom" data-do="add" title="Adicionar uma cor" aria-label="Adicionar uma cor">${plus}</button>`;
    ColorPicker.strip(el, {
      current: this.colorCfg(APP.editingHighlightColor).swatch,
      skip: normal.map((color) => this.colorCfg(color).swatch),
      onApply: (hex) => {
        APP.editingHighlightColor = hex;
        this.renderHighlightModalColors();
      }
    })?.style.setProperty("--pd-color-size", "2.25rem");
  },

  bindHighlightModalColors(el) {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    let timer = 0, held = false;
    const stop = () => clearTimeout(timer);
    el.addEventListener("pointerdown", (e) => {
      const item = e.target.closest(".pdf-cover");
      held = false;
      stop();
      if (e.target.closest('[data-do="delete"]')) return;
      el.querySelectorAll(".pdf-cover.is-armed").forEach((other) => other.classList.remove("is-armed"));
      if (e.button === 0 && item && !("fixed" in item.dataset)) timer = setTimeout(() => { held = true; item.classList.add("is-armed"); }, 500);
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(type, stop);
    el.addEventListener("contextmenu", (e) => e.preventDefault()); // segurar o dedo não pode abrir o menu do sistema
    el.addEventListener("click", (e) => {
      const action = e.target.closest("[data-do]")?.dataset.do, color = e.target.closest(".pdf-cover")?.dataset.color;
      if (held) { held = false; return; } // soltou depois de segurar: só o × aparece
      if (action === "pick") APP.editingHighlightColor = color;
      else if (action === "delete") {
        this.markColors = this.markColors.filter((c) => c !== color);
        if (APP.pdfHighlightColor === color) APP.pdfHighlightColor = this.markColors[0];
        this.saveMarkColors();
        this.renderPdfContextMenu();
      } else if (action === "add") {
        return ColorPicker.open({
          title: "Nova cor", initialHex: this.colorCfg(APP.editingHighlightColor).swatch, anchorEl: e.target.closest("button"),
          onApply: (hex) => {
            if (!this.markColors.includes(hex)) this.markColors.push(hex);
            this.saveMarkColors();
            APP.editingHighlightColor = hex;
            this.renderHighlightModalColors();
            this.renderPdfContextMenu();
          }
        });
      } else return;
      this.renderHighlightModalColors();
    });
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
    this.renderPageHighlights(item.page);
    this.renderSelectionPopover();
    await this.persistCurrentPdfAnnotations();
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
    closeModal("pdf-highlight-modal");
    showToast("Marcação removida.", "info");
  }
});
