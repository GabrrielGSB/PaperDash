/* Botão direito do mouse pressionado: o cursor vira uma mãozinha e arrastar move o PDF para qualquer lado.
   Sem arrastar, o clique direito continua como era: o menu circular no modo de marcação, o do navegador fora dele. */
Object.assign(window.PDFViewerParts ||= {}, {
  pan: null, // { id, x, y, left, top, moved, menu }
  panEndedAt: -Infinity,

  bindRightButtonPan(vp) {
    const finish = () => {
      const pan = this.pan;
      this.pan = null;
      vp.classList.remove("is-panning");
      if (pan?.moved) this.panEndedAt = performance.now();
      return pan;
    };

    vp.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 2 || !this.pdfDoc || !e.target.closest("#pdf-pages-stage")) return;
      this.pan = { id: e.pointerId, x: e.clientX, y: e.clientY, left: vp.scrollLeft, top: vp.scrollTop, moved: false, menu: false };
      vp.classList.add("is-panning");
    });

    document.addEventListener("pointermove", (e) => {
      const pan = this.pan;
      if (!pan || e.pointerId !== pan.id) return;
      if (!(e.buttons & 2)) return void finish(); // o botão foi solto fora da janela
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        pan.moved = true;
        try { vp.setPointerCapture(pan.id); } catch (_) { }
      }
      vp.scrollLeft = pan.left - dx;
      vp.scrollTop = pan.top - dy;
    });

    document.addEventListener("pointerup", (e) => {
      if (!this.pan || e.pointerId !== this.pan.id || e.button !== 2) return;
      const pan = finish();
      // O pedido de menu veio ao apertar e foi segurado: sem arrasto, ele vale agora
      if (pan.menu && !pan.moved && APP.pdfMarkMode && this.isPanelVisible()) this.openPdfContextMenu(e.clientX, e.clientY);
    });
    document.addEventListener("pointercancel", (e) => { if (this.pan && e.pointerId === this.pan.id) finish(); });

    // No Windows o menu é pedido ao soltar o botão; no Linux e no Mac, ao apertar, quando ainda não se sabe se vai haver arrasto
    document.addEventListener("contextmenu", (e) => {
      const held = !!this.pan;
      if (!held && performance.now() - this.panEndedAt > 300) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (held) this.pan.menu = true;
      this.panEndedAt = -Infinity;
    }, true);
  }
});
