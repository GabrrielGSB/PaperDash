/* A descrição do cartão em tela cheia, com o texto e o resultado lado a lado. */
Object.assign(KanbanBoard, {
  loadDescFsPrefs() {
    if (this._descFsPrefsLoaded) return;
    this._descFsPrefsLoaded = true;
    try {
      const mode = localStorage.getItem("paperdash-quadro-desc-fs-mode");
      if (mode === "raw" || mode === "split" || mode === "preview") this.descFsMode = mode;
      const orient = localStorage.getItem("paperdash-quadro-desc-fs-orient");
      if (orient === "horizontal" || orient === "vertical") this.descFsOrientation = orient;
      const ratio = Number(localStorage.getItem("paperdash-quadro-desc-fs-ratio"));
      if (Number.isFinite(ratio)) this.descFsRatio = Math.min(80, Math.max(20, ratio));
      const sync = localStorage.getItem("paperdash-quadro-desc-fs-scroll-sync");
      if (sync === "1" || sync === "0") this.descFsScrollSync = sync === "1";
    } catch (_) {}
  },

  openDescFullscreen() {
    this.loadDescFsPrefs();
    this.bindDescFullscreenEvents();
    const overlay = document.getElementById("kanban-desc-fullscreen-overlay");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const srcTa = document.getElementById("kanban-card-desc-input");
    const titleEl = document.getElementById("kanban-desc-fs-title");
    if (!overlay || !fsTa || !srcTa) return;

    if (titleEl) {
      const cardTitle = (document.getElementById("kanban-card-title-input")?.value || "").trim();
      titleEl.textContent = cardTitle || "Descrição do Cartão";
    }
    fsTa.value = srcTa.value || "";
    this.descFullscreenOpen = true;
    overlay.classList.remove("hidden");
    this.syncDescFullscreenUI();

    requestAnimationFrame(() => {
      if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(overlay);
      if (this.descFsMode !== "preview") {
        if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(fsTa, true);
        fsTa.focus();
      }
    });
  },

  closeDescFullscreen() {
    const overlay = document.getElementById("kanban-desc-fullscreen-overlay");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const srcTa = document.getElementById("kanban-card-desc-input");
    clearTimeout(this._descFsPreviewTimer);
    this._descFsPreviewTimer = null;
    if (fsTa && srcTa) {
      srcTa.value = fsTa.value;
      if (this.cardDescCollapsed && srcTa.value.trim()) this.setCardDescCollapsed(false);
    }
    this.descFullscreenOpen = false;
    overlay?.classList.add("hidden");
    this.updateCardDescPreview();
    if (this.isEditingCardDesc && srcTa && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(srcTa, true);
    }
  },

  setDescFsMode(mode) {
    if (mode !== "raw" && mode !== "split" && mode !== "preview") return;
    this.descFsMode = mode;
    try { localStorage.setItem("paperdash-quadro-desc-fs-mode", mode); } catch (_) {}
    this.syncDescFullscreenUI();
    if (mode !== "preview") {
      requestAnimationFrame(() => {
        const fsTa = document.getElementById("kanban-desc-fs-textarea");
        if (!fsTa) return;
        if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
        fsTa.focus();
      });
    }
  },

  toggleDescFsOrientation() {
    this.descFsOrientation = this.descFsOrientation === "vertical" ? "horizontal" : "vertical";
    try { localStorage.setItem("paperdash-quadro-desc-fs-orient", this.descFsOrientation); } catch (_) {}
    this.syncDescFullscreenUI();
    requestAnimationFrame(() => {
      const fsTa = document.getElementById("kanban-desc-fs-textarea");
      if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
    });
  },

  toggleDescFsScrollSync() {
    this.descFsScrollSync = !this.descFsScrollSync;
    try { localStorage.setItem("paperdash-quadro-desc-fs-scroll-sync", this.descFsScrollSync ? "1" : "0"); } catch (_) {}
    this.syncDescFullscreenUI();
  },

  onDescFullscreenInput(val) {
    const srcTa = document.getElementById("kanban-card-desc-input");
    if (srcTa) srcTa.value = val;
    if (this.descFsMode !== "split") return;
    clearTimeout(this._descFsPreviewTimer);
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._descFsPreviewTimer = setTimeout(() => {
      const pv = document.getElementById("kanban-desc-fs-preview");
      if (pv) pv.innerHTML = this.renderDescMarkdown(val);
    }, delay);
  },

  onDescFullscreenKeyDown(e) {
    if (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) {
      e.preventDefault();
      e.stopPropagation();
      this.closeDescFullscreen();
    }
  },

  syncDescFullscreenUI() {
    const grid = document.getElementById("kanban-desc-fs-grid");
    const editorPane = document.getElementById("kanban-desc-fs-editor-pane");
    const resizer = document.getElementById("kanban-desc-fs-resizer");
    const previewWrap = document.getElementById("kanban-desc-fs-preview-wrap");
    const previewEl = document.getElementById("kanban-desc-fs-preview");
    const orientBtn = document.getElementById("kanban-desc-fs-orient-btn");
    const scrollSyncBtn = document.getElementById("kanban-desc-fs-scroll-sync-btn");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const mode = this.descFsMode;
    const isSplit = mode === "split";
    const isPreviewOnly = mode === "preview";
    const isVertical = this.descFsOrientation === "vertical";
    const ratio = Math.min(80, Math.max(20, Number(this.descFsRatio) || 50));

    if (grid) {
      grid.className = `flex-1 min-h-0 p-3 sm:p-4 flex ${isSplit && !isVertical ? "flex-row" : "flex-col"} overflow-hidden`;
    }
    if (editorPane) {
      if (isPreviewOnly) {
        editorPane.style.display = "none";
        editorPane.style.width = "";
        editorPane.style.height = "";
      } else if (!isSplit) {
        editorPane.style.display = "flex";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.flex = "1 1 0%";
      } else {
        editorPane.style.display = "flex";
        editorPane.style.flex = "0 0 auto";
        if (isVertical) {
          editorPane.style.width = "100%";
          editorPane.style.height = `${ratio}%`;
        } else {
          editorPane.style.height = "100%";
          editorPane.style.width = `${ratio}%`;
        }
      }
    }
    if (resizer) {
      if (!isSplit) {
        resizer.style.display = "none";
        resizer.className = "hidden board-split-resizer shrink-0 items-center justify-center relative z-20 select-none";
      } else {
        resizer.style.display = "flex";
        resizer.className = `board-split-resizer shrink-0 flex items-center justify-center relative z-20 select-none ${isVertical ? "w-full h-2 cursor-row-resize my-1" : "h-full w-2 cursor-col-resize mx-1"}`;
      }
    }
    if (previewWrap) {
      previewWrap.classList.toggle("hidden", mode === "raw");
      previewWrap.style.flex = "1 1 0%";
    }
    for (const m of ["raw", "split", "preview"]) {
      const btn = document.getElementById(`kanban-desc-fs-mode-${m}`);
      if (!btn) continue;
      btn.dataset.active = mode === m ? "true" : "false";
      btn.setAttribute("aria-pressed", mode === m ? "true" : "false");
    }
    if (orientBtn) {
      orientBtn.classList.toggle("hidden", !isSplit);
      orientBtn.title = isVertical ? "Split View: Lado a lado" : "Split View: Cima e baixo";
      orientBtn.innerHTML = isVertical
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`;
    }
    if (scrollSyncBtn) {
      scrollSyncBtn.classList.toggle("hidden", !isSplit);
      scrollSyncBtn.dataset.active = this.descFsScrollSync ? "true" : "false";
      scrollSyncBtn.title = this.descFsScrollSync ? "Rolagem sincronizada: Ligada" : "Sincronizar rolagem no Split View";
      scrollSyncBtn.setAttribute("aria-pressed", this.descFsScrollSync ? "true" : "false");
    }
    if (mode !== "raw" && previewEl && fsTa) {
      previewEl.innerHTML = this.renderDescMarkdown(fsTa.value);
    }
  },

  bindDescFullscreenEvents() {
    if (this._descFsBound) return;
    this._descFsBound = true;
    const resizer = document.getElementById("kanban-desc-fs-resizer");
    const grid = document.getElementById("kanban-desc-fs-grid");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const previewWrap = document.getElementById("kanban-desc-fs-preview-wrap");

    if (resizer && grid) {
      let dragging = false;
      resizer.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 && ev.pointerType === "mouse") return;
        ev.preventDefault();
        dragging = true;
        try { resizer.setPointerCapture(ev.pointerId); } catch (_) {}
      });
      resizer.addEventListener("pointermove", (ev) => {
        if (!dragging || this.descFsMode !== "split") return;
        const rect = grid.getBoundingClientRect();
        const isVertical = this.descFsOrientation === "vertical";
        const pct = isVertical
          ? ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100
          : ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        this.descFsRatio = Math.min(80, Math.max(20, Math.round(pct)));
        this.syncDescFullscreenUI();
        if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
      });
      const stopDrag = () => {
        if (!dragging) return;
        dragging = false;
        try { localStorage.setItem("paperdash-quadro-desc-fs-ratio", String(this.descFsRatio)); } catch (_) {}
      };
      resizer.addEventListener("pointerup", stopDrag);
      resizer.addEventListener("pointercancel", stopDrag);
      resizer.addEventListener("dblclick", () => {
        this.descFsRatio = 50;
        try { localStorage.setItem("paperdash-quadro-desc-fs-ratio", "50"); } catch (_) {}
        this.syncDescFullscreenUI();
        if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
      });
    }

    const syncScroll = (src, dst) => {
      if (!this.descFsScrollSync || this.descFsMode !== "split" || this._descFsSyncingScroll || !src || !dst) return;
      const maxSrc = src.scrollHeight - src.clientHeight;
      const maxDst = dst.scrollHeight - dst.clientHeight;
      if (maxSrc <= 0 || maxDst <= 0) return;
      this._descFsSyncingScroll = true;
      dst.scrollTop = (src.scrollTop / maxSrc) * maxDst;
      requestAnimationFrame(() => { this._descFsSyncingScroll = false; });
    };
    fsTa?.addEventListener("scroll", () => syncScroll(fsTa, previewWrap));
    previewWrap?.addEventListener("scroll", () => syncScroll(previewWrap, fsTa));

    document.addEventListener("keydown", (e) => {
      if (this.descFullscreenOpen && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.closeDescFullscreen();
      }
    }, true);
  }
});
