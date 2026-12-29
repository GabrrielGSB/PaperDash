/* Selecionar um desenho ou forma para mover, redimensionar ou excluir. */
Object.assign(window.PDFViewerParts ||= {}, {
  // Seleção: move e redimensiona desenhos e formas (os grifos de texto ficam presos ao texto).
  getStrokeById(id) {
    return (APP.currentPdfAnnotations || []).find(a => a.id === id && a.kind === "stroke") || null;
  },

  getStrokeBounds(points) {
    const [x, y, x1, y1] = this.strokeBox(points);
    return { x, y, w: x1 - x, h: y1 - y };
  },

  hitTestStroke(pageNum, px, py, wr) {
    const strokes = (APP.currentPdfAnnotations || []).filter(a => a.kind === "stroke" && a.page === pageNum).reverse();
    const near = strokes.find(st => {
      const tol = Math.max(10, (st.width || 14) * (APP.pdfZoom || 1) / 2 + 6), b = this.getStrokeBounds(st.points);
      if (px < b.x * wr.width - tol || px > (b.x + b.w) * wr.width + tol || py < b.y * wr.height - tol || py > (b.y + b.h) * wr.height + tol) return false;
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
    for (const wrap of this.pageWraps()) if (wrap._pixels) this.renderSelectionBox(wrap);
  },

  async deleteSelectedStroke() {
    const st = this.getStrokeById(this.selectedStrokeId);
    if (!st) return;
    APP.currentPdfAnnotations.splice(APP.currentPdfAnnotations.indexOf(st), 1);
    this.selectStroke(null);
    this.renderPageDraws(st.page);
    if (st.comment) this.renderPageHighlights(st.page);
    await this.persistCurrentPdfAnnotations();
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
      drag.st.points = drag.orig.map(p => map(p).map(v => +v.toFixed(5)));
      this.renderPageDraws(drag.st.page);
    });

    const end = async (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { moved, st } = drag;
      drag = null;
      if (!moved) return;
      this.lastStrokeFinishTime = performance.now();
      if (st.comment) this.renderPageHighlights(st.page); // o balão do comentário vai junto
      await this.persistCurrentPdfAnnotations();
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

  // Como a camada de desenho recebe o ponteiro: "false" deixa o texto selecionável
  drawLayerMode() {
    if (!APP.pdfMarkMode || APP.pdfMarkTool === "text") return "false";
    return ["select", "erase"].includes(APP.pdfMarkTool) ? APP.pdfMarkTool : "true";
  },

  syncDrawLayersInteractive() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    for (const svg of vp.querySelectorAll("#pdf-pages-stage > * > .pdf-draw-layer")) svg.setAttribute("data-drawing", this.drawLayerMode());
    if (!APP.pdfMarkMode || APP.pdfMarkTool !== "draw") this.freeInk("ink");
    this.selectStroke(APP.pdfMarkMode && APP.pdfMarkTool === "select" ? this.selectedStrokeId : null);
  }
});
