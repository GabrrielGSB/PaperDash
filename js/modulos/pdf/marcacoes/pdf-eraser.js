/* A borracha: apaga por inteiro cada marcação por onde passa (grifos, desenhos, formas e links). Um arrasto é um passo só no desfazer. */
Object.assign(window.PDFViewerParts ||= {}, {
  ERASER_PX: 9, // raio, na tela
  erasing: null, // { id, last, removed: [{ item, index }], ring }
  eraseUndo: [], // [{ removed, expected }]

  // A marcação está sob um ponto da página? x e y de 0 a 1; w e h: a página na tela; r: o raio, em px
  isMarkUnder(mark, x, y, w, h, r) {
    const px = x * w, py = y * h;
    if (mark.kind === "link") return Math.abs(px - mark.x * w) <= r + 14 && Math.abs(py - mark.y * h) <= r + 10;
    if (mark.kind === "stroke") {
      const reach = r + (mark.width || (mark.style === "pen" ? 2.4 : 14)) * (APP.pdfZoom || 1) / 2, points = mark.points || [];
      return points.some((p, i) => {
        const q = points[i + 1] || p, ax = p[0] * w, ay = p[1] * h, dx = q[0] * w - ax, dy = q[1] * h - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(px - ax - t * dx, py - ay - t * dy) <= reach;
      });
    }
    if (mark.kind === "area") return false; // uma área de destaque é um recorte, não um risco na página
    return (mark.rects || []).some((b) => px >= b.x * w - r && px <= (b.x + b.w) * w + r && py >= b.y * h - r && py <= (b.y + b.h) * h + r);
  },

  // Apaga ao longo de um movimento; os pontos vão de 4 em 4 px para um gesto rápido não pular nada
  eraseAlong(from, to, wrap) {
    const page = parseInt(wrap.dataset.page, 10), box = wrap.getBoundingClientRect(), list = APP.currentPdfAnnotations || [];
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)), hit = new Set();
    for (let i = 0; i <= steps; i++) {
      const x = (from.x + (to.x - from.x) * i / steps - box.left) / box.width, y = (from.y + (to.y - from.y) * i / steps - box.top) / box.height;
      for (const mark of list) if (mark.page === page && !hit.has(mark) && this.isMarkUnder(mark, x, y, box.width, box.height, this.ERASER_PX)) hit.add(mark);
    }
    if (!hit.size) return;
    for (let i = list.length - 1; i >= 0; i--) if (hit.has(list[i])) this.erasing.removed.push({ item: list.splice(i, 1)[0], index: i });
    this.renderPageDraws(page);
    this.renderPageHighlights(page);
  },

  restoreErased(removed) {
    // Na ordem inversa, cada índice volta a valer
    for (const { item, index } of [...removed].reverse()) APP.currentPdfAnnotations.splice(index, 0, item);
    for (const page of new Set(removed.map((r) => r.item.page))) {
      this.renderPageDraws(page);
      this.renderPageHighlights(page);
    }
  },

  // cancelled: o gesto virou pinça, e o que saiu volta
  async finishErase(cancelled = false) {
    const gesture = this.erasing;
    if (!gesture) return;
    this.erasing = null;
    gesture.ring?.remove();
    this.lastStrokeFinishTime = performance.now(); // o clique que vem ao soltar não abre um comentário
    if (!gesture.removed.length) return;
    if (cancelled) return this.restoreErased(gesture.removed);
    this.eraseUndo.push({ removed: gesture.removed, expected: this.getAnnotationsSignature() });
    if (this.eraseUndo.length > 30) this.eraseUndo.shift();
    await this.persistCurrentPdfAnnotations();
    this.renderToolbar();
  },

  // O que a borracha tirou por último pode voltar? Só enquanto nada mais mudou nas marcações
  canUndoErase() { return this.eraseUndo.at(-1)?.expected === this.getAnnotationsSignature(); },
  async undoErase() {
    this.restoreErased(this.eraseUndo.pop().removed);
    await this.persistCurrentPdfAnnotations();
    this.renderToolbar();
    this.renderPdfContextMenu();
    showToast("Marcações apagadas de volta.", "info");
  },

  bindEraser(vp) {
    const wrapAt = (x, y) => document.elementFromPoint(x, y)?.closest?.("#pdf-viewport .pdf-page-wrap");
    vp.addEventListener("pointerdown", (e) => {
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "erase" || !this.pdfDoc || this.erasing || (e.pointerType === "mouse" && e.button !== 0)) return;
      const layer = e.target.closest(".pdf-draw-layer"), wrap = layer?.closest(".pdf-page-wrap");
      if (!wrap) return;
      e.preventDefault();
      try { layer.setPointerCapture(e.pointerId); } catch (_) { }
      const ring = document.createElement("div");
      ring.className = "pdf-eraser-ring";
      document.body.appendChild(ring);
      this.erasing = { id: e.pointerId, last: { x: e.clientX, y: e.clientY }, removed: [], ring };
      ring.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.eraseAlong(this.erasing.last, this.erasing.last, wrap);
    });
    vp.addEventListener("pointermove", (e) => {
      const gesture = this.erasing;
      if (!gesture || e.pointerId !== gesture.id) return;
      const to = { x: e.clientX, y: e.clientY };
      gesture.ring.style.transform = `translate(${to.x}px, ${to.y}px)`;
      // Passando de uma página para a outra, o trecho conta nas duas
      for (const wrap of new Set([wrapAt(gesture.last.x, gesture.last.y), wrapAt(to.x, to.y)])) if (wrap) this.eraseAlong(gesture.last, to, wrap);
      gesture.last = to;
    });
    vp.addEventListener("pointerup", (e) => { if (e.pointerId === this.erasing?.id) this.finishErase(); });
    vp.addEventListener("pointercancel", (e) => { if (e.pointerId === this.erasing?.id) this.finishErase(); });
  }
});
