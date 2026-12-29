/* O submenu "Cor do traço" do menu circular do PDF, como o da Lousa: um toque escolhe a cor, arrastar pelo anel troca de lugar, segurar
   parado mostra o × de apagar e o + cria outra. A paleta é a mesma da barra de grifar (pdf-color-arc.js). */
Object.assign(window.PDFViewerParts ||= {}, {
  MENU_COLORS_MAX: 12, // o que cabe na roda; as que passarem disso continuam na barra de grifar
  colorArmed: null, // cor mostrando o ×
  colorPress: null, // gesto em andamento: { id, color, x, y, timer, live, ghost }

  colorMenuItems(max = this.MENU_COLORS_MAX) {
    return this.markColors.slice(0, max).map((color) => {
      const { label, swatch } = this.colorCfg(color);
      return { id: `color_${color}`, label: `Cor: ${label}`, swatch, active: APP.pdfHighlightColor === color };
    });
  },

  colorPageItems() {
    const full = this.markColors.length >= this.MENU_COLORS_MAX;
    return [
      ...this.colorMenuItems().map((item) => {
        const color = item.id.slice(6);
        return this.colorArmed === color
          ? { id: `color-delete:${color}`, label: "Apagar esta cor", customIconHtml: `<span class="pdf-radial-delete" style="--c:${item.swatch}"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>` }
          : { ...item, label: `${item.label} · arraste para mudar de lugar, segure para apagar` };
      }),
      {
        id: "color-add", label: full ? `A roda já tem ${this.MENU_COLORS_MAX} cores: apague uma antes` : "Adicionar uma cor", disabled: full,
        customIconHtml: '<span class="pdf-cover-btn is-custom pdf-radial-add"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg></span>'
      }
    ];
  },

  // Devolve se o clique era deste submenu
  onColorItem(itemId) {
    if (itemId?.startsWith("color-delete:")) {
      this.removeMarkColor(itemId.slice(13));
      return true;
    }
    if (this.colorArmed) { // tocar em outro lugar da roda só esconde o ×
      this.colorArmed = null;
      this.renderPdfContextMenu();
      return true;
    }
    if (itemId !== "color-add") return false;
    ColorPicker.open({
      title: "Nova cor do traço", initialHex: this.colorCfg(APP.pdfHighlightColor).swatch, anchorEl: document.querySelector('#pdf-context-menu [data-item-id="color-add"]'),
      onApply: (hex) => {
        if (!this.markColors.includes(hex)) this.markColors.push(hex);
        this.saveMarkColors();
        this.setHighlightColor(hex);
      }
    });
    return true;
  },

  // Tira da paleta; o que já foi marcado com a cor continua como está
  removeMarkColor(color) {
    this.colorArmed = null;
    this.contextMenuHoverId = null;
    if (this.markColors.length < 2) return;
    this.markColors = this.markColors.filter((c) => c !== color);
    if (APP.pdfHighlightColor === color) APP.pdfHighlightColor = this.markColors[0];
    this.saveMarkColors();
    this.renderSelectionPopover();
    this.renderPdfContextMenu();
  },

  moveMarkColor(color, to) {
    const order = this.markColors.filter((c) => c !== color);
    order.splice(to, 0, color);
    this.markColors = order;
    this.saveMarkColors();
  },

  /* ---------- segurar e arrastar ---------- */
  bindMenuColors() {
    const menu = document.getElementById("pdf-context-menu");
    if (!menu) return;
    menu.addEventListener("pointerdown", (e) => {
      this.endColorPress(null); // um segundo dedo é a pinça
      if (e.button !== 0 || !e.isPrimary || this.contextMenuPage !== "colors") return;
      const id = this.menuItemAt(e)?.id;
      if (!id?.startsWith("color_") || this.colorArmed) return;
      const color = id.slice(6);
      this.colorPress = {
        id: e.pointerId, color, x: e.clientX, y: e.clientY,
        timer: setTimeout(() => {
          this.colorPress = null;
          this.menuHoldUntil = Infinity; // o clique de quando o dedo solta não conta (pdf-menu-config.js)
          if (this.markColors.length < 2) return showToast("A roda precisa de pelo menos uma cor.", "info");
          this.colorArmed = color;
          this.contextMenuHoverId = `color-delete:${color}`;
          this.renderPdfContextMenu();
        }, 500)
      };
    }, true);
    window.addEventListener("pointermove", (e) => {
      const press = this.colorPress;
      if (press?.id !== e.pointerId) return;
      if (!press.live) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
        clearTimeout(press.timer);
        this.liftColor(menu, press);
      }
      this.carryColor(menu, press, e);
    }, true);
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => {
      if (this.colorPress?.id === e.pointerId) this.endColorPress(type === "pointerup" ? this.colorSlotAt(menu, e) : null);
    }, true);
  },

  // Com o mesmo desenho do editor do menu circular: o anel abre o lugar onde a cor vai cair
  liftColor(menu, press) {
    const buttons = [...menu.querySelectorAll(".pdf-radial-item")], source = menu.querySelector(`[data-item-id="color_${press.color}"]`);
    this.menuHoldUntil = Infinity;
    buttons.forEach((button) => button.classList.add("radial-ed-ring-item"));
    menu.classList.add("radial-ed-ring-box");
    menu.insertAdjacentHTML("beforeend", '<svg class="radial-ed-drop" viewBox="-112 -112 224 224" aria-hidden="true"></svg>');
    const { swatch } = this.colorCfg(press.color), html = `<span class="w-5 h-5 rounded-full border border-slate-900/20 shadow-sm" style="background:${swatch}"></span>`;
    press.live = window.RadialReorder({ ring: menu, source, buttons, ghostHtml: html, full: false });
    press.ghost = document.createElement("div");
    press.ghost.className = "pdf-color-ghost";
    press.ghost.style.background = swatch;
    (document.fullscreenElement || document.body).appendChild(press.ghost);
  },

  carryColor(menu, press, e) {
    press.ghost.style.left = `${e.clientX}px`;
    press.ghost.style.top = `${e.clientY}px`;
    const slot = this.colorSlotAt(menu, e);
    press.live.show(slot === null ? null : { targetSlot: slot, hoverIdx: slot });
  },

  // A posição sob o ponteiro; longe do anel, nenhuma. O último lugar é do +
  colorSlotAt(menu, e) {
    const box = menu.getBoundingClientRect(), dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2, dist = Math.hypot(dx, dy);
    if (dist < 40 || dist > 160) return null;
    const colors = Math.min(this.markColors.length, this.MENU_COLORS_MAX), step = (Math.PI * 2) / (colors + 1);
    const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    return Math.min(colors - 1, Math.floor((fromTop + step / 2) / step) % (colors + 1));
  },

  // slot nulo: a cor volta para onde estava
  endColorPress(slot) {
    const press = this.colorPress;
    if (!press) return;
    this.colorPress = null;
    clearTimeout(press.timer);
    if (!press.live) return;
    press.live.stop();
    press.ghost.remove();
    if (slot !== null) this.moveMarkColor(press.color, slot);
    document.getElementById("pdf-context-menu")?.classList.remove("radial-ed-ring-box", "is-dragging");
    this.contextMenuHoverId = null;
    this.renderSelectionPopover();
    this.renderPdfContextMenu();
  }
});
