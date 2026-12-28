/* =========================================================================
   9.5 LEITOR DE PDF EMBUTIDO (PDF.js + SPLIT VIEW + ABA DEDICADA + 1 PDF)
========================================================================= */

const PDFViewer = {
  pdfDoc: null,
  numPages: 0,
  currentPage: 1,
  renderedPages: new Set(),
  renderingPages: new Set(),
  observer: null,
  searchOpen: false,
  searchOptionsOpen: false,
  searchCaseSensitive: false,
  searchHighlightColor: "yellow",
  searchMatches: [],
  searchOccurrences: [],
  searchMatchIdx: -1,
  renderedKey: null,
  page1Size: null,
  renderedZoom: 1.0,
  minZoom: 0.5,
  maxZoom: 10.0,
  lastFocusClient: null,
  scrollTimer: null,
  resizeTimer: null,
  wheelCommitTimer: null,
  pinchState: null,
  tapCandidate: null,
  gesturesBound: false,
  pdfFullscreen: false,

  togglePdfFullscreen(forceState) {
    this.pdfFullscreen = typeof forceState === "boolean" ? forceState : !this.pdfFullscreen;
    const panel = document.getElementById("pdf-panel");
    const btn = document.getElementById("pdf-fullscreen-btn");
    if (panel) panel.classList.toggle("is-pdf-fullscreen", this.pdfFullscreen);
    if (btn) {
      btn.innerHTML = this.pdfFullscreen
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
      const lbl = this.pdfFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do leitor PDF";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.pdfFullscreen ? "Sair da tela cheia" : "Tela cheia do leitor PDF");
      btn.setAttribute("aria-pressed", this.pdfFullscreen ? "true" : "false");
    }
  },
  lastViewportWidth: 0,
  lastCentralTap: null,
  lastTouchEndTime: 0,
  lastTouchActivity: 0,
  lastMouseRightDown: 0,
  finger1Anchor: null,
  secondFingerTap: null,
  lastSecondFingerTap: null,
  lastStrokeFinishTime: 0,
  isMouseSelecting: false,
  selectionTimer: null,
  activeStroke: null,
  _strokePathCache: new WeakMap(),

  HIGHLIGHT_COLORS: {
    yellow: { label: "Amarelo", bg: "rgba(250, 204, 21, 0.40)", strokeHi: "rgba(250, 204, 21, 0.42)", strokePen: "#eab308", swatch: "#facc15" },
    green: { label: "Verde", bg: "rgba(74, 222, 128, 0.36)", strokeHi: "rgba(74, 222, 128, 0.38)", strokePen: "#16a34a", swatch: "#4ade80" },
    blue: { label: "Azul", bg: "rgba(96, 165, 250, 0.36)", strokeHi: "rgba(96, 165, 250, 0.38)", strokePen: "#2563eb", swatch: "#60a5fa" },
    pink: { label: "Rosa", bg: "rgba(244, 114, 182, 0.36)", strokeHi: "rgba(244, 114, 182, 0.38)", strokePen: "#db2777", swatch: "#f472b6" }
  },

  getPdfKey(rec = APP.currentPdfRecord) {
    if (!rec) return null;
    return `${rec.fileName || "documento.pdf"}::${rec.size || 0}`;
  },

  async loadAnnotationsForCurrentPdf() {
    const key = this.getPdfKey();
    if (!key) {
      APP.currentPdfAnnotations = [];
      this.renderAnnotationsSidebar();
      return;
    }
    if (DB.available) {
      try {
        const rec = await DB.getPdfAnnotations(key);
        APP.currentPdfAnnotations = Array.isArray(rec?.items) ? rec.items : [];
        this.renderAnnotationsSidebar();
        return;
      } catch (err) {
        console.warn("Aviso ao carregar marcações do PDF:", err);
      }
    }
    APP.currentPdfAnnotations = [];
    this.renderAnnotationsSidebar();
  },

  async persistCurrentPdfAnnotations() {
    this.renderAnnotationsSidebar();
    const key = this.getPdfKey();
    if (!key || !DB.available) return;
    try {
      await DB.savePdfAnnotations({
        pdf_key: key,
        updatedAt: new Date().toISOString(),
        items: APP.currentPdfAnnotations || []
      });
    } catch (err) {
      console.warn("Erro ao salvar marcações do PDF:", err);
      showToast("Marcação salva em memória (erro ao gravar no IndexedDB).", "info");
    }
  },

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

  openPdfContextMenu(x, y) {
    clearTimeout(this.contextMenuCloseTimer);
    const menu = document.getElementById("pdf-context-menu");
    if (!menu) return;

    const r = 112;
    const pad = 12;
    const cx = Math.max(r + pad, Math.min(window.innerWidth - r - pad, x));
    const cy = Math.max(r + pad, Math.min(window.innerHeight - r - pad - 24, y));

    this.contextMenuCenter = { x: cx, y: cy };
    this.contextMenuPage = "root";
    this.contextMenuHoverId = null;

    menu.style.left = `${Math.round(cx - r)}px`;
    menu.style.top = `${Math.round(cy - r)}px`;
    menu.classList.remove("hidden");
    menu.setAttribute("data-open", "false");
    this.renderPdfContextMenu();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.contextMenuCenter) menu.setAttribute("data-open", "true");
      });
    });
  },

  closePdfContextMenu() {
    const menu = document.getElementById("pdf-context-menu");
    this.contextMenuCenter = null;
    this.contextMenuHoverId = null;
    if (!menu || menu.classList.contains("hidden")) return;
    if (menu.getAttribute("data-open") === "false") return;
    menu.setAttribute("data-open", "false");
    clearTimeout(this.contextMenuCloseTimer);
    this.contextMenuCloseTimer = setTimeout(() => {
      if (!this.contextMenuCenter) {
        menu.classList.add("hidden");
        menu.innerHTML = "";
      }
    }, 220);
  },

  formatDrawWidth(w) {
    return Number(Number(w || 0).toFixed(2)).toString();
  },

  getDrawStrokeWidth(style = APP.pdfDrawStyle) {
    if (style === "laser") return APP.pdfLaserWidth || 3.5;
    return style === "pen" ? (APP.pdfPenWidth || 2.4) : (APP.pdfHighlighterWidth || 14);
  },

  onDynamicWidthWheel(e, style) {
    if (style !== "highlighter" && style !== "pen" && style !== "laser") return;
    e.preventDefault();
    e.stopPropagation();
    const isLaser = style === "laser";
    const isPen = style === "pen" || isLaser;
    const step = isPen ? 0.25 : 1;
    const minW = isPen ? 0.25 : 2;
    const maxW = isLaser ? 16 : (isPen ? 24 : 48);
    const cur = this.getDrawStrokeWidth(style);
    const rawNext = cur + (e.deltaY < 0 ? step : -step);
    const rounded = isPen ? Math.round(rawNext * 4) / 4 : Math.round(rawNext);
    const next = Math.min(maxW, Math.max(minW, rounded));
    if (next !== cur) {
      if (isLaser) APP.pdfLaserWidth = next;
      else if (isPen) APP.pdfPenWidth = next;
      else APP.pdfHighlighterWidth = next;
    }

    if (!isLaser) {
      const styleChanged = APP.pdfDrawStyle !== style || APP.pdfMarkTool !== "draw";
      APP.pdfDrawStyle = style;
      APP.pdfMarkTool = "draw";
      if (styleChanged) this.syncDrawLayersInteractive();
    }

    const wText = `${this.formatDrawWidth(next)}px`;
    const baseName = isLaser ? "Caneta laser" : (isPen ? "Caneta" : "Marca-texto");
    const label = `${baseName} • ${wText} (role o mouse)`;

    if (!isLaser) {
      ["highlighter", "pen"].forEach(id => {
        const btn = document.querySelector(`#pdf-context-menu [data-item-id="${id}"]`);
        if (btn) btn.setAttribute("data-active", id === style ? "true" : "false");
      });
    }

    const activeBtn = document.querySelector(`#pdf-context-menu [data-item-id="${style}"]`);
    if (activeBtn) {
      activeBtn.setAttribute("title", label);
      activeBtn.setAttribute("aria-label", label);
      const badgeEl = activeBtn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = wText;
    }

    const cap = document.querySelector("#pdf-context-menu .pdf-radial-caption");
    if (cap && this.contextMenuHoverId === style) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  getContextMenuItems() {
    const hasStrokes = (APP.currentPdfAnnotations || []).some(a => a.kind === "stroke");
    if (this.contextMenuPage === "draw") {
      const hiText = `${this.formatDrawWidth(APP.pdfHighlighterWidth)}px`;
      const penText = `${this.formatDrawWidth(APP.pdfPenWidth)}px`;
      const list = [
        {
          id: "highlighter",
          label: `Marca-texto • ${hiText} (role o mouse)`,
          active: APP.pdfDrawStyle === "highlighter",
          sizeBadge: hiText,
          icon: `<rect x="3.5" y="19" width="17" height="2.6" rx="1.3" fill="currentColor" fill-opacity="0.38" stroke="none"/><path stroke-linecap="round" stroke-linejoin="round" d="M14.5 3.5l5 5-7.5 7.5-5-5 7.5-7.5zM7 11l-2.5 5 3 2 4.5-2"/>`
        },
        {
          id: "pen",
          label: `Caneta • ${penText} (role o mouse)`,
          active: APP.pdfDrawStyle === "pen",
          sizeBadge: penText,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 19l7-7 3 3-7 7-3-3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>`
        },
        ...Object.entries(this.HIGHLIGHT_COLORS).map(([k, cfg]) => ({
          id: `color_${k}`,
          label: `Cor: ${cfg.label}`,
          swatch: cfg.swatch,
          active: APP.pdfHighlightColor === k
        })),
        {
          id: "undo",
          label: "Desfazer traço",
          disabled: !hasStrokes,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
        }
      ];
      const step = (Math.PI * 2) / list.length;
      return list.map((item, idx) => ({ ...item, angle: -Math.PI / 2 + idx * step }));
    }

    if (this.contextMenuPage === "shapes") {
      const list = [
        { id: "shape_rect", label: "Quadrado / retângulo (Shift: proporção igual)", active: this.activeShape === "rect", icon: `<rect x="4" y="5" width="16" height="14" rx="1.5"/>` },
        { id: "shape_circle", label: "Círculo / elipse (Shift: círculo exato)", active: this.activeShape === "circle", icon: `<circle cx="12" cy="12" r="8.5"/>` },
        { id: "shape_arrow", label: "Seta (Shift: ângulos de 45°)", active: this.activeShape === "arrow", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>` },
        ...Object.entries(this.HIGHLIGHT_COLORS).map(([k, cfg]) => ({
          id: `color_${k}`,
          label: `Cor: ${cfg.label}`,
          swatch: cfg.swatch,
          active: APP.pdfHighlightColor === k
        })),
        {
          id: "undo",
          label: "Desfazer",
          disabled: !hasStrokes,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
        }
      ];
      const step = (Math.PI * 2) / list.length;
      return list.map((item, idx) => ({ ...item, angle: -Math.PI / 2 + idx * step }));
    }

    const rootList = [
      {
        id: "draw",
        label: "Mão livre",
        active: APP.pdfMarkTool === "draw" && !this.activeShape,
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>`
      },
      {
        id: "shapes",
        label: "Formas",
        active: APP.pdfMarkTool === "draw" && !!this.activeShape,
        icon: `<rect x="3" y="3" width="9" height="9" rx="1"/><circle cx="16" cy="16" r="5"/>`
      },
      {
        id: "select",
        label: "Seleção (mover e redimensionar)",
        active: APP.pdfMarkTool === "select",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 3l14 8-6.2 1.6L9.5 19 5 3z"/>`
      },
      {
        id: "link",
        label: "Criar link",
        active: APP.pdfMarkTool === "link",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M13.8 10.2a4 4 0 00-5.6 0l-4 4a4 4 0 105.6 5.6l1.1-1.1m-.7-4.9a4 4 0 005.6 0l4-4a4 4 0 00-5.6-5.6l-1.1 1.1"/>`
      },
      {
        id: "laser",
        label: `Caneta laser • ${this.formatDrawWidth(APP.pdfLaserWidth || 3.5)}px (role o mouse)`,
        active: APP.pdfMarkTool === "laser",
        sizeBadge: `${this.formatDrawWidth(APP.pdfLaserWidth || 3.5)}px`,
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/>`
      },
      {
        id: "text",
        label: "Marcação (Texto)",
        active: APP.pdfMarkTool === "text",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 11l-6 6v3h9l3-3"/><path stroke-linecap="round" stroke-linejoin="round" d="M22 12l-4.6 4.6a2 2 0 01-2.8 0l-5.2-5.2a2 2 0 010-2.8L14 4"/>`
      },
      {
        id: "undo",
        label: "Desfazer traço",
        disabled: !hasStrokes,
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
      },
      {
        id: "exit",
        label: "Sair da marcação",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/><path stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" d="M4 4l16 16"/>`
      }
    ];
    const step = (Math.PI * 2) / rootList.length;
    return rootList.map((item, idx) => ({ ...item, angle: -Math.PI / 2 + idx * step }));
  },

  handleContextMenuItemClick(itemId) {
    if (itemId === "hub") {
      if (this.contextMenuPage !== "root") {
        this.contextMenuPage = "root";
        this.contextMenuHoverId = null;
        this.renderPdfContextMenu();
      } else {
        this.closePdfContextMenu();
      }
      return;
    }
    if (itemId === "shapes") {
      this.activeShape = this.activeShape || "rect";
      this.setMarkTool("draw");
      this.contextMenuPage = "shapes";
      this.contextMenuHoverId = null;
      this.renderPdfContextMenu();
      return;
    }
    if (itemId && itemId.startsWith("shape_")) {
      this.activeShape = itemId.slice(6);
      this.setMarkTool("draw");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "draw") {
      this.activeShape = null;
      this.setMarkTool("draw");
      this.contextMenuPage = "draw";
      this.contextMenuHoverId = null;
      this.renderPdfContextMenu();
      return;
    }
    if (itemId === "select") {
      this.setMarkTool("select");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "link") {
      this.setMarkTool("link");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "laser") {
      this.setMarkTool("laser");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "text") {
      this.setMarkTool("text");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "highlighter" || itemId === "pen") {
      this.setDrawStyle(itemId);
      return;
    }
    if (itemId && itemId.startsWith("color_")) {
      this.setHighlightColor(itemId.slice(6));
      return;
    }
    if (itemId === "undo") {
      this.undoLastStroke();
      return;
    }
    if (itemId === "exit") {
      this.toggleMarkMode(false);
    }
  },

  updateContextMenuHoverUI(hoverId) {
    const menu = document.getElementById("pdf-context-menu");
    if (!menu || menu.classList.contains("hidden")) return;
    this.contextMenuHoverId = hoverId;

    menu.querySelectorAll(".pdf-radial-item").forEach(btn => {
      btn.setAttribute("data-hovered", btn.dataset.itemId === hoverId ? "true" : "false");
    });
    const hubBtn = menu.querySelector(".pdf-radial-hub-btn");
    if (hubBtn) {
      hubBtn.setAttribute("data-hovered", hoverId === "hub" ? "true" : "false");
    }

    const cap = menu.querySelector(".pdf-radial-caption");
    if (cap) {
      let text = "";
      if (hoverId === "hub") {
        text = this.contextMenuPage !== "root" ? "Voltar" : "Fechar menu";
      } else if (hoverId) {
        const match = this.getContextMenuItems().find(i => i.id === hoverId);
        text = match?.label || "";
      }
      cap.textContent = text;
      cap.setAttribute("data-visible", text ? "true" : "false");
    }
  },

  handleContextMenuMouseMove(e) {
    if (!this.contextMenuCenter) return;
    const dx = e.clientX - this.contextMenuCenter.x;
    const dy = e.clientY - this.contextMenuCenter.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 165) {
      this.closePdfContextMenu();
      return;
    }

    let nextHover = null;
    if (dist < 46) {
      nextHover = "hub";
    } else if (dist <= 135) {
      const items = this.getContextMenuItems();
      const angle = Math.atan2(dy, dx);
      let best = null;
      let bestDiff = Infinity;
      items.forEach(it => {
        let diff = Math.abs(angle - it.angle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff < bestDiff) {
          bestDiff = diff;
          best = it;
        }
      });
      if (best && !best.disabled && bestDiff <= (Math.PI / items.length + 0.08)) {
        nextHover = best.id;
      }
    }

    if (nextHover !== this.contextMenuHoverId) {
      this.updateContextMenuHoverUI(nextHover);
    }
  },

  renderPdfContextMenu() {
    const menu = document.getElementById("pdf-context-menu");
    if (!menu || menu.classList.contains("hidden")) return;
    if (!APP.pdfMarkMode || !this.pdfDoc || !this.isPanelVisible()) {
      this.closePdfContextMenu();
      return;
    }

    const items = this.getContextMenuItems();
    const radius = 78;
    const hoverShift = 8;
    const isSub = this.contextMenuPage !== "root";
    const hubIcon = isSub
      ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
      : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;

    const itemsHtml = items.map(it => {
      const rx = +(Math.cos(it.angle) * radius).toFixed(2);
      const ry = +(Math.sin(it.angle) * radius).toFixed(2);
      const rxh = +(Math.cos(it.angle) * (radius + hoverShift)).toFixed(2);
      const ryh = +(Math.sin(it.angle) * (radius + hoverShift)).toFixed(2);
      const inner = it.swatch
        ? `<span class="w-5 h-5 rounded-full border border-slate-900/20 shadow-sm" style="background:${it.swatch}"></span>`
        : `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">${it.icon}</svg>${it.sizeBadge ? `<span data-draw-width-badge class="absolute -bottom-1 -right-1.5 px-1 py-[1px] rounded-full text-[8.5px] font-bold leading-none bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border border-white/80 dark:border-slate-900 shadow-sm pointer-events-none">${escapeHtml(it.sizeBadge)}</span>` : ""}`;

      return `
        <button type="button" data-item-id="${it.id}" data-swatch="${it.swatch ? 'true' : 'false'}"
          data-active="${it.active ? 'true' : 'false'}"
          data-hovered="${this.contextMenuHoverId === it.id ? 'true' : 'false'}"
          ${it.disabled ? "disabled" : ""}
          ${(it.id === "highlighter" || it.id === "pen" || it.id === "laser") ? `onwheel="PDFViewer.onDynamicWidthWheel(event, '${it.id}')"` : ""}
          onmouseenter="PDFViewer.updateContextMenuHoverUI('${it.id}')"
          onclick="event.stopPropagation(); PDFViewer.handleContextMenuItemClick('${it.id}')"
          title="${escapeHtml(it.label)}" aria-label="${escapeHtml(it.label)}"
          style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px;"
          class="pdf-radial-item">
          ${inner}
        </button>
      `;
    }).join("");

    menu.innerHTML = `
      <div class="pdf-radial-ring" onclick="if(PDFViewer.contextMenuHoverId && PDFViewer.contextMenuHoverId !== 'hub') PDFViewer.handleContextMenuItemClick(PDFViewer.contextMenuHoverId);"></div>
      ${itemsHtml}
      <div class="pdf-radial-hub">
        <button type="button" class="pdf-radial-hub-btn" data-hovered="${this.contextMenuHoverId === 'hub' ? 'true' : 'false'}"
          onmouseenter="PDFViewer.updateContextMenuHoverUI('hub')"
          onclick="event.stopPropagation(); PDFViewer.handleContextMenuItemClick('hub')"
          title="${isSub ? 'Voltar' : 'Fechar menu'}" aria-label="${isSub ? 'Voltar' : 'Fechar menu'}">
          ${hubIcon}
        </button>
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>
    `;
    if (this.contextMenuHoverId) {
      this.updateContextMenuHoverUI(this.contextMenuHoverId);
    }
  },

  // Seleção: move e redimensiona desenhos e formas (os grifos de texto ficam presos ao texto).
  selectedStrokeId: null,

  getStrokeById(id) {
    return (APP.currentPdfAnnotations || []).find(a => a.id === id && a.kind === "stroke") || null;
  },

  getStrokeBounds(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  },

  hitTestStroke(pageNum, px, py, wr) {
    const strokes = (APP.currentPdfAnnotations || []).filter(a => a.kind === "stroke" && a.page === pageNum).reverse();
    const near = strokes.find(st => {
      const tol = Math.max(10, (st.width || 14) * (APP.pdfZoom || 1) / 2 + 6);
      return st.points.some((p, i) => {
        const q = st.points[i + 1] || p;
        const ax = p[0] * wr.width, ay = p[1] * wr.height;
        const dx = q[0] * wr.width - ax, dy = q[1] * wr.height - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(px - ax - t * dx, py - ay - t * dy) <= tol;
      });
    });
    if (near) return near;
    // Clique dentro de um retângulo ou elipse também seleciona
    return strokes.find(st => {
      if (st.shape !== "rect" && st.shape !== "circle") return false;
      const b = this.getStrokeBounds(st.points);
      const x = px / wr.width, y = py / wr.height;
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    }) || null;
  },

  renderSelectionBox(wrap) {
    if (!wrap) return;
    wrap.querySelector(":scope > .pdf-select-box")?.remove();
    const st = APP.pdfMarkMode && APP.pdfMarkTool === "select" ? this.getStrokeById(this.selectedStrokeId) : null;
    if (!st || st.page !== parseInt(wrap.dataset.page, 10)) return;
    const b = this.getStrokeBounds(st.points);
    const box = document.createElement("div");
    box.className = "pdf-select-box";
    box.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`;
    box.innerHTML = ["nw", "ne", "sw", "se"].map(c => `<span class="pdf-select-handle" data-corner="${c}"></span>`).join("")
      + `<button type="button" class="pdf-select-delete" title="Excluir (Delete)" aria-label="Excluir">×</button>`;
    wrap.appendChild(box);
  },

  selectStroke(id) {
    this.selectedStrokeId = id;
    document.querySelectorAll("#pdf-viewport .pdf-page-wrap").forEach(w => this.renderSelectionBox(w));
  },

  async deleteSelectedStroke() {
    const st = this.getStrokeById(this.selectedStrokeId);
    if (!st) return;
    APP.currentPdfAnnotations.splice(APP.currentPdfAnnotations.indexOf(st), 1);
    this.selectStroke(null);
    await this.persistCurrentPdfAnnotations();
    this.renderPageDraws(st.page);
    this.renderToolbar();
  },

  bindStrokeSelection(vp) {
    let drag = null;
    vp.addEventListener("pointerdown", (e) => {
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "select" || !this.pdfDoc) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const wrap = e.target.closest(".pdf-page-wrap");
      if (!wrap) return;
      e.preventDefault();
      if (e.target.closest(".pdf-select-delete")) { this.deleteSelectedStroke(); return; }
      const wr = wrap.getBoundingClientRect();
      const pageNum = parseInt(wrap.dataset.page, 10);
      const corner = e.target.closest(".pdf-select-handle")?.dataset.corner || null;
      const st = corner
        ? this.getStrokeById(this.selectedStrokeId)
        : this.hitTestStroke(pageNum, e.clientX - wr.left, e.clientY - wr.top, wr);
      this.selectStroke(st?.id || null);
      if (!st) return;
      try { wrap.setPointerCapture(e.pointerId); } catch (_) { }
      drag = { pointerId: e.pointerId, st, wrap, wr, corner, x: e.clientX, y: e.clientY, orig: st.points, box: this.getStrokeBounds(st.points), moved: false };
    });

    vp.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { box, wr, corner } = drag;
      let dx = (e.clientX - drag.x) / wr.width, dy = (e.clientY - drag.y) / wr.height;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
      drag.moved = true;
      let map;
      if (corner) {
        const west = corner.includes("w"), north = corner.includes("n");
        const ax = west ? box.x + box.w : box.x, ay = north ? box.y + box.h : box.y;
        const cx = west ? box.x : box.x + box.w, cy = north ? box.y : box.y + box.h;
        const clamp = v => Math.min(1, Math.max(0, v));
        let sx = box.w > 0.002 ? Math.max(0.05, (clamp(cx + dx) - ax) / (cx - ax)) : 1;
        let sy = box.h > 0.002 ? Math.max(0.05, (clamp(cy + dy) - ay) / (cy - ay)) : 1;
        if (e.shiftKey) sx = sy = Math.min(sx, sy);
        map = ([x, y]) => [ax + (x - ax) * sx, ay + (y - ay) * sy];
      } else {
        dx = Math.min(1 - box.x - box.w, Math.max(-box.x, dx));
        dy = Math.min(1 - box.y - box.h, Math.max(-box.y, dy));
        map = ([x, y]) => [x + dx, y + dy];
      }
      drag.st.points = drag.orig.map(p => map(p).map(v => +v.toFixed(4)));
      this.renderPageDraws(drag.st.page);
    });

    const end = async (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { moved } = drag;
      drag = null;
      if (!moved) return;
      this.lastStrokeFinishTime = performance.now();
      await this.persistCurrentPdfAnnotations();
      this.renderToolbar();
    };
    vp.addEventListener("pointerup", end);
    vp.addEventListener("pointercancel", end);

    document.addEventListener("keydown", (e) => {
      if (!this.selectedStrokeId || !this.isPanelVisible()) return;
      if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "Escape") this.selectStroke(null);
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); this.deleteSelectedStroke(); }
    });
  },

  syncDrawLayersInteractive() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    const isDraw = !!(APP.pdfMarkMode && (APP.pdfMarkTool === "draw" || APP.pdfMarkTool === "laser" || APP.pdfMarkTool === "link"));
    vp.querySelectorAll(".pdf-draw-layer").forEach(svg => {
      svg.setAttribute("data-drawing", APP.pdfMarkMode && APP.pdfMarkTool === "select" ? "select" : isDraw ? "true" : "false");
    });
    this.selectStroke(APP.pdfMarkMode && APP.pdfMarkTool === "select" ? this.selectedStrokeId : null);
  },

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
  activeShape: null,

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

  strokeRedoStack: [],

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
  },

  formatBytes(bytes) {
    if (!bytes) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  },

  ensureWorker() {
    if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.min.js";
    }
  },

  async saveAndOpen(arrayBuffer, fileName) {
    const bytes = new Uint8Array(arrayBuffer);
    const header = String.fromCharCode(...bytes.slice(0, 5));
    if (header !== "%PDF-") {
      showToast("O arquivo selecionado não é um PDF válido.", "error");
      return;
    }

    const storedCopy = arrayBuffer.slice(0);
    const record = {
      slot_id: "active",
      fileName: fileName || "documento.pdf",
      size: storedCopy.byteLength,
      updatedAt: new Date().toISOString(),
      data: storedCopy
    };

    APP.currentPdfRecord = record;
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    if (DB.available) {
      try {
        await DB.saveActivePdf(record);
      } catch (err) {
        console.warn("Erro ao salvar PDF no IndexedDB:", err);
        showToast("PDF aberto em memória (não foi possível gravar no IndexedDB).", "info");
      }
    }
    await this.loadAnnotationsForCurrentPdf();

    this.currentPage = 1;
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchOptionsOpen = false;
    this.searchMatchIdx = -1;
    APP.pdfSearchQuery = "";
    this.renderedKey = null;
    this.page1Size = null;
    this.renderHeaderIndicator();
    this.renderSelectionPopover();

    if (!this.isPanelVisible()) {
      if (window.innerWidth >= 1024 && APP.activeTab !== "pdf") {
        APP.pdfSplitOpen = true;
      } else {
        APP.activeTab = "pdf";
        renderNavigation();
      }
    }

    syncPdfLayout(true);
    showToast(`PDF ativo salvo: ${record.fileName}`, "success");
  },

  async removeActivePdf() {
    if (DB.available) {
      try { await DB.clearActivePdf(); } catch (err) { console.warn(err); }
    }
    if (this.pdfDoc) {
      try { await this.pdfDoc.destroy(); } catch (_) { }
    }
    this.pdfDoc = null;
    this.numPages = 0;
    this.currentPage = 1;
    this.renderedKey = null;
    this.page1Size = null;
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchOptionsOpen = false;
    this.searchMatchIdx = -1;
    APP.currentPdfRecord = null;
    APP.pdfSearchQuery = "";
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    APP.currentPdfAnnotations = [];
    this.renderHeaderIndicator();
    this.renderToolbar();
    this.renderSelectionPopover();
    this.renderEmptyUpload();
    showToast("PDF removido do armazenamento local.", "info");
  },

  loadTutorialTestPdf() {
    const bin = atob(TUTORIAL_TEST_PDF_BASE64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.saveAndOpen(bytes.buffer, "tutorial-paperdash-teste.pdf");
  },

  isPanelVisible() {
    const panel = document.getElementById("pdf-panel");
    return panel && !panel.classList.contains("hidden");
  },

  renderHeaderIndicator() {
    const dot = document.getElementById("header-pdf-dot");
    const btn = document.getElementById("header-pdf-btn");
    const hasPdf = !!APP.currentPdfRecord;
    if (dot) dot.classList.toggle("hidden", !hasPdf);

    if (btn) {
      const isOpen = this.isPanelVisible();
      btn.dataset.active = isOpen ? "true" : "false";
      btn.setAttribute("aria-pressed", isOpen ? "true" : "false");
      btn.title = isOpen
        ? (APP.activeTab === "pdf" ? "Voltar para Split View" : "Fechar Split View do PDF")
        : (hasPdf ? "Abrir Leitor de PDF (Split View)" : "Carregar ou Abrir PDF");
    }
  },

  renderToolbar() {
    const tb = document.getElementById("pdf-toolbar");
    if (!tb) return;

    let mainBar = tb.querySelector("#pdf-toolbar-main");
    let searchWrap = tb.querySelector("#pdf-search-wrap");
    let searchInner = tb.querySelector("#pdf-search-inner");
    if (!mainBar || !searchWrap || !searchInner) {
      tb.innerHTML = `
        <div id="pdf-toolbar-main" class="w-full"></div>
        <div id="pdf-search-wrap" class="section-collapse-wrap w-full" data-open="false">
          <div id="pdf-search-inner" class="section-collapse-inner"></div>
        </div>
      `;
      mainBar = tb.querySelector("#pdf-toolbar-main");
      searchWrap = tb.querySelector("#pdf-search-wrap");
      searchInner = tb.querySelector("#pdf-search-inner");
    }

    const isDedicatedTab = APP.activeTab === "pdf";
    const isDesktopWide = window.innerWidth >= 1024;
    const rec = APP.currentPdfRecord;

    if (!rec) {
      mainBar.innerHTML = `
        <div class="w-full flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">Leitor de PDF</span>
            <span class="text-[11px] text-slate-400 hidden sm:inline">• Limite: 1 arquivo ativo</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button onclick="openPdfSettingsModal()" title="Configurações do leitor de PDF" aria-label="Configurações do leitor de PDF" class="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            </button>
            ${isDedicatedTab && isDesktopWide ? `
              <button onclick="togglePdfMode()" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Split View</button>
            ` : !isDedicatedTab ? `
              <button onclick="switchTab('pdf')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Aba Dedicada</button>
              <button onclick="closePdfSplit()" title="Fechar Split View" aria-label="Fechar Split View" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            ` : ""}
          </div>
        </div>
      `;
      searchWrap.setAttribute("data-open", "false");
      this.renderAnnotationsSidebar();
      return;
    }

    const zoomPct = Math.round(APP.pdfZoom * 100);
    const visiblePages = this.getVisiblePagesForMode();
    const displayPageVal = APP.pdfViewMode === "double" && visiblePages.length ? visiblePages[0] : this.currentPage;
    const pageSuffix = APP.pdfViewMode === "double" && visiblePages.length === 2
      ? `–${visiblePages[1]} / ${this.numPages || "?"}`
      : `/ ${this.numPages || "?"}`;

    mainBar.innerHTML = `
      <div class="w-full flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="PDFViewer.toggleSearchBar()" title="Buscar no PDF" aria-label="Buscar no PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg ${this.searchOpen ? 'bg-brand-600 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'} transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"/></svg>
          </button>
        </div>

        <div class="flex-1 min-w-0 flex items-center justify-center px-1">
          <div class="flex items-center gap-2 min-w-0 max-w-full h-7">
            <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            <span class="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title="${escapeHtml(rec.fileName)} (${this.formatBytes(rec.size)})">${escapeHtml(rec.fileName)}</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button onclick="PDFViewer.stepPage(-1)" title="Página anterior" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&lsaquo;</button>
          <div class="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 h-7">
            <input id="pdf-page-input" type="number" min="1" max="${Math.max(1, this.numPages)}" value="${displayPageVal}" onchange="PDFViewer.goToPage(parseInt(this.value || '1', 10))" class="w-11 h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-center text-xs tabular-nums outline-none focus:ring-2 focus:ring-brand-500" />
            <span class="tabular-nums text-slate-400">${pageSuffix}</span>
          </div>
          <button onclick="PDFViewer.stepPage(1)" title="Próxima página" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&rsaquo;</button>

          <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>

          <button onclick="PDFViewer.changeZoom(-0.15)" title="Diminuir zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">-</button>
          <button id="pdf-zoom-btn" onclick="PDFViewer.fitWidth()" title="Ajustar à largura" class="h-7 px-1.5 inline-flex items-center justify-center rounded-lg text-[11px] font-medium tabular-nums ${APP.pdfFitWidth ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'} transition">${zoomPct}%</button>
          <button onclick="PDFViewer.changeZoom(0.15)" title="Aumentar zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">+</button>

          <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>

          <button onclick="PDFViewer.toggleMarkMode()" title="${APP.pdfMarkMode ? 'Desativar modo de marcação (ou duplo clique no centro)' : 'Ativar modo de marcação (ou duplo clique no centro)'}" aria-label="Modo de marcação" class="relative h-7 w-7 inline-flex items-center justify-center rounded-lg ${APP.pdfMarkMode ? 'bg-amber-500 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'} transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
            ${(APP.currentPdfAnnotations || []).length ? `<span class="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">${APP.currentPdfAnnotations.length}</span>` : ""}
          </button>

          <button onclick="openPdfSettingsModal()" title="Configurações do leitor de PDF" aria-label="Configurações do leitor de PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          </button>

          ${isDesktopWide ? `
            <button onclick="togglePdfMode()" title="${isDedicatedTab ? "Abrir em Split View" : "Abrir em Aba Dedicada"}" aria-label="${isDedicatedTab ? "Abrir em Split View" : "Abrir em Aba Dedicada"}" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 transition">
              ${isDedicatedTab
          ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
          : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/></svg>`}
            </button>
          ` : ""}

          ${isDesktopWide && !isDedicatedTab ? `
            <button onclick="toggleSplitOrientation()" title="${APP.splitOrientation === "vertical" ? "Split View: Lado a lado" : "Split View: Cima e baixo"}" aria-label="Alternar orientação do Split View" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
              ${APP.splitOrientation === "vertical"
          ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
          : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`}
            </button>
          ` : ""}

          <button onclick="triggerPdfUpload()" title="Trocar PDF (substitui o PDF atual mantendo suas notas)" aria-label="Trocar PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
          </button>

          <button onclick="PDFViewer.removeActivePdf()" title="Remover PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>

          ${!isDedicatedTab ? `
            <button onclick="closePdfSplit()" title="Fechar Split View" aria-label="Fechar Split View" class="h-7 w-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          ` : ""}
        </div>
      </div>

    `;

    if (this.searchOpen) {
      const hasQuery = !!APP.pdfSearchQuery.trim();
      const totalOcc = this.searchOccurrences.length;
      const occText = totalOcc === 0
        ? "0 ocorrências"
        : `${this.searchMatchIdx + 1} de ${totalOcc} ${totalOcc === 1 ? "ocorrência" : "ocorrências"}`;
      const hlCfg = this.HIGHLIGHT_COLORS[this.searchHighlightColor] || this.HIGHLIGHT_COLORS.yellow;
      const wasClosed = searchWrap.getAttribute("data-open") !== "true";

      const arrowHtml = hasQuery ? `
        <button type="button" onclick="PDFViewer.toggleSearchOptions()" title="${this.searchOptionsOpen ? 'Ocultar opções de busca' : 'Mais opções de busca'}" aria-label="Mais opções de busca"
          class="p-1.5 rounded-lg border ${this.searchOptionsOpen ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'} transition shrink-0">
          <svg class="w-3.5 h-3.5 transition-transform" style="${this.searchOptionsOpen ? 'transform: rotate(180deg);' : ''}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      ` : "";

      const optionsHtml = hasQuery && this.searchOptionsOpen ? `
        <div style="width: 12%; min-width: 260px; max-width: 100%;" class="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">${occText}</span>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" onclick="PDFViewer.stepSearch(-1)" ${!totalOcc ? 'disabled' : ''} title="Ocorrência anterior" class="px-2 py-0.5 rounded-md text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40">&lsaquo;</button>
              <button type="button" onclick="PDFViewer.stepSearch(1)" ${!totalOcc ? 'disabled' : ''} title="Próxima ocorrência" class="px-2 py-0.5 rounded-md text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40">&rsaquo;</button>
            </div>
          </div>
          <div class="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
            <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
              <button type="button" onclick="PDFViewer.cycleSearchHighlightColor()" title="Trocar cor da marcação (atual: ${hlCfg.label})" aria-label="Trocar cor da marcação"
                class="w-4 h-4 rounded-full shrink-0 border border-black/20 dark:border-white/30 shadow-sm transition hover:scale-110"
                style="background:${hlCfg.swatch};"></button>
              <button type="button" onclick="PDFViewer.autoHighlightCurrentSearchResult()" ${!totalOcc ? 'disabled' : ''} title="Marcar apenas a ocorrência selecionada"
                class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400 dark:hover:border-brand-500 disabled:opacity-40 transition">
                Marcar atual
              </button>
              <button type="button" onclick="PDFViewer.autoHighlightSearchResults()" ${!totalOcc ? 'disabled' : ''} title="Marcar todas as ocorrências encontradas"
                class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400 dark:hover:border-brand-500 disabled:opacity-40 transition">
                Marcar todas
              </button>
            </div>
            <button type="button" onclick="PDFViewer.toggleSearchCaseSensitive()" title="Pesquisar respeitando maiúsculas e minúsculas"
              class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 ${this.searchCaseSensitive ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
              Aa
            </button>
          </div>
        </div>
      ` : "";

      const existingInput = searchInner.querySelector("#pdf-search-input");
      const existingArrowSlot = searchInner.querySelector("#pdf-search-arrow-slot");
      const existingOptionsSlot = searchInner.querySelector("#pdf-search-options-slot");

      if (!wasClosed && existingInput && existingArrowSlot && existingOptionsSlot) {
        if (existingInput.value !== APP.pdfSearchQuery) {
          existingInput.value = APP.pdfSearchQuery;
          this.syncSearchInputMirror(false, true);
        }
        existingArrowSlot.innerHTML = arrowHtml;
        existingOptionsSlot.innerHTML = optionsHtml;
      } else {
        searchInner.innerHTML = `
          <div style="padding: 6px 10px 4px 27px;" class="relative w-full flex flex-col items-start gap-1.5">
            <svg class="pdf-search-connector" viewBox="0 0 28 24" aria-hidden="true">
              <path d="M 14 0 L 14 13 Q 14 19.5 20.5 19.5 L 27 19.5" />
            </svg>
            <div style="width: 12%; min-width: 220px; max-width: 100%;" class="pdf-search-bar-reveal flex items-center gap-1.5">
              <div class="pdf-search-input-shell flex-1 min-w-0 flex">
                <div id="pdf-search-mirror" aria-hidden="true" class="pdf-search-mirror px-2.5 py-1 text-xs"></div>
                <input id="pdf-search-input" type="text" value="${escapeHtml(APP.pdfSearchQuery)}" placeholder="Buscar no PDF..."
                  onkeydown="if(event.key==='Enter'){ event.preventDefault(); PDFViewer.runSearch(this.value, event.shiftKey ? -1 : 1); }"
                  oncompositionstart="PDFViewer._searchComposing = true"
                  oncompositionend="PDFViewer._searchComposing = false; PDFViewer.syncSearchInputMirror(true, false)"
                  onscroll="PDFViewer.syncSearchMirrorScroll()"
                  oninput="PDFViewer.onSearchInputChange(this.value)"
                  class="w-full min-w-0 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs outline-none" />
              </div>
              <span id="pdf-search-arrow-slot" class="shrink-0">${arrowHtml}</span>
            </div>
            <div id="pdf-search-options-slot" class="w-full">${optionsHtml}</div>
          </div>
        `;
        this._searchMirrorPrevVal = "";
        this.syncSearchInputMirror(false, true);
      }

      if (wasClosed) {
        searchWrap.setAttribute("data-open", "false");
        void searchWrap.offsetWidth;
        requestAnimationFrame(() => searchWrap.setAttribute("data-open", "true"));
      } else {
        searchWrap.setAttribute("data-open", "true");
      }
    } else {
      searchWrap.setAttribute("data-open", "false");
    }
    this.renderAnnotationsSidebar();
  },

  renderEmptyUpload() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    vp.style.touchAction = "pan-x pan-y";
    vp.innerHTML = `
      <div class="min-h-[55vh] flex items-center justify-center p-2">
        <div id="pdf-dropzone"
          ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40','dark:bg-brand-950/30')"
          ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40','dark:bg-brand-950/30')"
          ondrop="PDFViewer.handleDrop(event)"
          class="max-w-md w-full text-center p-7 rounded-3xl bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 shadow-sm space-y-4 transition">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 11v6m-3-3l3-3 3 3" />
            </svg>
          </div>
          <div class="space-y-1.5">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Nenhum PDF carregado</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Selecione ou arraste um arquivo <code class="font-mono">.pdf</code>. Apenas <strong>1 PDF</strong> fica salvo por vez no <code class="font-mono">IndexedDB</code>: ao carregar outro, ele substitui o anterior sem alterar seu JSON ou anotações.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button onclick="triggerPdfUpload()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
              Selecionar arquivo PDF
            </button>
            <button onclick="PDFViewer.loadTutorialTestPdf()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
              Carregar PDF de teste
            </button>
          </div>
          <p class="text-[11px] text-slate-400 dark:text-slate-500">
            Você também pode selecionar manualmente <code class="font-mono">tutorial-paperdash-teste.pdf</code> na pasta do projeto.
          </p>
        </div>
      </div>
    `;
  },

  handleDrop(e) {
    e.preventDefault();
    const dz = document.getElementById("pdf-dropzone");
    if (dz) dz.classList.remove("border-brand-500", "bg-brand-50/40", "dark:bg-brand-950/30");
    const file = e.dataTransfer?.files?.[0];
    if (file) this.readAndLoadFile(file);
  },

  async readAndLoadFile(file) {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      showToast("Selecione um arquivo com extensão .pdf.", "error");
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      await this.saveAndOpen(buf, file.name);
    } catch (err) {
      console.error(err);
      showToast("Não foi possível ler o arquivo PDF.", "error");
    }
  },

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

  flashTapHint(side) {
    const el = document.getElementById(side === "left" ? "pdf-tap-left" : "pdf-tap-right");
    if (!el) return;
    el.classList.remove("opacity-0");
    el.classList.add("opacity-100");
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => {
      el.classList.remove("opacity-100");
      el.classList.add("opacity-0");
    }, 260);
  },

  bindGestures() {
    if (this.gesturesBound) return;
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    this.gesturesBound = true;

    bindDraggableSelectionPopover(document.getElementById("pdf-selection-popover"), (left, top) => {
      const rect = APP.pendingPdfSelection?.anchorRect;
      if (rect) saveSecPopoverOffset(left - rect.right, top - rect.top, "paperdash-pdf-popover-offset");
    });

    vp.addEventListener("scroll", () => {
      this.closePdfContextMenu();
      if (APP.pdfMarkMode && APP.pendingPdfSelection) {
        this.positionSelectionPopover();
      }
    }, { passive: true });

    vp.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button === 2) {
        this.lastMouseRightDown = performance.now();
      }
    });

    vp.addEventListener("contextmenu", (e) => {
      if (!APP.pdfMarkMode || !this.pdfDoc || !this.isPanelVisible()) return;
      if (!e.target.closest(".pdf-page-wrap")) return;
      const isRealMouseRightClick = (performance.now() - (this.lastMouseRightDown || 0)) < 800;
      if (!isRealMouseRightClick) return;
      e.preventDefault();
      this.openPdfContextMenu(e.clientX, e.clientY);
    });

    document.addEventListener("mousedown", (e) => {
      const menu = document.getElementById("pdf-context-menu");
      if (menu && !menu.classList.contains("hidden") && !menu.contains(e.target)) {
        this.closePdfContextMenu();
      }
    });

    document.addEventListener("touchstart", (e) => {
      const menu = document.getElementById("pdf-context-menu");
      if (menu && !menu.classList.contains("hidden") && !menu.contains(e.target)) {
        this.closePdfContextMenu();
      }
    }, { passive: true });

    document.addEventListener("mousemove", (e) => {
      if (this.contextMenuCenter) {
        this.handleContextMenuMouseMove(e);
      }
    });

    vp.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey) || !this.pdfDoc) return;
      e.preventDefault();
      const factor = Math.min(1.2, Math.max(0.82, Math.exp(-e.deltaY * 0.0025)));
      const nextZoom = Math.min(this.maxZoom, Math.max(this.minZoom, +((APP.pdfZoom || 1) * factor).toFixed(3)));
      this.previewZoom(nextZoom, e.clientX, e.clientY);
      clearTimeout(this.wheelCommitTimer);
      this.wheelCommitTimer = setTimeout(() => {
        this.commitZoom(APP.pdfZoom, this.lastFocusClient?.x, this.lastFocusClient?.y);
      }, 150);
    }, { passive: false });

    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    const getTouchMid = (t1, t2) => ({ x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 });

    vp.addEventListener("touchstart", (e) => {
      this.lastTouchActivity = performance.now();
      if (!this.pdfDoc) return;
      if (e.touches.length === 2) {
        this.cancelActiveStroke();
        this.tapCandidate = null;
        if (e.cancelable) e.preventDefault();
        clearTimeout(this.wheelCommitTimer);
        vp.style.touchAction = "none";
        const t1 = e.touches[0], t2 = e.touches[1];
        const mid = getTouchMid(t1, t2);
        this.lastFocusClient = mid;
        const secondTouch = (this.finger1Anchor && t1.identifier === this.finger1Anchor.id) ? t2 : t1;
        this.secondFingerTap = {
          id: secondTouch.identifier,
          startX: secondTouch.clientX,
          startY: secondTouch.clientY,
          time: performance.now(),
          moved: false
        };
        this.pinchState = {
          startDist: Math.max(10, getTouchDist(t1, t2)),
          startZoom: APP.pdfZoom || 1,
          anchor: this.getZoomAnchor(mid.x, mid.y),
          prevMid: mid,
          mid
        };
      } else if (e.touches.length === 1 && !this.pinchState) {
        const t = e.touches[0];
        this.secondFingerTap = null;
        this.lastSecondFingerTap = null;
        this.finger1Anchor = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          time: performance.now(),
          moved: false
        };
        this.tapCandidate = {
          x: t.clientX,
          y: t.clientY,
          time: performance.now(),
          cancelled: false
        };
      } else {
        this.secondFingerTap = null;
        this.tapCandidate = null;
      }
    }, { passive: false });

    vp.addEventListener("touchmove", (e) => {
      this.lastTouchActivity = performance.now();
      if (!this.pdfDoc) return;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        if (this.tapCandidate) {
          const dx = t.clientX - this.tapCandidate.x;
          const dy = t.clientY - this.tapCandidate.y;
          if (Math.hypot(dx, dy) > 10) this.tapCandidate.cancelled = true;
        }
        if (this.finger1Anchor && t.identifier === this.finger1Anchor.id) {
          if (Math.hypot(t.clientX - this.finger1Anchor.x, t.clientY - this.finger1Anchor.y) > 22) {
            this.finger1Anchor.moved = true;
          }
        }
      }
      if (!this.pinchState || e.touches.length !== 2) return;
      const t1 = e.touches[0], t2 = e.touches[1];
      if (this.finger1Anchor) {
        const f1 = t1.identifier === this.finger1Anchor.id ? t1 : (t2.identifier === this.finger1Anchor.id ? t2 : null);
        if (f1 && Math.hypot(f1.clientX - this.finger1Anchor.x, f1.clientY - this.finger1Anchor.y) > 22) {
          this.finger1Anchor.moved = true;
        }
      }
      if (this.secondFingerTap && !this.secondFingerTap.moved) {
        const f2 = t1.identifier === this.secondFingerTap.id ? t1 : (t2.identifier === this.secondFingerTap.id ? t2 : null);
        if (f2 && Math.hypot(f2.clientX - this.secondFingerTap.startX, f2.clientY - this.secondFingerTap.startY) > 16) {
          this.secondFingerTap.moved = true;
        }
      }
      if (e.cancelable) e.preventDefault();
      const mid = getTouchMid(t1, t2);
      const dx = mid.x - this.pinchState.prevMid.x;
      const dy = mid.y - this.pinchState.prevMid.y;
      this.pinchState.prevMid = mid;
      this.pinchState.mid = mid;

      if (this.pinchState.anchor) {
        this.pinchState.anchor.vpOffsetX += dx;
        this.pinchState.anchor.vpOffsetY += dy;
      } else {
        vp.scrollLeft -= dx;
        vp.scrollTop -= dy;
      }

      const dist = getTouchDist(t1, t2);
      const distDelta = Math.abs(dist - this.pinchState.startDist);
      const nextZoom = distDelta > 10
        ? Math.min(this.maxZoom, Math.max(this.minZoom, +(this.pinchState.startZoom * (dist / this.pinchState.startDist)).toFixed(3)))
        : (APP.pdfZoom || 1);
      this.applyZoomAtAnchor(nextZoom, this.pinchState.anchor);
    }, { passive: false });

    const endTouch = (e) => {
      this.lastTouchActivity = performance.now();
      if (e.touches.length === 0) {
        vp.style.touchAction = "pan-x pan-y";
      }
      if (this.pinchState && e.touches.length < 2) {
        this.tapCandidate = null;
        const pinchAnchor = this.pinchState.anchor;
        const pinchMid = this.pinchState.mid;
        const secTap = this.secondFingerTap;
        const anchor1 = this.finger1Anchor;
        this.pinchState = null;
        this.secondFingerTap = null;

        const now = performance.now();
        const isSecondTap = secTap && !secTap.moved && (now - secTap.time) < 320 && anchor1 && !anchor1.moved;
        if (isSecondTap && e.touches.length === 1) {
          const prev = this.lastSecondFingerTap;
          if (prev && (now - prev.time) < 420 && prev.anchorId === anchor1.id) {
            this.lastSecondFingerTap = null;
            if (APP.pdfMarkMode && this.pdfDoc && this.isPanelVisible()) {
              window.getSelection()?.removeAllRanges();
              this.openPdfContextMenu(secTap.startX, secTap.startY);
            }
          } else {
            this.lastSecondFingerTap = { time: now, anchorId: anchor1.id };
          }
          return;
        }

        this.lastSecondFingerTap = null;
        if (e.touches.length === 0) {
          this.finger1Anchor = null;
        }
        if (Math.abs((APP.pdfZoom || 1) - (this.renderedZoom || 1)) >= 0.02) {
          this.commitZoom(APP.pdfZoom, pinchMid.x, pinchMid.y, pinchAnchor);
        }
        return;
      }

      if (e.touches.length === 0) {
        this.finger1Anchor = null;
        this.secondFingerTap = null;
        this.lastSecondFingerTap = null;
      }

      if (e.type === "touchend" && this.tapCandidate && !this.tapCandidate.cancelled && e.touches.length === 0 && e.changedTouches.length === 1) {
        this.lastTouchEndTime = performance.now();
        const elapsed = this.lastTouchEndTime - this.tapCandidate.time;
        const tapX = e.changedTouches[0].clientX;
        const tapY = e.changedTouches[0].clientY;
        this.tapCandidate = null;
        const hasSelection = window.getSelection && window.getSelection().toString().trim().length > 0;
        if (elapsed < 280 && !hasSelection && this.pdfDoc && this.isPanelVisible()) {
          const vpRect = vp.getBoundingClientRect();
          const relX = (tapX - vpRect.left) / Math.max(1, vpRect.width);
          if (relX <= 0.20) {
            this.lastCentralTap = null;
            this.flashTapHint("left");
            this.stepPage(-1);
          } else if (relX >= 0.80) {
            this.lastCentralTap = null;
            this.flashTapHint("right");
            this.stepPage(1);
          } else {
            const now = performance.now();
            const prev = this.lastCentralTap;
            if (prev && (now - prev.time) < 340 && Math.hypot(tapX - prev.x, tapY - prev.y) < 36) {
              this.lastCentralTap = null;
              window.getSelection()?.removeAllRanges();
              this.toggleMarkMode();
            } else {
              this.lastCentralTap = { x: tapX, y: tapY, time: now };
            }
          }
        }
      } else if (e.touches.length === 0) {
        this.tapCandidate = null;
      }
    };
    vp.addEventListener("touchend", endTouch);
    vp.addEventListener("touchcancel", endTouch);

    vp.addEventListener("dblclick", (e) => {
      if (!this.pdfDoc || !this.isPanelVisible()) return;
      if (performance.now() - (this.lastTouchEndTime || 0) < 450) return;
      if (!e.target.closest(".pdf-page-wrap")) return;
      const vpRect = vp.getBoundingClientRect();
      const relX = (e.clientX - vpRect.left) / Math.max(1, vpRect.width);
      if (relX > 0.20 && relX < 0.80) {
        window.getSelection()?.removeAllRanges();
        this.toggleMarkMode();
      }
    });

    vp.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || !APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc) return;
      this.isMouseSelecting = true;
      clearTimeout(this.selectionTimer);
      if (APP.pendingPdfSelection) {
        APP.pendingPdfSelection = null;
        this.renderSelectionPopover();
      }
    });

    document.addEventListener("mouseup", () => {
      if (!this.isMouseSelecting) return;
      this.isMouseSelecting = false;
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc || !this.isPanelVisible()) return;
      setTimeout(() => this.captureSelectionForHighlight(), 10);
    });

    document.addEventListener("selectionchange", () => {
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc || !this.isPanelVisible()) return;
      if (this.isMouseSelecting) return;
      clearTimeout(this.selectionTimer);
      this.selectionTimer = setTimeout(() => this.captureSelectionForHighlight(), 140);
    });

    vp.addEventListener("pointerdown", (e) => {
      if (!APP.pdfMarkMode || (APP.pdfMarkTool !== "draw" && APP.pdfMarkTool !== "laser") || !this.pdfDoc) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const svg = e.target.closest(".pdf-draw-layer");
      const wrap = svg?.closest(".pdf-page-wrap");
      if (!svg || !wrap) return;
      const wr = wrap.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) return;

      e.preventDefault();
      try { svg.setPointerCapture(e.pointerId); } catch (_) { }

      const isLaser = APP.pdfMarkTool === "laser";
      if (isLaser) this.resetLaserTimersAndReveal();

      const pageNum = parseInt(wrap.dataset.page, 10);
      const x = +Math.min(1, Math.max(0, (e.clientX - wr.left) / wr.width)).toFixed(4);
      const y = +Math.min(1, Math.max(0, (e.clientY - wr.top) / wr.height)).toFixed(4);

      const cfg = this.HIGHLIGHT_COLORS[APP.pdfHighlightColor] || this.HIGHLIGHT_COLORS.yellow;
      const isPen = APP.pdfDrawStyle === "pen";
      const strokeWidthPx = (isLaser ? this.getDrawStrokeWidth("laser") : this.getDrawStrokeWidth(APP.pdfDrawStyle)) * (APP.pdfZoom || 1);

      let liveCanvas = null;
      let ctx = null;
      if (isLaser) {
        const laserEntry = this.getOrCreateLaserCanvas(pageNum, wrap, wr, strokeWidthPx);
        liveCanvas = laserEntry.canvas;
        ctx = laserEntry.ctx;
      } else {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        liveCanvas = document.createElement("canvas");
        liveCanvas.width = Math.max(1, Math.round(wr.width * dpr));
        liveCanvas.height = Math.max(1, Math.round(wr.height * dpr));
        liveCanvas.style.cssText = `position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:12; opacity:${isPen ? "1" : "0.38"};`;
        wrap.appendChild(liveCanvas);
        ctx = liveCanvas.getContext("2d");
        if (ctx) {
          ctx.scale(dpr, dpr);
          ctx.strokeStyle = cfg.strokePen;
          ctx.lineWidth = strokeWidthPx;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
        }
      }

      const shape = !isLaser && this.activeShape ? this.activeShape : null;
      if (shape && ctx) {
        const cfg = this.HIGHLIGHT_COLORS[APP.pdfHighlightColor] || this.HIGHLIGHT_COLORS.yellow;
        ctx.strokeStyle = cfg.strokePen;
        ctx.lineWidth = this.getDrawStrokeWidth("pen") * (APP.pdfZoom || 1);
      }

      this.activeStroke = {
        shape,
        pointerId: e.pointerId,
        page: pageNum,
        svg,
        wrap,
        rect: wr,
        liveCanvas,
        ctx,
        strokeWidthPx,
        drawnCount: 1,
        rafId: 0,
        isLaser,
        points: [[x, y]],
        startClient: { x: e.clientX, y: e.clientY },
        maxDistPx: 0
      };
    });

    const flushActiveStrokeRender = (st) => {
      if (!st) return;
      const ctx = st.ctx;
      const pts = st.points;
      const wr = st.rect;
      if (!ctx || !wr || pts.length < 2) return;

      const w = wr.width;
      const h = wr.height;
      let i = Math.max(1, st.drawnCount);
      ctx.beginPath();
      if (i === 1) {
        const p0x = pts[0][0] * w;
        const p0y = pts[0][1] * h;
        const p1x = pts[1][0] * w;
        const p1y = pts[1][1] * h;
        ctx.moveTo(p0x, p0y);
        if (pts.length === 2) {
          ctx.lineTo(p1x, p1y);
        } else {
          ctx.lineTo((p0x + p1x) / 2, (p0y + p1y) / 2);
        }
        i = 2;
      } else {
        const prev = pts[i - 2];
        const curr = pts[i - 1];
        ctx.moveTo(((prev[0] + curr[0]) / 2) * w, ((prev[1] + curr[1]) / 2) * h);
      }
      for (; i < pts.length; i++) {
        const c = pts[i - 1];
        const n = pts[i];
        ctx.quadraticCurveTo(c[0] * w, c[1] * h, ((c[0] + n[0]) / 2) * w, ((c[1] + n[1]) / 2) * h);
      }
      ctx.stroke();
      st.drawnCount = pts.length;
    };

    vp.addEventListener("pointermove", (e) => {
      const st = this.activeStroke;
      if (!st || e.pointerId !== st.pointerId) return;
      const wr = st.rect;
      if (!wr || wr.width <= 0 || wr.height <= 0) return;

      if (st.shape) {
        st.maxDistPx = Math.max(st.maxDistPx, Math.hypot(e.clientX - st.startClient.x, e.clientY - st.startClient.y));
        const end = [Math.min(1, Math.max(0, (e.clientX - wr.left) / wr.width)), Math.min(1, Math.max(0, (e.clientY - wr.top) / wr.height))];
        st.shapePoints = this.buildShapePoints(st.shape, st.points[0], end, wr, e.shiftKey);
        if (st.ctx) {
          st.ctx.clearRect(0, 0, wr.width, wr.height);
          st.ctx.beginPath();
          st.shapePoints.forEach(([x, y], i) => st.ctx[i ? "lineTo" : "moveTo"](x * wr.width, y * wr.height));
          st.ctx.stroke();
        }
        return;
      }

      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
      const samples = (evs && evs.length) ? evs : [e];
      let added = false;
      for (const ev of samples) {
        const distPx = Math.hypot(ev.clientX - st.startClient.x, ev.clientY - st.startClient.y);
        if (distPx > st.maxDistPx) st.maxDistPx = distPx;

        const x = +Math.min(1, Math.max(0, (ev.clientX - wr.left) / wr.width)).toFixed(4);
        const y = +Math.min(1, Math.max(0, (ev.clientY - wr.top) / wr.height)).toFixed(4);
        const last = st.points[st.points.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) >= 0.002) {
          st.points.push([x, y]);
          added = true;
        }
      }
      if (!added || st.rafId) return;
      st.rafId = requestAnimationFrame(() => {
        st.rafId = 0;
        flushActiveStrokeRender(st);
      });
    });

    const finishActiveStroke = async (e) => {
      const st = this.activeStroke;
      if (!st || e.pointerId !== st.pointerId) return;
      this.activeStroke = null;
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = 0;
      }
      try { st.svg.releasePointerCapture(e.pointerId); } catch (_) { }

      if (st.isLaser) {
        if (st.points.length >= 2 && st.drawnCount < st.points.length) {
          flushActiveStrokeRender(st);
        } else if (st.points.length === 1 && st.ctx && st.rect) {
          const [px, py] = st.points[0];
          st.ctx.beginPath();
          st.ctx.fillStyle = "#ef4444";
          st.ctx.arc(px * st.rect.width, py * st.rect.height, (st.strokeWidthPx || 3.5) * 0.5, 0, Math.PI * 2);
          st.ctx.fill();
        }
        this.lastStrokeFinishTime = performance.now();
        this.restartLaserFadeTimer();
        return;
      }

      st.liveCanvas?.remove();

      if (st.maxDistPx < 6 || (st.shape ? !st.shapePoints : st.points.length < 2)) {
        return;
      }

      this.lastStrokeFinishTime = performance.now();
      const simplifiedPoints = st.shape ? st.shapePoints : this.simplifyPdfPoints(st.points, 0.0012);

      const item = {
        id: "hl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        kind: "stroke",
        page: st.page,
        points: simplifiedPoints,
        color: APP.pdfHighlightColor,
        style: st.shape ? "pen" : APP.pdfDrawStyle,
        width: this.getDrawStrokeWidth(st.shape ? "pen" : APP.pdfDrawStyle),
        ...(st.shape ? { shape: st.shape } : {}),
        comment: "",
        createdAt: new Date().toISOString()
      };
      APP.currentPdfAnnotations.push(item);
      await this.persistCurrentPdfAnnotations();
      this.renderPageDraws(item.page, st.svg);
      this.renderToolbar();
    };
    vp.addEventListener("pointerup", finishActiveStroke);
    vp.addEventListener("pointercancel", finishActiveStroke);

    vp.addEventListener("click", (e) => {
      if (!this.pdfDoc || !this.isPanelVisible()) return;
      if (APP.pdfMarkMode && APP.pdfMarkTool === "link") {
        const page = e.target.closest(".pdf-page-wrap");
        if (!page) return;
        const box = page.getBoundingClientRect();
        this.openLinkPicker(parseInt(page.dataset.page, 10), (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
        return;
      }
      // Na ferramenta Seleção o clique só seleciona; não abre o comentário
      if (APP.pdfMarkMode && APP.pdfMarkTool === "select") return;
      if (performance.now() - (this.lastStrokeFinishTime || 0) < 350) return;
      const selText = window.getSelection ? window.getSelection().toString().trim() : "";
      if (selText) return;
      const wrap = e.target.closest(".pdf-page-wrap");
      if (!wrap) return;
      const pageNum = parseInt(wrap.dataset.page, 10);
      const wr = wrap.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) return;
      const relX = (e.clientX - wr.left) / wr.width;
      const relY = (e.clientY - wr.top) / wr.height;
      const tol = 0.006;

      const pointSegDist = (px, py, x1, y1, x2, y2) => {
        const dx = x2 - x1, dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      };

      const hit = [...(APP.currentPdfAnnotations || [])].reverse().find(hl => {
        if (hl.page !== pageNum) return false;
        if (hl.kind === "stroke") {
          const pts = hl.points || [];
          const baseW = typeof hl.width === "number" && hl.width > 0 ? hl.width : (hl.style === "pen" ? 2.4 : 14);
          const stTol = Math.max(0.012, Math.min(0.05, baseW * 0.0016));
          for (let i = 0; i < pts.length - 1; i++) {
            if (pointSegDist(relX, relY, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= stTol) return true;
          }
          return false;
        }
        return (hl.rects || []).some(r =>
          relX >= r.x - tol && relX <= r.x + r.w + tol &&
          relY >= r.y - tol && relY <= r.y + r.h + tol
        );
      });
      if (hit) this.openHighlightModal(hit.id);
    });

    ["gesturestart", "gesturechange", "gestureend"].forEach(evt => {
      vp.addEventListener(evt, (e) => {
        if (this.pdfDoc && e.cancelable) e.preventDefault();
      }, { passive: false });
    });

    this.bindStrokeSelection(vp);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.closePdfContextMenu();
      }
      const key = e.key.toLowerCase();
      const isRedo = (e.ctrlKey || e.metaKey) && !e.altKey && (key === "y" || (e.shiftKey && key === "z"));
      if (isRedo || ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "z")) {
        if (APP.pdfMarkMode && APP.pdfMarkTool === "draw" && this.pdfDoc && this.isPanelVisible()) {
          const activeTag = document.activeElement?.tagName;
          if (activeTag !== "INPUT" && activeTag !== "TEXTAREA") {
            e.preventDefault();
            if (isRedo) this.redoStroke();
            else this.undoLastStroke();
            return;
          }
        }
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!this.pdfDoc || !this.isPanelVisible()) return;

      const active = document.activeElement;
      const tag = active?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active?.isContentEditable) return;

      const openModalEl = ["import-modal", "library-modal", "confirm-modal", "pdf-settings-modal", "pdf-highlight-modal", "app-settings-modal", "vault-proof-modal", "section-edit-modal"].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden");
      });
      if (openModalEl) return;

      e.preventDefault();
      this.stepPage(e.key === "ArrowRight" ? 1 : -1);
    });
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
  },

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
  },

  toggleSearchBar() {
    this.searchOpen = !this.searchOpen;
    this.renderToolbar();
    if (this.searchOpen) {
      setTimeout(() => document.getElementById("pdf-search-input")?.focus(), 20);
    } else {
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
    const order = ["yellow", "green", "blue", "pink"];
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
    const color = this.HIGHLIGHT_COLORS[this.searchHighlightColor] ? this.searchHighlightColor : "yellow";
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
    const color = this.HIGHLIGHT_COLORS[this.searchHighlightColor] ? this.searchHighlightColor : "yellow";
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

  async runSearch(query, dir = 1) {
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
      const page = await this.pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      const { fullStr, rawStr, chunks, styles } = this.buildSearchTextData(tc, this.searchCaseSensitive);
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
    vp.querySelectorAll(".pdf-page-wrap").forEach(wrap => {
      const pageNum = parseInt(wrap.dataset.page, 10);
      const tl = wrap.querySelector(".textLayer");
      if (tl && Number.isFinite(pageNum)) tasks.push(this.highlightPageText(tl, pageNum));
    });
    await Promise.all(tasks);
  },

  refreshAllAnnotations() {
    const vp = document.getElementById("pdf-viewport");
    if (vp) {
      vp.querySelectorAll(".pdf-page-wrap").forEach(wrap => {
        const pageNum = parseInt(wrap.dataset.page, 10);
        if (!Number.isFinite(pageNum)) return;
        this.renderPageHighlights(pageNum);
        this.renderPageDraws(pageNum);
      });
    }
    this.renderToolbar();
  }
};

function openPdfSettingsModal() {
  renderPdfSettingsOptions();
  openModal("pdf-settings-modal");
}

function renderPdfSettingsOptions() {
  const container = document.getElementById("pdf-view-mode-options");
  if (!container) return;

  const options = [
    {
      id: "scroll",
      title: "Tira longa",
      desc: "Todas as páginas em fluxo contínuo vertical.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3h10a1 1 0 011 1v4a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zm0 9h10a1 1 0 011 1v4a1 1 0 01-1 1H7a1 1 0 01-1-1v-4a1 1 0 011-1zm0 9h10"/>`
    },
    {
      id: "single",
      title: "Uma página",
      desc: "Exibe apenas uma página centralizada por vez.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z"/>`
    },
    {
      id: "double",
      title: "Duas páginas",
      desc: "Exibe pares de páginas lado a lado como livro aberto.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h5v18H6a2 2 0 01-2-2V5zm16 0a2 2 0 00-2-2h-5v18h5a2 2 0 002-2V5z"/>`
    }
  ];

  container.innerHTML = options.map(opt => {
    const active = APP.pdfViewMode === opt.id;
    return `
      <button type="button" onclick="setPdfViewMode('${opt.id}')" title="${opt.desc}"
        class="p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-2 transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 shadow-sm' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${opt.icon}</svg>
        </div>
        <div class="text-xs font-semibold leading-tight text-slate-900 dark:text-white">${opt.title}</div>
      </button>
    `;
  }).join("");

  const toggleHost = document.getElementById("pdf-annots-sidebar-toggle");
  if (toggleHost) {
    const enabled = !!APP.pdfAnnotsSidebarOpen;
    toggleHost.innerHTML = `
      <button type="button" onclick="PDFViewer.toggleAnnotationsSidebar()"
        class="w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition ${enabled ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 shadow-sm' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Painel lateral de marcações</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Exibe uma tira à direita com atalhos para destaques e traços.</div>
        </div>
        <span class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${enabled ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
          <span class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${enabled ? 'translate-x-4' : 'translate-x-0'}"></span>
        </span>
      </button>
    `;
  }
}

async function setPdfViewMode(mode) {
  if (!["scroll", "single", "double"].includes(mode)) return;
  APP.pdfViewMode = mode;
  APP.pdfFitWidth = true;
  localStorage.setItem("paperdash-pdf-view-mode", mode);
  renderPdfSettingsOptions();
  if (PDFViewer.pdfDoc) {
    await PDFViewer.buildPageContainers();
  } else {
    PDFViewer.renderToolbar();
  }
}

function triggerPdfUpload() {
  document.getElementById("pdf-file-input")?.click();
}

function handlePdfFileSelect(e) {
  const file = e.target?.files?.[0];
  if (file) PDFViewer.readAndLoadFile(file);
  e.target.value = "";
}

// "const" não cria window.PDFViewer, e o carregador sob demanda (js/base/modulos.js) procura por ele
window.PDFViewer = PDFViewer;

// Links do PDF: um marcador na página que abre um cartão do Quadro, um bloco da Lousa,
// um documento Markdown ou um arquivo LaTeX. Salvos junto das marcações (kind: "link").
Object.assign(PDFViewer, {
  LINK_TYPES: { quadro: "Cartão do Quadro", lousa: "Bloco da Lousa", markdown: "Markdown", latex: "LaTeX" },

  async listLinkTargets(type) {
    if ((type === "quadro" && typeof KanbanBoard === "undefined") || (type === "lousa" && typeof BoardEditor === "undefined") || !ModuleState.canOpen(type)) return [];
    if (type === "quadro") {
      const ctx = KanbanBoard.getKanbanId();
      const rec = (KanbanBoard.kanban?.kanban_id === ctx ? KanbanBoard.kanban : APP.kanbanMemory[ctx]) || (DB.available ? await DB.getKanban(ctx) : null);
      return (rec?.cards || []).map(c => ({ type, ctx, id: c.id, label: c.title || "Cartão sem título" }));
    }
    if (type === "lousa") {
      const ctx = BoardEditor.getBoardId();
      const rec = (BoardEditor.board?.board_id === ctx ? BoardEditor.board : APP.boardMemory[ctx]) || (DB.available ? await DB.getBoard(ctx) : null);
      // Blocos agrupados (Ctrl+G) viram um destino só
      const blocks = new Map();
      (rec?.nodes || []).forEach((n, i) => {
        const id = n.groupId || n.id;
        if (!blocks.has(id)) blocks.set(id, []);
        blocks.get(id).push(String(n.title || n.text || "").trim().split("\n")[0].slice(0, 60) || `Bloco ${i + 1} (${n.type})`);
      });
      return [...blocks].map(([id, names]) => ({
        type, ctx, id, preview: this.boardPreviewSvg(rec, id),
        label: names.length > 1 ? `Grupo: ${names.join(" + ").slice(0, 70)} (${names.length} blocos)` : names[0]
      }));
    }
    if (type === "markdown") {
      await loadModule("markdown");
      return (window.MarkdownStudio.state.docs || []).map(d => ({ type, id: d.id, label: d.title || "Sem título.md" }));
    }
    await loadModule("latex");
    await window.LatexStudio.ensureInit();
    return window.LatexStudio.state.projects.flatMap(p => (p.files || [])
      .filter(f => f.kind !== "image")
      .map(f => ({ type, projectId: p.id, id: f.id, label: `${p.name || p.title || "Projeto"} / ${f.path || f.name}` })));
  },

  // Miniatura do bloco (ou do grupo inteiro) na posição em que está na Lousa
  boardPreviewSvg(rec, id) {
    const mine = it => it.groupId === id || it.id === id;
    const nodes = (rec.nodes || []).filter(mine);
    const lines = [
      ...(rec.arrows || []).filter(mine).map(a => [[a.x1, a.y1], [a.x2, a.y2]]),
      ...(rec.strokes || []).filter(mine).map(st => st.points || [])
    ].filter(l => l.length > 1);
    const pts = [...nodes.flatMap(n => [[n.x, n.y], [n.x + n.w, n.y + n.h]]), ...lines.flat()];
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    const x = Math.min(...xs) - 8, y = Math.min(...ys) - 8;
    const w = Math.max(...xs) - x + 8, h = Math.max(...ys) - y + 8;
    const scale = Math.max(w / 112, h / 68); // unidades da Lousa por pixel da miniatura
    const paint = `fill="#eef2ff" stroke="#4f46e5" stroke-width="1.5" vector-effect="non-scaling-stroke"`;
    const shapes = nodes.map(n => {
      const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      const body = n.type === "ellipse"
        ? `<ellipse cx="${cx}" cy="${cy}" rx="${n.w / 2}" ry="${n.h / 2}" ${paint}/>`
        : n.type === "diamond"
          ? `<polygon points="${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}" ${paint}/>`
          : `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.type === "pill" ? n.h / 2 : 8}" ${paint}/>`;
      const text = String(n.title || n.text || "").trim().split("\n")[0];
      const size = 9 * scale;
      const max = Math.floor(n.w / (size * 0.55));
      const label = text && max > 1
        ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${size}" fill="#1e1b4b">${escapeHtml(text.length > max ? text.slice(0, max - 1) + "…" : text)}</text>`
        : "";
      return body + label;
    }).join("");
    const paths = lines.map(l => `<polyline points="${l.map(q => q.join(",")).join(" ")}" fill="none" stroke="#64748b" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`).join("");
    return `<svg class="pdf-link-preview" viewBox="${x} ${y} ${w} ${h}" aria-hidden="true">${paths}${shapes}</svg>`;
  },

  closeLinkPicker() {
    document.getElementById("pdf-link-picker")?.remove();
  },

  openLinkPicker(page, x, y) {
    this.closeLinkPicker();
    const el = document.createElement("div");
    el.id = "pdf-link-picker";
    el.innerHTML = `
      <div class="pdf-link-dialog" role="dialog" aria-label="Criar link">
        <div class="pdf-link-head"><strong>Criar link para…</strong><button type="button" data-close aria-label="Fechar">×</button></div>
        <div class="pdf-link-tabs">${Object.entries(this.LINK_TYPES).map(([k, v]) => `<button type="button" data-type="${k}">${v}</button>`).join("")}</div>
        <input type="search" placeholder="Filtrar…" aria-label="Filtrar">
        <div class="pdf-link-list"></div>
      </div>`;
    document.body.appendChild(el);
    const list = el.querySelector(".pdf-link-list");
    const input = el.querySelector("input");
    let items = [], current = "quadro";
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const shown = items.map((t, i) => [t, i]).filter(([t]) => t.label.toLowerCase().includes(q));
      list.innerHTML = shown.length
        ? shown.map(([t, i]) => `<button type="button" data-i="${i}">${t.preview || ""}<span>${escapeHtml(t.label)}</span></button>`).join("")
        : `<p>Nada encontrado aqui.</p>`;
    };
    const show = async (type) => {
      current = type;
      el.querySelectorAll("[data-type]").forEach(b => b.setAttribute("aria-selected", b.dataset.type === type));
      list.innerHTML = `<p>Carregando…</p>`;
      let found = [];
      try { found = await this.listLinkTargets(type); }
      catch (err) { console.warn("Erro ao listar destinos do link:", err); }
      if (current !== type) return;
      items = found;
      draw();
    };
    input.addEventListener("input", draw);
    el.addEventListener("keydown", e => { if (e.key === "Escape") this.closeLinkPicker(); e.stopPropagation(); });
    el.addEventListener("click", async e => {
      if (e.target === el || e.target.closest("[data-close]")) return this.closeLinkPicker();
      const tab = e.target.closest("[data-type]");
      if (tab) return show(tab.dataset.type);
      const row = e.target.closest("[data-i]");
      if (!row) return;
      const { label, preview, ...target } = items[+row.dataset.i];
      this.closeLinkPicker();
      APP.currentPdfAnnotations.push({
        id: "lk_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        kind: "link", page, x: +x.toFixed(4), y: +y.toFixed(4), target, text: label,
        color: APP.pdfHighlightColor, comment: "", createdAt: new Date().toISOString()
      });
      await this.persistCurrentPdfAnnotations();
      this.renderPageHighlights(page);
      this.renderToolbar();
      showToast("Link criado.", "success");
    });
    show(current);
    input.focus();
  },

  // Links criados antes de os módulos mudarem de id, ou vindos de um backup antigo
  linkTarget(link) {
    const target = link.target || {};
    return { ...target, type: PaperDashNames.tab(target.type) };
  },

  async followLink(link) {
    const t = this.linkTarget(link);
    const gone = () => showToast("O destino deste link não existe mais.", "info");
    try {
      // Módulo do destino não baixado: a aba dele oferece o download
      if (!ModuleState.canOpen(t.type)) return switchTab(t.type);
      if (t.type === "quadro" || t.type === "lousa") {
        // O bloco pode estar em outro arquivo da Lousa deste documento
        if (t.type === "lousa" && BoardIndex.read().files.some(f => f.id === t.ctx)) await BoardEditor.openBoardFile(t.ctx);
        const ctx = t.type === "quadro" ? KanbanBoard.getKanbanId() : BoardEditor.getBoardId();
        if (t.ctx !== ctx) return showToast("Este link aponta para o quadro de outro artigo.", "info");
      }
      // Na Lousa a conferência é feita abaixo, pois o bloco pode ter sido agrupado depois do link
      if (t.type !== "lousa" && !(await this.listLinkTargets(t.type)).some(x => x.id === t.id && x.projectId === t.projectId)) return gone();
      if (t.type === "quadro") {
        switchTab("quadro");
        await KanbanBoard.renderWorkspace();
        KanbanBoard.openCardModal(t.id);
      } else if (t.type === "lousa") {
        switchTab("lousa");
        const nodes = BoardEditor.board?.nodes || [];
        const hit = nodes.find(n => n.id === t.id || n.groupId === t.id);
        if (!hit) return gone();
        const members = hit.groupId ? nodes.filter(n => n.groupId === hit.groupId) : [hit];
        const minX = Math.min(...members.map(n => n.x)), maxX = Math.max(...members.map(n => n.x + n.w));
        const minY = Math.min(...members.map(n => n.y)), maxY = Math.max(...members.map(n => n.y + n.h));
        // A Lousa é redesenhada e só ganha tamanho depois da troca de aba
        let vp = null;
        for (let i = 0; i < 40 && !vp?.clientWidth; i++) {
          await new Promise(r => setTimeout(r, 50));
          vp = document.getElementById("board-viewport");
        }
        if (!vp) return;
        const view = BoardEditor.board.viewport;
        // Se o grupo não couber na tela, afasta o zoom
        view.zoom = Math.max(0.2, Math.min(view.zoom, (vp.clientWidth - 80) / (maxX - minX), (vp.clientHeight - 80) / (maxY - minY)));
        view.panX = vp.clientWidth / 2 - (minX + maxX) / 2 * view.zoom;
        view.panY = vp.clientHeight / 2 - (minY + maxY) / 2 * view.zoom;
        BoardEditor.applyViewportTransform();
        BoardEditor.selectedItems = hit.groupId ? BoardEditor.getGroupMembers(hit.groupId) : [{ kind: "node", id: hit.id }];
        BoardEditor.renderNodesAndSvg();
      } else if (t.type === "markdown") {
        switchTab("markdown");
        window.MarkdownStudio.selectDoc(t.id);
      } else {
        const studio = window.LatexStudio;
        studio.state.activeProjectId = t.projectId;
        studio.persistPrefs();
        const proj = studio.getActiveProject();
        proj.openFileIds = [...new Set([...(proj.openFileIds || []), t.id])];
        proj.activeFileId = t.id;
        switchTab("latex");
      }
    } catch (err) {
      console.warn("Erro ao abrir link do PDF:", err);
      showToast("Não foi possível abrir o link.", "info");
    }
  },

  async removeLink(link) {
    APP.currentPdfAnnotations.splice(APP.currentPdfAnnotations.indexOf(link), 1);
    await this.persistCurrentPdfAnnotations();
    this.renderPageHighlights(link.page);
    this.renderToolbar();
  },

  renderPageLinks(wrap, pageNum) {
    if (!wrap) return;
    wrap.querySelectorAll(":scope > .pdf-link-chip").forEach(c => c.remove());
    (APP.currentPdfAnnotations || []).filter(a => a.kind === "link" && a.page === pageNum).forEach(link => {
      const chip = document.createElement("div");
      chip.className = "pdf-link-chip";
      chip.style.left = `${link.x * 100}%`;
      chip.style.top = `${link.y * 100}%`;
      chip.title = `${this.LINK_TYPES[this.linkTarget(link).type] || "Link"}: ${link.text}`;
      chip.innerHTML = `<button type="button" class="pdf-link-open">🔗 <span>${escapeHtml(link.text)}</span></button><button type="button" class="pdf-link-remove" title="Remover link" aria-label="Remover link">×</button>`;
      const editing = () => APP.pdfMarkMode && (APP.pdfMarkTool === "select" || APP.pdfMarkTool === "link");
      let drag = null, dragged = false;
      chip.addEventListener("pointerdown", e => {
        e.stopPropagation();
        dragged = false;
        if (!editing() || e.target.closest(".pdf-link-remove")) return;
        drag = { x: e.clientX, y: e.clientY, ox: link.x, oy: link.y, wr: wrap.getBoundingClientRect() };
      });
      chip.addEventListener("pointermove", e => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        if (!dragged) chip.setPointerCapture(e.pointerId);
        dragged = true;
        link.x = +Math.min(1, Math.max(0, drag.ox + dx / drag.wr.width)).toFixed(4);
        link.y = +Math.min(1, Math.max(0, drag.oy + dy / drag.wr.height)).toFixed(4);
        chip.style.left = `${link.x * 100}%`;
        chip.style.top = `${link.y * 100}%`;
      });
      const end = () => {
        if (drag && dragged) this.persistCurrentPdfAnnotations();
        drag = null;
      };
      chip.addEventListener("pointerup", end);
      chip.addEventListener("pointercancel", end);
      chip.addEventListener("click", e => {
        e.stopPropagation();
        if (e.target.closest(".pdf-link-remove")) this.removeLink(link);
        else if (!dragged) this.followLink(link);
      });
      chip.addEventListener("dblclick", e => e.stopPropagation());
      wrap.appendChild(chip);
    });
  }
});
