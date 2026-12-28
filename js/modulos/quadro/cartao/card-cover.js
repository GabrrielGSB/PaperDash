/* A capa do cartão: as cores, a paleta do projeto e a imagem. */
Object.assign(KanbanBoard, {
  renderModalCoverPicker() {
    const host = document.getElementById("kanban-card-cover-picker");
    if (!host) return;
    const palette = this.kanban?.coverPalette || [];
    const hasCustomHex = !this.modalCoverImage && this.isHexColor(this.modalCoverColor);
    const isNone = !this.modalCoverImage && !this.modalCoverColor;
    const safeThumbUrl = this.modalCoverImage ? String(this.modalCoverImage).replace(/"/g, "&quot;") : "";

    host.innerHTML = [
      `<button type="button" onclick="KanbanBoard.setModalCover('')" title="Sem capa" aria-label="Sem capa"
        class="kanban-cover-btn is-none${isNone ? " is-active" : ""}">×</button>`,
      ...palette.map(c => {
        const armed = this.coverDeleteArmedId === c.id;
        const active = !this.modalCoverImage && this.modalCoverColor === c.id;
        return `<div class="kanban-cover-swatch-wrap${armed ? " is-armed" : ""}" data-swatch-id="${escapeHtml(c.id)}">
          <button type="button"
            onclick="KanbanBoard.onCoverSwatchClick('${escapeHtml(c.id)}')"
            onpointerdown="KanbanBoard.onCoverSwatchDown(event, '${escapeHtml(c.id)}')"
            onpointerup="KanbanBoard.cancelCoverPress()"
            onpointercancel="KanbanBoard.cancelCoverPress()"
            onpointerleave="KanbanBoard.cancelCoverPress()"
            oncontextmenu="event.preventDefault()"
            title="${escapeHtml(c.label)} (segure para apagar)"
            aria-label="${escapeHtml(c.label)}"
            style="background-color:${escapeHtml(c.hex)};border-color:${escapeHtml(c.hex)};"
            class="kanban-cover-btn${active ? " is-active" : ""}"></button>
          <button type="button" class="kanban-cover-delete"
            onclick="event.stopPropagation(); KanbanBoard.deleteCoverPaletteColor('${escapeHtml(c.id)}')"
            title="Apagar cor" aria-label="Apagar cor ${escapeHtml(c.label)}">
            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>`;
      }),
      `<button type="button" onclick="KanbanBoard.openCoverCustomColorPicker(event)"
        title="Cor personalizada" aria-label="Cor personalizada"
        ${hasCustomHex ? `style="background:linear-gradient(${escapeHtml(this.modalCoverColor)},${escapeHtml(this.modalCoverColor)}) padding-box, conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box;"` : ""}
        class="kanban-cover-btn is-custom${hasCustomHex ? " is-active" : ""}">
        <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
      </button>`,
      `<input type="file" accept="image/*"
        aria-label="Escolher imagem de capa" title="Imagem de capa (ou cole/arraste uma imagem)"
        onchange="KanbanBoard.onCoverFileChange(this)"
        ${this.modalCoverImage ? `style="background-image:url(&quot;${safeThumbUrl}&quot;)"` : ""}
        class="kanban-cover-file-input${this.modalCoverImage ? " has-image is-active" : ""}" />`,
      this.modalCoverImage
        ? `<button type="button" onclick="KanbanBoard.removeModalCoverImage()" class="kanban-cover-remove">Remover imagem</button>`
        : ""
    ].join("");
  },

  setModalCover(colorVal) {
    this.disarmCoverDelete();
    this.modalCoverColor = colorVal || "";
    this.modalCoverImage = "";
    this.renderModalCoverPicker();
  },

  removeModalCoverImage() {
    this.modalCoverImage = "";
    this.renderModalCoverPicker();
  },

  onCoverSwatchDown(ev, colorId) {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    this.cancelCoverPress();
    this._coverPressTimer = setTimeout(() => {
      this._coverPressTimer = null;
      this._coverSuppressClickUntil = Date.now() + 450;
      this.coverDeleteArmedId = colorId;
      this.renderModalCoverPicker();
    }, 500);
  },

  cancelCoverPress() {
    if (this._coverPressTimer) {
      clearTimeout(this._coverPressTimer);
      this._coverPressTimer = null;
    }
  },

  onCoverSwatchClick(colorId) {
    if (Date.now() < this._coverSuppressClickUntil) return;
    if (this.coverDeleteArmedId) {
      this.disarmCoverDelete();
      return;
    }
    this.setModalCover(colorId);
  },

  disarmCoverDelete() {
    if (!this.coverDeleteArmedId) return;
    this.coverDeleteArmedId = null;
    document.querySelectorAll(".kanban-cover-swatch-wrap.is-armed").forEach(el => {
      el.classList.remove("is-armed");
    });
  },

  deleteCoverPaletteColor(colorId) {
    const wrap = document.querySelector(`.kanban-cover-swatch-wrap[data-swatch-id="${colorId}"]`);
    const finishDelete = () => {
      this.kanban.coverPalette = (this.kanban.coverPalette || []).filter(c => c.id !== colorId);
      if (this.modalCoverColor === colorId) this.modalCoverColor = "";
      (this.kanban.cards || []).forEach(c => {
        if (c.coverColor === colorId) c.coverColor = "";
      });
      this.coverDeleteArmedId = null;
      this.scheduleSave();
      this.renderModalCoverPicker();
      this.renderBoardColumns();
    };
    if (wrap) {
      wrap.classList.add("is-deleting");
      wrap.style.transition = "transform .18s ease, opacity .18s ease, width .18s ease";
      wrap.style.transform = "scale(0.15)";
      wrap.style.opacity = "0";
      setTimeout(finishDelete, 190);
    } else {
      finishDelete();
    }
  },

  onCoverFileChange(input) {
    const file = input?.files?.[0];
    if (file) this.handleCoverImageFile(file);
    if (input) input.value = "";
  },

  handleCoverImageFile(file) {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      if (typeof showToast === "function") showToast("Selecione um arquivo de imagem válido.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      if (typeof showToast === "function") showToast("Não foi possível ler a imagem.", "error");
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        if (typeof showToast === "function") showToast("Formato de imagem não suportado.", "error");
      };
      img.onload = () => {
        const maxSide = 1200;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * maxSide) / w));
            w = maxSide;
          } else {
            w = Math.max(1, Math.round((w * maxSide) / h));
            h = maxSide;
          }
        }
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          this.modalCoverImage = dataUrl;
          this.modalCoverColor = "";
          this.renderModalCoverPicker();
        } catch (_) {
          this.modalCoverImage = String(reader.result || "");
          this.modalCoverColor = "";
          this.renderModalCoverPicker();
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  },

  /* -------------------- SELETOR DE COR COMPARTILHADO (CAPA E ETIQUETA) -------------------- */
  openCoverCustomColorPicker(ev) {
    this.disarmCoverDelete();
    const initial = this.isHexColor(this.modalCoverColor) ? this.modalCoverColor : "#6366f1";
    ColorPicker.open({
      title: "Cor da capa",
      initialHex: initial,
      anchorEl: ev?.currentTarget || null,
      onApply: (hex) => {
        this.modalCoverColor = hex;
        this.modalCoverImage = "";
        this.renderModalCoverPicker();
      }
    });
  }
});
