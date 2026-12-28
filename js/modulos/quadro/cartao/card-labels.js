/* As etiquetas na janela do cartão: escolher, criar e excluir. */
Object.assign(KanbanBoard, {
  openNewLabelColorPicker(ev) {
    ColorPicker.open({
      title: "Cor da etiqueta",
      initialHex: this.newLabelColor || "#6366f1",
      anchorEl: ev?.currentTarget || null,
      onApply: (hex) => {
        this.newLabelColor = hex;
        this.syncNewLabelColorBtn();
      }
    });
  },

  syncNewLabelColorBtn() {
    const btn = document.getElementById("kanban-new-label-color-btn");
    if (!btn) return;
    const hex = this.isHexColor(this.newLabelColor) ? this.newLabelColor : "#6366f1";
    btn.style.background = `linear-gradient(${hex},${hex}) padding-box, conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box`;
    btn.style.color = "#ffffff";
  },

  toggleNewLabelComposer() {
    this.newLabelOpen = !this.newLabelOpen;
    this.syncNewLabelComposerUI();
    if (this.newLabelOpen) {
      requestAnimationFrame(() => {
        document.getElementById("kanban-new-label-name")?.focus();
      });
    }
  },

  syncNewLabelComposerUI() {
    const wrap = document.getElementById("kanban-new-label-wrap");
    const btn = document.getElementById("kanban-new-label-toggle");
    if (wrap) wrap.classList.toggle("is-collapsed", !this.newLabelOpen);
    if (btn) {
      btn.classList.toggle("is-expanded", this.newLabelOpen);
      btn.setAttribute("aria-expanded", this.newLabelOpen ? "true" : "false");
    }
  },

  renderModalLabelsPicker() {
    const host = document.getElementById("kanban-card-labels-picker");
    if (!host || !this.kanban) return;
    const labels = this.kanban.labels || [];
    if (!labels.length) {
      host.innerHTML = `<span class="text-xs text-slate-400">Nenhuma etiqueta criada ainda.</span>`;
      return;
    }
    host.innerHTML = labels.map(l => {
      const active = this.modalLabelIds.has(l.id);
      const la = this.labelColorAttrs(l.color || "indigo");
      return `
        <div class="inline-flex items-center rounded-xl overflow-hidden border ${active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 dark:border-slate-700"}">
          <button type="button" onclick="KanbanBoard.toggleModalLabel('${escapeHtml(l.id)}')"
            class="px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 ${la.cls}"${la.style ? ` style="${la.style}"` : ""}>
            <span>${escapeHtml(l.name)}</span>
            ${active ? `<span>✓</span>` : ""}
          </button>
          <button type="button" onclick="KanbanBoard.deleteBoardLabel('${escapeHtml(l.id)}')"
            title="Remover etiqueta do quadro" aria-label="Remover etiqueta ${escapeHtml(l.name)}"
            class="px-1.5 py-1 text-[11px] bg-white dark:bg-slate-900 text-slate-400 hover:text-rose-600 transition">×</button>
        </div>
      `;
    }).join("");
  },

  toggleModalLabel(labelId) {
    if (this.modalLabelIds.has(labelId)) this.modalLabelIds.delete(labelId);
    else this.modalLabelIds.add(labelId);
    this.renderModalLabelsPicker();
  },

  createBoardLabel() {
    const nameEl = document.getElementById("kanban-new-label-name");
    const name = (nameEl?.value || "").trim();
    if (!name) {
      showToast("Digite um nome para a etiqueta.", "error");
      nameEl?.focus();
      return;
    }
    const id = this.genId("lbl");
    const color = this.isHexColor(this.newLabelColor) ? this.newLabelColor : "#6366f1";
    this.kanban.labels.push({ id, name, color });
    this.modalLabelIds.add(id);
    if (nameEl) nameEl.value = "";
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.syncFilterMenusUI();
  },

  deleteBoardLabel(labelId) {
    this.kanban.labels = (this.kanban.labels || []).filter(l => l.id !== labelId);
    this.modalLabelIds.delete(labelId);
    if (this.filterLabelId === labelId) this.filterLabelId = "all";
    for (const c of this.kanban.cards) {
      if (Array.isArray(c.labelIds)) {
        c.labelIds = c.labelIds.filter(id => id !== labelId);
      }
    }
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.syncFilterMenusUI();
    this.renderBoardColumns();
  }
});
