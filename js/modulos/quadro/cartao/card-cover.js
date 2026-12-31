/* A capa do cartão: as cores e a imagem. As cores são as cinco iniciais, as que a pessoa criou (kanban.coverPalette) e as
   do conta-gotas; todas se apagam segurando, pelo × no meio. As iniciais apagadas ficam nas preferências (coverHidden). */
Object.assign(KanbanBoard, {
  COVER_DEFAULTS: [["#000000", "Preto"], ["#ffffff", "Branco"], ["#ef4444", "Vermelho"], ["#22c55e", "Verde"], ["#3b82f6", "Azul"]],

  // As cores da faixa, sem repetir. As antigas cores de fábrica saem da lista, mas os cartões continuam com elas
  coverColors() {
    const list = this.COVER_DEFAULTS.filter(([hex]) => !this.coverHidden?.includes(hex)).map(([hex, label]) => ({ hex, label }));
    const seen = new Set(list.map(c => c.hex));
    const add = (hex, label) => {
      if (seen.has(hex)) return;
      seen.add(hex);
      list.push({ hex, label });
    };
    (this.kanban?.coverPalette || [])
      .filter(c => !this.COLOR_DEFS.some(d => d.id === c.id && d.hex === c.hex))
      .forEach(c => add(c.hex.toLowerCase(), c.label));
    ColorPicker.captured().forEach(hex => add(hex, hex));
    return list;
  },

  renderModalCoverPicker() {
    const host = document.getElementById("kanban-card-cover-picker");
    if (!host) return;
    const colors = this.coverColors();
    const current = this.modalCoverImage ? "" : this.getCoverHex(this.modalCoverColor);
    const hasCustomHex = !!current && !colors.some(c => c.hex === current);
    const isNone = !this.modalCoverImage && !this.modalCoverColor;
    const safeThumbUrl = this.modalCoverImage ? String(this.modalCoverImage).replace(/"/g, "&quot;") : "";

    host.innerHTML = [
      `<button type="button" onclick="KanbanBoard.setModalCover('')" title="Sem capa" aria-label="Sem capa"
        class="kanban-cover-btn is-none${isNone ? " is-active" : ""}"></button>`,
      ...colors.map(c => {
        const armed = this.coverDeleteArmedId === c.hex;
        const label = armed ? `Apagar a cor ${c.hex}` : `${c.label} · segure para apagar`;
        return `<span class="kanban-cover-swatch-wrap${armed ? " is-armed" : ""}">
          <button type="button" onclick="KanbanBoard.onCoverSwatchClick('${c.hex}')" oncontextmenu="event.preventDefault()"
            onpointerdown="KanbanBoard.onCoverSwatchDown(event, '${c.hex}')"
            onpointerup="KanbanBoard.cancelCoverPress()"
            onpointercancel="KanbanBoard.cancelCoverPress()"
            onpointerleave="KanbanBoard.cancelCoverPress()"
            onkeydown="KanbanBoard.onCoverSwatchKey(event, '${c.hex}')"
            title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" style="background-color:${c.hex};"
            class="kanban-cover-btn is-color${current === c.hex ? " is-active" : ""}"></button>
        </span>`;
      }),
      `<button type="button" onclick="KanbanBoard.openCoverCustomColorPicker(event)"
        title="Cor personalizada" aria-label="Cor personalizada"
        ${hasCustomHex ? `style="background:linear-gradient(${current},${current}) padding-box, conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box;"` : ""}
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
    this.syncCoverStrip();
  },

  // O conta-gotas no fim de tudo, depois da imagem. As cores dele já estão na lista, desenhadas como as outras
  syncCoverStrip() {
    const host = document.getElementById("kanban-card-cover-picker");
    if (!host) return;
    ColorPicker.strip(host, {
      skip: this.coverColors().map(c => c.hex),
      onApply: (hex) => this.setModalCover(hex)
    })?.style.setProperty("--pd-color-size", "2.25rem"); // o tamanho das outras bolinhas da capa
    const dropper = host.querySelector?.(".pd-color-dropper-round");
    if (dropper) host.appendChild(dropper.parentElement);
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
    if (this.coverDeleteArmedId === colorId) return;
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

  // Armada, a cor mostra o × no meio: clicar nela apaga, e em qualquer outra só desarma
  onCoverSwatchClick(hex) {
    if (Date.now() < this._coverSuppressClickUntil) return;
    if (this.coverDeleteArmedId === hex) return this.deleteCoverColor(hex);
    if (this.coverDeleteArmedId) return this.disarmCoverDelete();
    this.setModalCover(hex);
  },

  onCoverSwatchKey(e, hex) {
    if (e.key !== "Delete") return;
    e.preventDefault();
    e.stopPropagation();
    this.deleteCoverColor(hex);
  },

  disarmCoverDelete() {
    if (!this.coverDeleteArmedId) return;
    this.coverDeleteArmedId = null;
    document.querySelectorAll(".kanban-cover-swatch-wrap.is-armed").forEach(el => {
      el.classList.remove("is-armed");
    });
  },

  // Apaga da lista. Quem já usa a cor continua com ela
  deleteCoverColor(hex) {
    this.coverDeleteArmedId = null;
    const gone = (this.kanban.coverPalette || []).filter(c => c.hex.toLowerCase() === hex && !this.COLOR_DEFS.some(d => d.id === c.id && d.hex === c.hex));
    const ids = new Set(gone.map(c => c.id));
    const cards = [...this.kanban.cards, ...(this.kanban.archived || []).flatMap(a => a.cards)];
    cards.forEach(c => { if (ids.has(c.coverColor)) c.coverColor = hex; });
    if (ids.has(this.modalCoverColor)) this.modalCoverColor = hex;
    this.kanban.coverPalette = (this.kanban.coverPalette || []).filter(c => !ids.has(c.id));
    // Uma inicial apagada não volta sozinha
    if (this.COVER_DEFAULTS.some(([d]) => d === hex) && !this.coverHidden?.includes(hex)) {
      this.coverHidden = [...(this.coverHidden || []), hex];
      this.savePrefs();
    }
    ColorPicker.forget(hex);
    this.scheduleSave();
    this.renderModalCoverPicker();
  },

  // Uma cor criada no "+" passa a fazer parte da lista
  addCoverColor(color) {
    const hex = color.toLowerCase();
    // Criar de novo uma inicial apagada a traz de volta ao lugar dela
    if (this.coverHidden?.includes(hex)) {
      this.coverHidden = this.coverHidden.filter(c => c !== hex);
      this.savePrefs();
    }
    if (!this.coverColors().some(c => c.hex === hex)) {
      this.kanban.coverPalette = [...(this.kanban.coverPalette || []), { id: this.genId("cor"), label: hex, hex }];
      this.scheduleSave();
    }
    this.setModalCover(hex);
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
      onApply: (hex) => this.addCoverColor(hex)
    });
  }
});
