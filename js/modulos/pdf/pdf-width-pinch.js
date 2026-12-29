/* Pinça com a roda de marcação aberta: afastar ou juntar dois dedos muda a espessura do traço, como na Lousa. Fora da roda, a pinça
   continua dando zoom na página. */
Object.assign(window.PDFViewerParts ||= {}, {
  WIDTH_PINCH_PX: 11, // quanto os dedos se afastam para um passo de espessura
  widthPinch: null, // { style, start, from }
  outsideTouch: null, // um dedo tocou fora da roda: ou vem o segundo, ou a roda fecha

  isContextMenuOpen() {
    const menu = document.getElementById("pdf-context-menu");
    return !!menu && !menu.classList.contains("hidden") && !!this.contextMenuCenter;
  },

  // A ferramenta do botão tocado; senão, a que está em uso. Nulo: não há traço para ajustar
  pinchStyle(target) {
    const item = target?.closest?.("#pdf-context-menu [data-item-id]")?.dataset.itemId;
    if (["pen", "highlighter", "laser"].includes(item)) return item;
    if (APP.pdfMarkTool === "laser") return "laser";
    if (this.contextMenuPage === "shapes" || (APP.pdfMarkTool === "draw" && this.activeShape)) return "pen"; // as formas usam a caneta
    if (this.contextMenuPage === "draw" || APP.pdfMarkTool === "draw") return APP.pdfDrawStyle;
    return null;
  },

  bindWidthPinch() {
    const options = { capture: true, passive: false }; // antes do leitor, que faria zoom ou começaria um traço
    const spread = ({ touches: [a, b] }) => Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const take = (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };

    document.addEventListener("touchstart", (e) => {
      if (!this.isContextMenuOpen() || ColorPicker.isOpen) return;
      const inside = document.getElementById("pdf-context-menu").contains(e.target);
      if (e.touches.length === 1) {
        this.pinchFirst = e.target;
        if (inside) return;
        if (!this.pinchStyle(e.target)) return this.closePdfContextMenu();
        this.outsideTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        return;
      }
      this.outsideTouch = null;
      const style = e.touches.length === 2 && (this.pinchStyle(this.pinchFirst) || this.pinchStyle(e.target));
      if (!style) {
        this.widthPinch = null;
        if (!inside) this.closePdfContextMenu();
        return;
      }
      take(e);
      // O primeiro dedo pode ter começado algo na página
      this.cancelActiveStroke();
      this.tapCandidate = this.finger1Anchor = this.pageSwipe = null;
      this.widthPinch = { style, start: spread(e), from: this.getDrawStrokeWidth(style) };
    }, options);

    document.addEventListener("touchmove", (e) => {
      const pinch = this.widthPinch;
      if (pinch && e.touches.length === 2) {
        take(e);
        const steps = Math.trunc((spread(e) - pinch.start) / this.WIDTH_PINCH_PX);
        this.setStrokeWidth(pinch.style, pinch.from + steps * (pinch.style === "highlighter" ? 1 : 0.25), "gesto de pinça");
        return;
      }
      const touch = this.outsideTouch;
      if (!touch || Math.hypot(e.touches[0].clientX - touch.x, e.touches[0].clientY - touch.y) < 10) return;
      this.outsideTouch = null; // arrastando um dedo só: é a página que se move
      this.closePdfContextMenu();
    }, options);

    const end = (e) => {
      if (this.widthPinch) {
        take(e); // tirar os dedos não pode virar um toque num botão ou passar a página
        if (!e.touches.length) this.widthPinch = null;
        return;
      }
      if (!this.outsideTouch || e.touches.length) return;
      this.outsideTouch = null;
      this.closePdfContextMenu();
    };
    document.addEventListener("touchend", end, options);
    document.addEventListener("touchcancel", end, options);
  }
});
