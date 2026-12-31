/* O menu do botão direito: ferramentas, cores e espessura do traço. */
Object.assign(window.PDFViewerParts ||= {}, {
  // O botão do menu superior (openModuleRadial, em js/base/cabecalho.js)
  radialArea() {
    return this.pdfDoc && this.isPanelVisible() ? document.getElementById("pdf-viewport") : null;
  },

  // As ferramentas do menu são as de marcação: abri-lo já liga esse modo
  openMainRadial(x, y) {
    if (!APP.pdfMarkMode) this.toggleMarkMode(true);
    window.getSelection()?.removeAllRanges();
    this.openPdfContextMenu(x, y);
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
    this.contextMenuPage = "main";
    this.colorArmed = null;
    this.menuStack = [];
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
    this.endColorPress(null);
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
    const turn = penWidthStep(e);
    if (turn) this.setStrokeWidth(style, this.getDrawStrokeWidth(style) + turn * (style === "highlighter" ? 1 : 0.25));
  },

  // Pela roda do mouse ou pela pinça (pdf-width-pinch.js)
  setStrokeWidth(style, value, hint = "role o mouse") {
    const isLaser = style === "laser";
    const isPen = style === "pen" || isLaser;
    const minW = isPen ? 0.25 : 2;
    const maxW = isLaser ? 16 : (isPen ? 24 : 48);
    const next = Math.min(maxW, Math.max(minW, isPen ? Math.round(value * 4) / 4 : Math.round(value)));
    if (isLaser) APP.pdfLaserWidth = next;
    else if (isPen) APP.pdfPenWidth = next;
    else APP.pdfHighlighterWidth = next;

    if (!isLaser) {
      const styleChanged = APP.pdfDrawStyle !== style || APP.pdfMarkTool !== "draw";
      APP.pdfDrawStyle = style;
      APP.pdfMarkTool = "draw";
      if (styleChanged) this.syncDrawLayersInteractive();
    }

    const wText = `${this.formatDrawWidth(next)}px`;
    const baseName = isLaser ? "Caneta laser" : (isPen ? "Caneta" : "Marca-texto");
    const label = `${baseName} • ${wText} (${hint})`;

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
    if (cap && (this.contextMenuHoverId === style || hint !== "role o mouse")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  // Os menus de fábrica. O que a pessoa arrumou no editor é aplicado em getContextMenuItems (pdf-menu-config.js)
  getDefaultMenuItems(page) {
    const hasStrokes = this.canUndoErase() || (APP.currentPdfAnnotations || []).some(a => a.kind === "stroke");
    if (page === "colors") return this.colorPageItems();
    if (page === "recents") return this.recentMenuItems();
    if (page === "draw") {
      const laser = APP.pdfMarkTool === "laser";
      const hiText = `${this.formatDrawWidth(APP.pdfHighlighterWidth)}px`;
      const penText = `${this.formatDrawWidth(APP.pdfPenWidth)}px`;
      const list = [
        {
          id: "highlighter",
          label: `Marca-texto • ${hiText} (role o mouse)`,
          active: !laser && APP.pdfDrawStyle === "highlighter",
          sizeBadge: hiText,
          icon: `<rect x="3.5" y="19" width="17" height="2.6" rx="1.3" fill="currentColor" fill-opacity="0.38" stroke="none"/><path stroke-linecap="round" stroke-linejoin="round" d="M14.5 3.5l5 5-7.5 7.5-5-5 7.5-7.5zM7 11l-2.5 5 3 2 4.5-2"/>`
        },
        {
          id: "pen",
          label: `Caneta • ${penText} (role o mouse)`,
          active: !laser && APP.pdfDrawStyle === "pen",
          sizeBadge: penText,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 19l7-7 3 3-7 7-3-3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>`
        },
        {
          id: "laser",
          label: `Caneta laser • ${this.formatDrawWidth(APP.pdfLaserWidth || 3.5)}px (role o mouse)`,
          active: APP.pdfMarkTool === "laser",
          sizeBadge: `${this.formatDrawWidth(APP.pdfLaserWidth || 3.5)}px`,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/>`
        },
        {
          id: "undo",
          label: "Desfazer traço",
          disabled: !hasStrokes,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
        }
      ];
      return list;
    }

    if (page === "shapes") {
      const list = [
        { id: "shape_rect", label: "Quadrado / retângulo (Shift: proporção igual)", active: this.activeShape === "rect", icon: `<rect x="4" y="5" width="16" height="14" rx="1.5"/>` },
        { id: "shape_circle", label: "Círculo / elipse (Shift: círculo exato)", active: this.activeShape === "circle", icon: `<circle cx="12" cy="12" r="8.5"/>` },
        { id: "shape_arrow", label: "Seta (Shift: ângulos de 45°)", active: this.activeShape === "arrow", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>` },
        ...this.colorMenuItems(8),
        ...this.capturedItems(this.capturedInWheel("shapes").shown),
        ...this.dropperMenuItems("shapes"),
        {
          id: "undo",
          label: "Desfazer",
          disabled: !hasStrokes,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
        }
      ];
      return list;
    }

    if (page !== "main") return []; // um submenu criado no editor
    const rootList = [
      {
        id: "page:draw",
        label: "Mão livre",
        active: APP.pdfMarkTool === "laser" || (APP.pdfMarkTool === "draw" && !this.activeShape),
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>`
      },
      {
        id: "select",
        label: "Seleção (mover e redimensionar)",
        active: APP.pdfMarkTool === "select",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 3l14 8-6.2 1.6L9.5 19 5 3z"/>`
      },
      {
        id: "page:shapes",
        label: "Formas",
        active: APP.pdfMarkTool === "draw" && !!this.activeShape,
        icon: `<rect x="3" y="3" width="9" height="9" rx="1"/><circle cx="16" cy="16" r="5"/>`
      },
      {
        id: "erase",
        label: "Borracha (apaga o que tocar)",
        active: APP.pdfMarkTool === "erase",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M8.5 20.5l-4.6-4.6a2 2 0 010-2.8l9-9a2 2 0 012.8 0l4.4 4.4a2 2 0 010 2.8l-9.2 9.2zM8.5 20.5H21M9.5 7.5l7.2 7.2"/>`
      },
      {
        id: "area",
        label: `Área de destaque${this.getAreas().length ? ` • dois cliques: áreas salvas (${this.getAreas().length})` : ""}`,
        active: APP.pdfMarkTool === "area",
        sizeBadge: this.getAreas().length ? String(this.getAreas().length) : "",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><rect x="8" y="8.5" width="8" height="7" rx="1" fill="currentColor" fill-opacity="0.25"/>`
      },
      {
        id: "link",
        label: "Criar link",
        active: APP.pdfMarkTool === "link",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M13.8 10.2a4 4 0 00-5.6 0l-4 4a4 4 0 105.6 5.6l1.1-1.1m-.7-4.9a4 4 0 005.6 0l4-4a4 4 0 00-5.6-5.6l-1.1 1.1"/>`
      },
      {
        id: "page:colors",
        label: `Cor do traço: ${this.colorCfg(APP.pdfHighlightColor).label}`,
        swatch: this.colorCfg(APP.pdfHighlightColor).swatch
      },
      {
        id: "text",
        label: "Marcação (Texto)",
        active: APP.pdfMarkTool === "text",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 11l-6 6v3h9l3-3"/><path stroke-linecap="round" stroke-linejoin="round" d="M22 12l-4.6 4.6a2 2 0 01-2.8 0l-5.2-5.2a2 2 0 010-2.8L14 4"/>`
      },
      {
        id: "undo",
        label: this.canUndoErase() ? "Desfazer a borracha" : "Desfazer traço",
        disabled: !hasStrokes,
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4"/>`
      },
      {
        id: "exit",
        label: "Sair da marcação",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/><path stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" d="M4 4l16 16"/>`
      }
    ];
    return rootList;
  },

  handleContextMenuItemClick(itemId) {
    if (Date.now() < this.menuHoldUntil) return; // o soltar do dedo depois de trocar a opção do espaço
    if (this.onColorItem(itemId)) return;
    if (itemId === "hub") {
      if (this.contextMenuPage !== "main") this.leaveMenuPage();
      else this.closePdfContextMenu();
      return;
    }
    if (itemId === "page:shapes") {
      this.activeShape = this.activeShape || "rect";
      this.setMarkTool("draw");
      return this.goToMenuPage("shapes");
    }
    if (itemId && itemId.startsWith("shape_")) {
      this.activeShape = itemId.slice(6);
      this.setMarkTool("draw");
      this.closePdfContextMenu();
      return;
    }
    if (itemId === "page:draw") {
      this.activeShape = null;
      if (APP.pdfMarkTool !== "laser") this.setMarkTool("draw"); // o laser também mora aqui: abrir o submenu não o desliga
      return this.goToMenuPage("draw");
    }
    if (itemId?.startsWith("page:")) return this.goToMenuPage(itemId.slice(5));
    if (itemId === "area") return this.onAreaItem();
    if (itemId?.startsWith("area_")) return this.onAreaMenuItem(itemId);
    if (itemId === "erase") {
      this.setMarkTool("erase");
      this.closePdfContextMenu();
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
      this.activeShape = null;
      if (APP.pdfMarkTool !== "draw") this.setMarkTool("draw");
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

    if (this.contextMenuPage === "areas") this.previewArea(hoverId);
    menu.querySelectorAll(".pdf-radial-item").forEach(btn => {
      btn.setAttribute("data-hovered", btn.dataset.itemId === hoverId ? "true" : "false");
    });
    const hubBtn = menu.querySelector(".pdf-radial-hub-btn");
    if (hubBtn) {
      hubBtn.setAttribute("data-hovered", hoverId === "hub" ? "true" : "false");
    }
    menu.querySelector("[data-hub-action]")?.setAttribute("data-hovered", String(menu.querySelector("[data-hub-action]").dataset.hubAction === hoverId));

    const cap = menu.querySelector(".pdf-radial-caption");
    if (cap) {
      let text = "";
      if (hoverId === "hub") {
        text = this.contextMenuPage !== "main" ? "Voltar" : "Fechar menu";
      } else if (hoverId) {
        const match = this.getContextMenuItems().find(i => i.id === hoverId);
        text = match ? this.menuItemLabel(match) : hoverId.startsWith("page:") ? this.menuPageLabel(hoverId.slice(5)) : "";
      }
      cap.textContent = text;
      cap.setAttribute("data-visible", text ? "true" : "false");
    }
  },

  handleContextMenuMouseMove(e) {
    if (!this.contextMenuCenter || this.colorPress?.live || ColorPicker.isOpen) return; // arrastando uma cor ou escolhendo outra, a roda fica
    const dx = e.clientX - this.contextMenuCenter.x;
    const dy = e.clientY - this.contextMenuCenter.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 165) {
      this.closePdfContextMenu();
      return;
    }

    let nextHover = null;
    if (dist < 46) {
      nextHover = e.target.closest?.("#pdf-context-menu [data-hub-action]")?.dataset.hubAction || "hub";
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
    const isSub = this.contextMenuPage !== "main";
    const nextId = this.nextMenuPage(this.contextMenuPage), nextPage = nextId && this.getContextMenuItems(nextId).length ? { id: `page:${nextId}`, title: escapeHtml(this.menuPageLabel(nextId)) } : null;
    const hubIcon = isSub
      ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
      : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;

    const itemsHtml = items.map(it => {
      const rx = +(Math.cos(it.angle) * radius).toFixed(2);
      const ry = +(Math.sin(it.angle) * radius).toFixed(2);
      const rxh = +(Math.cos(it.angle) * (radius + hoverShift)).toFixed(2);
      const ryh = +(Math.sin(it.angle) * (radius + hoverShift)).toFixed(2);
      const inner = it.thumb !== undefined ? `<span class="pdf-area-thumb" data-area-thumb="${it.thumb}"></span><span class="pdf-area-erase" aria-hidden="true"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>` : it.customIconHtml ? it.customIconHtml : it.swatch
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
          title="${escapeHtml(this.menuItemLabel(it))}" aria-label="${escapeHtml(this.menuItemLabel(it))}"
          style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px;"
          class="pdf-radial-item${this.menuFlip === it.id ? " is-flipping" : ""}">
          ${inner}
        </button>
      `;
    }).join("");

    menu.innerHTML = `
      <div class="pdf-radial-ring" onclick="if(PDFViewer.contextMenuHoverId && PDFViewer.contextMenuHoverId !== 'hub') PDFViewer.handleContextMenuItemClick(PDFViewer.contextMenuHoverId);"></div>
      ${itemsHtml}
      ${this.menuDotsHtml(items)}
      <div class="pdf-radial-hub" style="${nextPage ? "gap:6px;" : ""}">
        <button type="button" class="pdf-radial-hub-btn" data-hovered="${this.contextMenuHoverId === 'hub' ? 'true' : 'false'}"
          style="${nextPage ? "width:34px; height:34px;" : ""}"
          onmouseenter="PDFViewer.updateContextMenuHoverUI('hub')"
          onclick="event.stopPropagation(); PDFViewer.handleContextMenuItemClick('hub')"
          title="${isSub ? 'Voltar' : 'Fechar menu'}" aria-label="${isSub ? 'Voltar' : 'Fechar menu'}">
          ${hubIcon}
        </button>
        ${nextPage ? `<button type="button" class="pdf-radial-hub-btn" data-hub-action="${escapeHtml(nextPage.id)}" data-hovered="false" style="width:34px; height:34px;"
          onmouseenter="PDFViewer.updateContextMenuHoverUI(this.dataset.hubAction)"
          onclick="event.stopPropagation(); PDFViewer.handleContextMenuItemClick(this.dataset.hubAction)"
          title="${nextPage.title}" aria-label="${nextPage.title}">
          <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
        </button>` : ""}
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>
    `;
    if (this.contextMenuPage === "areas") this.paintAreaMenu(menu);
    if (this.contextMenuHoverId) {
      this.updateContextMenuHoverUI(this.contextMenuHoverId);
    }
  }
});
