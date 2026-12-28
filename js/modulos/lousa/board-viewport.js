/* Mover e aproximar a tela, e a rolagem do conteúdo de um elemento. */
Object.assign(BoardEditor, {
  toggleZoomLock() {
    this.zoomLocked = !this.zoomLocked;
    this.savePrefs();
    this.updateToolbarUI();
    showToast(this.zoomLocked ? "Trava de zoom ativada." : "Trava de zoom desativada.", "info");
  },

  updateViewportCursor() {
    const vp = document.getElementById("board-viewport");
    if (!vp) return;
    if (this.interaction?.mode === "pan") vp.style.cursor = "grabbing";
    else if (this.activeTool === "pan" || this.spaceHeld || this.tempPanFromDoubleClick) vp.style.cursor = "grab";
    else if (this.activeTool === "erase") vp.style.cursor = "cell";
    else if (this.activeTool === "draw" || this.activeTool === "arrow" || this.isCadTool?.(this.activeTool)) vp.style.cursor = "crosshair";
    else vp.style.cursor = "default";
  },

  renderZoomLabel() {
    const zoomLbl = document.getElementById("board-zoom-label");
    if (!zoomLbl || !this.board) return;
    const pct = `${Math.round(this.board.viewport.zoom * 100)}%`;
    zoomLbl.innerHTML = this.zoomLocked
      ? `<svg class="w-3 h-3 text-amber-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg><span>${pct}</span>`
      : pct;
    zoomLbl.title = this.zoomLocked ? "Zoom travado (clique para centralizar posição)" : "Centralizar os elementos";
  },

  applyViewportTransform() {
    const vp = document.getElementById("board-viewport");
    const world = document.getElementById("board-world");
    if (!vp || !world || !this.board) return;
    const { panX, panY, zoom } = this.board.viewport;
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    world.style.setProperty("--board-zoom", zoom);
    vp.style.backgroundSize = this.backgroundSizeCss(this.bgStyle, zoom);
    vp.style.backgroundPosition = `${panX}px ${panY}px`;
    this.renderZoomLabel();
    this.positionContextBar();
    window.CadSketch?.S?.view.hook?.();
  },

  zoomAtPoint(newZoom, clientX, clientY) {
    if (this.zoomLocked) return;
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const clamped = Math.min(10, Math.max(0.2, newZoom));
    const rect = vp.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const old = this.board.viewport;
    const wx = (cx - old.panX) / old.zoom;
    const wy = (cy - old.panY) / old.zoom;
    old.zoom = clamped;
    old.panX = cx - wx * clamped;
    old.panY = cy - wy * clamped;
    this.applyViewportTransform();
    this.scheduleSave();
  },

  zoomStep(delta) {
    if (this.zoomLocked) {
      showToast("Trava de zoom ativada.", "info");
      return;
    }
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const rect = vp.getBoundingClientRect();
    this.zoomAtPoint(this.board.viewport.zoom + delta, rect.left + rect.width / 2, rect.top + rect.height / 2);
  },

  // Põe o centroide dos elementos à vista (a média dos centros deles) no meio da tela. O zoom volta a 100%, ou menos, se for
  // preciso para todos caberem. Lousa vazia: volta ao começo
  resetView() {
    if (!this.board) return;
    const currentZoom = this.board.viewport?.zoom || 1, vp = document.getElementById("board-viewport");
    const boxes = this.elementLists().flatMap(([kind, list]) => list
      .filter(item => !this.isHidden(item) && !(kind === "stroke" && this.isSmudge(item)))
      .map(item => this.getElementBox(kind, item))).filter(b => b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite));
    if (!boxes.length || !vp?.clientWidth) {
      this.board.viewport = { panX: 120, panY: 80, zoom: this.zoomLocked ? currentZoom : 1 };
    } else {
      const mean = pick => boxes.reduce((sum, b) => sum + pick(b), 0) / boxes.length;
      const cx = mean(b => (b.minX + b.maxX) / 2), cy = mean(b => (b.minY + b.maxY) / 2);
      // O mais longe que alguém está do centroide, de cada lado
      const reachX = Math.max(1, ...boxes.map(b => Math.max(cx - b.minX, b.maxX - cx))), reachY = Math.max(1, ...boxes.map(b => Math.max(cy - b.minY, b.maxY - cy)));
      const halfW = vp.clientWidth / 2, halfH = vp.clientHeight / 2, room = 48;
      const fit = Math.min(1, (halfW - room) / reachX, (halfH - room) / reachY);
      const zoom = this.zoomLocked ? currentZoom : Math.max(0.2, fit);
      this.board.viewport = { panX: halfW - cx * zoom, panY: halfH - cy * zoom, zoom };
    }
    this.applyViewportTransform();
    this.scheduleSave();
    if (this.zoomLocked) {
      showToast(`Posição centralizada (zoom travado em ${Math.round(currentZoom * 100)}%).`, "info");
    }
  },

  getScrollableSelectedNodeContent(target) {
    const contentEl = target?.closest?.(".board-node-content");
    if (!contentEl) return null;
    const nodeEl = contentEl.closest("[data-node-id]");
    const nodeId = nodeEl?.dataset?.nodeId;
    if (!nodeId || !this.isItemSelected("node", nodeId)) return null;
    const canScrollY = contentEl.scrollHeight > contentEl.clientHeight + 2;
    const canScrollX = contentEl.scrollWidth > contentEl.clientWidth + 2;
    if (!canScrollY && !canScrollX) return null;
    return { contentEl, nodeId, canScrollY, canScrollX };
  },

  isPointOnContentScrollbar(e, contentEl) {
    if (!contentEl) return false;
    const zoom = this.board?.viewport?.zoom || 1;
    const rect = contentEl.getBoundingClientRect();
    const localX = (e.clientX - rect.left) / zoom;
    const localY = (e.clientY - rect.top) / zoom;
    const hasVScroll = contentEl.scrollHeight > contentEl.clientHeight + 2;
    const hasHScroll = contentEl.scrollWidth > contentEl.clientWidth + 2;
    if (hasVScroll && (localX >= contentEl.clientWidth || localX < 0)) return true;
    if (hasHScroll && (localY >= contentEl.clientHeight || localY < 0)) return true;
    return false;
  },

  onViewportWheel(e) {
    if (e.target.closest?.("textarea") || e.target.closest?.("[data-md-preview-scroll]")) {
      return;
    }
    const scrollable = this.getScrollableSelectedNodeContent(e.target);
    if (scrollable) {
      e.preventDefault();
      const zoom = this.board?.viewport?.zoom || 1;
      const stepY = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaMode === 2 ? e.deltaY * scrollable.contentEl.clientHeight : e.deltaY;
      const stepX = e.deltaMode === 1 ? e.deltaX * 24 : e.deltaMode === 2 ? e.deltaX * scrollable.contentEl.clientWidth : e.deltaX;
      const scale = Math.max(0.4, Math.min(2, zoom));
      if (scrollable.canScrollY && stepY) {
        scrollable.contentEl.scrollTop += stepY / scale;
      }
      if (scrollable.canScrollX && stepX) {
        scrollable.contentEl.scrollLeft += stepX / scale;
      }
      this._nodeScrollMap.set(scrollable.nodeId, {
        top: scrollable.contentEl.scrollTop,
        left: scrollable.contentEl.scrollLeft
      });
      return;
    }
    e.preventDefault();
    if (!this.board || this.zoomLocked) return;
    // Proporcional ao gesto: a pinça do notebook (que chega com ctrlKey) manda dezenas de passos pequenos por segundo,
    // e a roda do mouse, um grande por clique. Cada passo muda no máximo 10%, o mesmo que um clique da roda
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
    const factor = Math.exp(Math.max(-0.095, Math.min(0.095, -delta * (e.ctrlKey ? 0.006 : 0.001))));
    this.zoomAtPoint(this.board.viewport.zoom * factor, e.clientX, e.clientY);
  }
});
