/* O submenu "Cor do traço" do menu circular do PDF, como o da Lousa: um toque escolhe a cor, arrastar pelo anel troca de lugar, segurar
   parado mostra o × de apagar e o + cria outra. A paleta é a mesma da barra de grifar (pdf-color-arc.js). */
Object.assign(window.PDFViewerParts ||= {}, {
  MENU_COLORS_MAX: 12, // o que cabe na roda; as que passarem disso continuam na barra de grifar
  WHEEL_MAX: 14, // itens que cabem na roda sem se encostarem
  colorArmed: null, // cor mostrando o ×
  colorPress: null, // gesto em andamento: { id, color, x, y, timer, live, ghost }

  colorMenuItems(max = this.MENU_COLORS_MAX) {
    return this.markColors.slice(0, max).map((color) => {
      const { label, swatch } = this.colorCfg(color);
      return { id: `color_${color}`, label: `Cor: ${label}`, swatch, active: APP.pdfHighlightColor === color };
    });
  },

  /* ---------- cores capturadas com o conta-gotas ---------- */
  // Da mais antiga para a mais nova, sem as iguais às cores normais
  capturedColors() {
    const normal = new Set(this.markColors.map((color) => this.colorCfg(color).swatch.toLowerCase()));
    return (ColorPicker.captured?.() || []).filter((hex) => !normal.has(hex));
  },
  // Numa roda: as mais novas que couberem, e quantas ficaram de fora
  capturedInWheel(page) {
    const all = this.capturedColors(), dropper = ColorPicker.canPick ? 1 : 0;
    const used = page === "colors" ? Math.min(this.markColors.length, this.MENU_COLORS_MAX) + 1 + dropper
      : page === "shapes" ? 3 + Math.min(this.markColors.length, 8) + 1 + dropper // formas e desfazer
      : null; // uma roda arrumada no editor: ficam só na página do conta-gotas
    const shown = used === null ? [] : all.slice(all.length - Math.min(all.length, Math.max(0, this.WHEEL_MAX - used)));
    return { shown, hidden: all.length - shown.length };
  },
  capturedItems(list) {
    return list.map((hex) => this.colorArmed === hex
      ? this.deleteColorItem(hex, hex)
      : { id: `recent_${hex}`, label: `${hex} · segure para apagar`, swatch: hex, active: APP.pdfHighlightColor === hex });
  },
  deleteColorItem(color, swatch) {
    return { id: `color-delete:${color}`, label: "Apagar esta cor", customIconHtml: `<span class="pdf-radial-delete" style="--c:${swatch}"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>` };
  },

  colorPageItems() {
    const full = this.markColors.length >= this.MENU_COLORS_MAX;
    return [
      ...this.colorMenuItems().map((item) => {
        const color = item.id.slice(6);
        return this.colorArmed === color
          ? this.deleteColorItem(color, item.swatch)
          : { ...item, label: `${item.label} · arraste para mudar de lugar, segure para apagar` };
      }),
      ...this.capturedItems(this.capturedInWheel("colors").shown),
      {
        id: "color-add", label: full ? `A roda já tem ${this.MENU_COLORS_MAX} cores: apague uma antes` : "Adicionar uma cor", disabled: full,
        customIconHtml: '<span class="pdf-cover-btn is-custom pdf-radial-add"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg></span>'
      },
      ...this.dropperMenuItems("colors")
    ];
  },

  /* ---------- conta-gotas ---------- */
  // Só onde o navegador deixa pegar uma cor da tela. A cor pega vai para as recentes, e não para a paleta
  dropperMenuItems(page) {
    if (!ColorPicker.canPick) return [];
    return [{
      id: "dropper", label: this.capturedInWheel(page).hidden ? "Conta-gotas · segure para as recentes" : "Conta-gotas",
      icon: `<g stroke-linecap="round" stroke-linejoin="round">${ColorPicker.DROPPER}</g>`
    }];
  },
  recentMenuItems() {
    return this.capturedItems(this.capturedColors());
  },
  // A roda fecha antes da captura, que tem de ser chamada direto no clique
  async pickDrawColor() {
    this.closePdfContextMenu();
    const hex = await ColorPicker.pick();
    if (hex) this.setHighlightColor(hex);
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
    if (itemId === "dropper") {
      this.pickDrawColor();
      return true;
    }
    if (itemId?.startsWith("recent_")) {
      this.setHighlightColor(itemId.slice(7));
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
    if (!this.markColors.includes(color)) { // uma capturada: sai de todos os seletores
      if (APP.pdfHighlightColor === color) APP.pdfHighlightColor = this.markColors[0];
      return ColorPicker.forget(color);
    }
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
      if (e.button !== 0 || !e.isPrimary) return;
      const item = this.menuItemAt(e), id = item?.id;
      // Segurar o conta-gotas abre as capturadas que não couberam na roda. Num espaço com várias opções, o gesto de segurar é o delas
      if (id === "dropper" && !item.slot && !this.colorArmed && this.capturedInWheel(this.contextMenuPage).hidden) {
        this.colorPress = {
          id: e.pointerId, x: e.clientX, y: e.clientY,
          timer: setTimeout(() => {
            this.colorPress = null;
            this.menuHoldUntil = Infinity;
            this.goToMenuPage("recents");
          }, 500)
        };
        return;
      }
      if (id?.startsWith("recent_") && !this.colorArmed) { // capturada: segurar mostra o ×
        const hex = id.slice(7);
        this.colorPress = {
          id: e.pointerId, x: e.clientX, y: e.clientY,
          timer: setTimeout(() => {
            this.colorPress = null;
            this.menuHoldUntil = Infinity;
            this.armColor(hex);
          }, 500)
        };
        return;
      }
      if (this.contextMenuPage !== "colors" || !id?.startsWith("color_") || this.colorArmed) return;
      const color = id.slice(6);
      this.colorPress = {
        id: e.pointerId, color, x: e.clientX, y: e.clientY,
        timer: setTimeout(() => {
          this.colorPress = null;
          this.menuHoldUntil = Infinity; // o clique de quando o dedo solta não conta (pdf-menu-config.js)
          if (this.markColors.length < 2) return showToast("A roda precisa de pelo menos uma cor.", "info");
          this.armColor(color);
        }, 500)
      };
    }, true);
    window.addEventListener("pointermove", (e) => {
      const press = this.colorPress;
      if (press?.id !== e.pointerId) return;
      if (!press.live) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
        clearTimeout(press.timer);
        if (!press.color) return void (this.colorPress = null); // andou sobre o conta-gotas ou uma capturada: não está segurando
        this.liftColor(menu, press);
      }
      this.carryColor(menu, press, e);
    }, true);
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => {
      if (this.colorPress?.id === e.pointerId) this.endColorPress(type === "pointerup" ? this.colorSlotAt(menu, e) : null);
    }, true);
    menu.addEventListener("keydown", (e) => {
      const id = e.key === "Delete" && e.target.closest?.("[data-item-id]")?.dataset.itemId;
      if (!id || !id.startsWith("recent_")) return;
      e.preventDefault();
      e.stopPropagation();
      this.removeMarkColor(id.slice(7));
    });
    // Com o × à mostra, o Esc só o esconde
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !this.colorArmed || !this.isContextMenuOpen()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.colorArmed = this.contextMenuHoverId = null;
      this.renderPdfContextMenu();
    }, true);
    // As recentes mudaram: a roda e a janela da marcação se redesenham
    window.addEventListener("paperdash:cores", () => {
      if (this.contextMenuPage === "recents" && this.isContextMenuOpen() && !this.capturedColors().length) this.leaveMenuPage();
      this.renderPdfContextMenu();
      this.renderSelectionPopover();
      const modal = document.getElementById("pdf-highlight-modal");
      if (modal && !modal.classList.contains("hidden")) this.renderHighlightModalColors();
    });
  },

  armColor(color) {
    this.colorArmed = color;
    this.contextMenuHoverId = `color-delete:${color}`;
    this.renderPdfContextMenu();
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

  // A posição sob o ponteiro; longe do anel, nenhuma. Depois das cores vêm o + e o conta-gotas
  colorSlotAt(menu, e) {
    const box = menu.getBoundingClientRect(), dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2, dist = Math.hypot(dx, dy);
    if (dist < 40 || dist > 160) return null;
    const colors = Math.min(this.markColors.length, this.MENU_COLORS_MAX), total = colors + this.capturedInWheel("colors").shown.length + 1 + this.dropperMenuItems("colors").length, step = (Math.PI * 2) / total;
    const fromTop = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    return Math.min(colors - 1, Math.floor((fromTop + step / 2) / step) % total);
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
