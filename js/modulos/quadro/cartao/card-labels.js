/* As etiquetas na janela do cartão: escolher, criar, excluir, recolher e usar as dos outros quadros do documento. */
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
    if (this.newLabelOpen) this.openLabelBoard(null);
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

  /* -------------------- O GRUPO E OS OUTROS QUADROS -------------------- */
  /* Cada quadro tem as próprias etiquetas. A de outro quadro do documento é copiada para este ao salvar o cartão, com
     from: { board, label }, a origem (o id do quadro sem o documento na frente, para valer depois de mudar de dono).
     Assim o quadro continua completo sozinho: filtros, exportação e backup não dependem do outro. */
  resetModalLabels(card) {
    this.modalLabelIds = new Set(Array.isArray(card.labelIds) ? card.labelIds : []);
    this.labelsCollapsed = true;
    this.shownLabelIds = new Set(this.modalLabelIds);
    this.borrowedLabels = []; // escolhidas de outro quadro, ainda não salvas
    this.otherLabelBoards = [];
    this.openLabelBoardId = null;
    this.prepareLabelsSection();
    this.renderLabelBoards();
    this.syncOtherLabelsPanel();
    this.loadOtherLabelBoards();
  },

  // Os botões e o painel que completam a seção Etiquetas do index.html
  prepareLabelsSection() {
    const picker = document.getElementById("kanban-card-labels-picker");
    if (!picker || document.getElementById("kb-lbl-collapse-btn")) return;
    document.getElementById("kanban-new-label-toggle").insertAdjacentHTML("beforebegin", `
      <button id="kb-lbl-collapse-btn" type="button" aria-controls="kanban-card-labels-picker" class="nav-icon-3d header-action-3d kb-win-icon-btn is-xs">
        <svg class="w-3.5 h-3.5 transition-transform duration-150" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>`);
    document.getElementById("kanban-new-label-wrap").insertAdjacentHTML("afterend", `
      <div id="kb-lbl-other" class="kanban-new-label-wrap is-collapsed">
        <div class="kanban-new-label-inner"><div id="kb-lbl-other-content"></div></div>
      </div>`);
    document.getElementById("kb-lbl-collapse-btn").addEventListener("click", () => this.toggleLabelsCollapsed());
    picker.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-label-id]");
      if (!btn) return;
      if (btn.dataset.labelAction === "delete") this.deleteBoardLabel(btn.dataset.labelId);
      else this.toggleModalLabel(btn.dataset.labelId);
    });
    document.getElementById("kb-lbl-other").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-label-id]");
      if (btn) this.toggleOtherLabel(this.openLabelBoardId, btn.dataset.labelId);
    });
  },

  labelBoardKey(kanbanId) {
    return String(kanbanId).slice(KanbanIndex.base().length);
  },

  // Só com as etiquetas de fábrica dos quadros antigos, sem nenhuma criada, não conta
  hasOwnLabels(labels) {
    return labels.some(l => !this.OLD_DEFAULT_LABELS.some(d => d.id === l.id && d.name === l.name && d.color === l.color));
  },

  // O banco só é lido uma vez por quadro: fora do que está aberto, toda mudança passa pela memória
  async readBoardLabels(id) {
    this._labelsOfBoard ||= new Map();
    if (APP.kanbanMemory[id] || !this._labelsOfBoard.has(id)) {
      let labels;
      try {
        labels = (await KanbanIndex.record(id))?.labels;
      } catch (_) {
        return []; // sem guardar: da próxima vez, lê de novo
      }
      this._labelsOfBoard.set(id, (Array.isArray(labels) ? labels : []).filter(l => l?.id && l.name));
    }
    return this._labelsOfBoard.get(id);
  },

  async loadOtherLabelBoards() {
    const token = (this._labelBoardsLoad = {});
    const boardId = this.kanban.kanban_id;
    const files = KanbanIndex.read().files.filter(f => f.id !== boardId);
    const boards = await Promise.all(files.map(async f => ({ id: this.labelBoardKey(f.id), name: f.name, all: await this.readBoardLabels(f.id) })));
    // Abriu outro cartão, ou trocou de quadro, enquanto lia
    if (this._labelBoardsLoad !== token || this.kanban?.kanban_id !== boardId) return;
    // O que um quadro pegou de outro aparece só no dono
    const known = [...boards, { id: this.labelBoardKey(boardId), all: this.kanban.labels }];
    this.otherLabelBoards = boards.map(b => ({ ...b, labels: b.all.filter(l => !this.labelSource(l, known)) }));
    this.renderLabelBoards();
    this.renderModalLabelsPicker();
  },

  labelSource(label, boards = this.otherLabelBoards) {
    return (label.from && boards.find(b => b.id === label.from.board)?.all.some(l => l.id === label.from.label)) || false;
  },

  modalLabels() {
    return [...(this.kanban.labels || []), ...this.borrowedLabels];
  },

  // A etiqueta deste quadro que corresponde à de outro: a cópia dela ou uma de mesmo nome e cor
  localLabelFor(boardId, label) {
    const labels = this.modalLabels(), name = String(label.name).trim().toLowerCase();
    return labels.find(l => l.from?.board === boardId && l.from.label === label.id)
      || labels.find(l => String(l.name).trim().toLowerCase() === name && l.color === label.color) || null;
  },

  // Recolhido: só as marcadas, e a desmarcada continua à vista até recolher de novo. A de outro quadro só aparece se usada no cartão
  visibleModalLabels() {
    const inUse = (l) => this.modalLabelIds.has(l.id) || this.shownLabelIds.has(l.id);
    return this.modalLabels().filter(l => inUse(l) || (!this.labelsCollapsed && !this.labelSource(l)));
  },

  labelButtonHTML(label, active, canDelete) {
    const la = this.labelColorAttrs(label.color || "indigo");
    const id = escapeHtml(label.id), name = escapeHtml(label.name);
    return `
      <div class="kb-lbl inline-flex rounded-xl overflow-hidden border ${active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 dark:border-slate-700"}" data-label-box="${id}">
        <button type="button" data-label-id="${id}" data-label-action="toggle" aria-pressed="${active}"
          class="px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 ${escapeHtml(la.cls)}"${la.style ? ` style="${la.style}"` : ""}>
          <span class="kb-lbl-name">${name}</span>
          ${active ? `<span aria-hidden="true">✓</span>` : ""}
        </button>
        ${canDelete ? `<button type="button" data-label-id="${id}" data-label-action="delete"
          title="Remover etiqueta do quadro" aria-label="Remover etiqueta ${name}"
          class="px-1.5 py-1 text-[11px] bg-white dark:bg-slate-900 text-slate-400 hover:text-rose-600 transition">×</button>` : ""}
      </div>`;
  },

  // Redesenhar troca os botões: o foco do teclado volta para o mesmo
  redrawLabels(host, html) {
    const old = host.contains(document.activeElement) ? document.activeElement.dataset : null;
    host.innerHTML = html;
    if (old?.labelId) [...host.querySelectorAll("[data-label-id]")].find(b => b.dataset.labelId === old.labelId && b.dataset.labelAction === old.labelAction)?.focus();
  },

  // Desenha e leva a altura de antes até a nova; o que não estava à vista surge
  morphLabels(host, draw, allNew = false) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = host.offsetHeight, boxes = () => [...host.querySelectorAll("[data-label-box]")];
    const known = new Set(allNew ? [] : boxes().map(b => b.dataset.labelBox));
    host._labelsMotion?.cancel();
    draw();
    if (reduced) return;
    const after = host.offsetHeight;
    if (before !== after) {
      host._labelsMotion = host.animate([{ height: `${before}px`, overflow: "hidden" }, { height: `${after}px`, overflow: "hidden" }], { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
    boxes().filter(b => !known.has(b.dataset.labelBox)).forEach(b => b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }));
  },

  renderModalLabelsPicker() {
    const host = document.getElementById("kanban-card-labels-picker");
    if (!host || !this.kanban) return;
    const visible = this.visibleModalLabels();
    const any = this.modalLabels().some(l => !this.labelSource(l)) || visible.length > 0;
    const note = (text) => `<span class="text-xs text-slate-500 dark:text-slate-400">${text}</span>`;
    this.redrawLabels(host, visible.length
      ? visible.map(l => this.labelButtonHTML(l, this.modalLabelIds.has(l.id), !this.labelsCollapsed && !this.labelSource(l))).join("")
      : note(any ? "Nenhuma marcada neste cartão." : "Nenhuma etiqueta criada ainda."));

    const btn = document.getElementById("kb-lbl-collapse-btn");
    if (!btn) return;
    const title = this.labelsCollapsed ? "Mostrar todas as etiquetas" : "Recolher etiquetas";
    btn.classList.toggle("hidden", !any);
    btn.setAttribute("aria-expanded", String(!this.labelsCollapsed));
    btn.setAttribute("aria-label", title);
    btn.title = title;
  },

  toggleLabelsCollapsed() {
    this.labelsCollapsed = !this.labelsCollapsed;
    if (this.labelsCollapsed) {
      this.shownLabelIds = new Set(this.modalLabelIds);
      this.newLabelOpen = false;
      this.syncNewLabelComposerUI();
      this.openLabelBoard(null);
    }
    const host = document.getElementById("kanban-card-labels-picker");
    if (host) this.morphLabels(host, () => this.renderModalLabelsPicker());
  },

  // A faixa com os quadros que têm etiquetas. Sem nenhum, ela não existe
  renderLabelBoards() {
    const head = document.getElementById("kanban-new-label-toggle")?.parentElement;
    if (!head) return;
    const boards = this.otherLabelBoards.filter(b => this.hasOwnLabels(b.labels));
    let strip = document.getElementById("kb-lbl-boards");
    if (!boards.length) {
      strip?.remove();
      return;
    }
    if (!strip) {
      strip = document.createElement("div");
      strip.id = "kb-lbl-boards";
      strip.className = "kb-lbl-boards";
      strip.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-label-board]");
        if (btn) this.openLabelBoard(btn.dataset.labelBoard === this.openLabelBoardId ? null : btn.dataset.labelBoard);
      });
      // A roda anda na faixa só enquanto há para onde; no fim, rola a janela
      strip.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        const end = strip.scrollWidth - strip.clientWidth;
        if (e.deltaY > 0 ? strip.scrollLeft >= end - 1 : strip.scrollLeft <= 0) return;
        e.preventDefault();
        strip.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      }, { passive: false });
      head.appendChild(strip);
    }
    const left = strip.scrollLeft;
    strip.innerHTML = boards.map(b => `
      <button type="button" data-label-board="${escapeHtml(b.id)}" aria-controls="kb-lbl-other" title="${escapeHtml(b.name)}" aria-label="Etiquetas do quadro ${escapeHtml(b.name)}"
        class="nav-icon-3d header-action-3d kb-win-btn is-sm kb-lbl-board"><span>${escapeHtml(b.name)}</span></button>`).join("");
    strip.scrollLeft = left;
    this.syncLabelBoardButtons();
  },

  syncLabelBoardButtons() {
    document.getElementById("kb-lbl-boards")?.querySelectorAll("[data-label-board]").forEach(btn => {
      const open = btn.dataset.labelBoard === this.openLabelBoardId;
      btn.dataset.active = String(open);
      btn.setAttribute("aria-expanded", String(open));
    });
  },

  // Um painel por vez: abrir um quadro fecha o "+". Nulo fecha
  openLabelBoard(boardId) {
    if (boardId === this.openLabelBoardId) return;
    const wasOpen = this.openLabelBoardId !== null;
    this.openLabelBoardId = boardId;
    if (boardId !== null && this.newLabelOpen) {
      this.newLabelOpen = false;
      this.syncNewLabelComposerUI();
    }
    const content = document.getElementById("kb-lbl-other-content");
    if (content && wasOpen && boardId !== null) {
      this.morphLabels(content, () => this.syncOtherLabelsPanel(), true);
    } else this.syncOtherLabelsPanel();
    this.syncLabelBoardButtons();
  },

  syncOtherLabelsPanel() {
    const panel = document.getElementById("kb-lbl-other"), content = document.getElementById("kb-lbl-other-content");
    if (!panel || !content) return;
    const board = this.otherLabelBoards.find(b => b.id === this.openLabelBoardId);
    panel.classList.toggle("is-collapsed", !board);
    clearTimeout(this._emptyLabelsPanel);
    if (!board) {
      // Só depois de a animação de fechar acabar
      this._emptyLabelsPanel = setTimeout(() => { content.innerHTML = ""; }, 340);
      return;
    }
    this.redrawLabels(content, `
      <div class="kb-lbl-other-box">
        <div class="kb-lbl-name text-xs font-semibold text-slate-500 dark:text-slate-400">Etiquetas de ${escapeHtml(board.name)}</div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${board.labels.map(l => this.labelButtonHTML(l, this.modalLabelIds.has(this.localLabelFor(board.id, l)?.id), false)).join("")}
        </div>
      </div>`);
  },

  toggleOtherLabel(boardId, labelId) {
    const label = this.otherLabelBoards.find(b => b.id === boardId)?.labels.find(l => l.id === labelId);
    if (!label) return;
    let mine = this.localLabelFor(boardId, label);
    if (!mine) {
      mine = { id: this.genId("lbl"), name: label.name, color: label.color, from: { board: boardId, label: label.id } };
      this.borrowedLabels.push(mine);
    }
    this.toggleModalLabel(mine.id);
  },

  toggleModalLabel(labelId) {
    if (this.modalLabelIds.has(labelId)) this.modalLabelIds.delete(labelId);
    else this.modalLabelIds.add(labelId);
    this.shownLabelIds.add(labelId);
    this.renderModalLabelsPicker();
    if (this.openLabelBoardId !== null) this.syncOtherLabelsPanel();
  },

  // Ao salvar o cartão: as de outro quadro que ele usa entram neste, e a cópia que ninguém mais usa sai
  saveModalLabels(card) {
    this.kanban.labels.push(...this.borrowedLabels.filter(l => this.modalLabelIds.has(l.id)));
    this.borrowedLabels = [];
    const valid = new Set(this.kanban.labels.map(l => l.id)), before = new Set(card.labelIds || []);
    card.labelIds = [...this.modalLabelIds].filter(id => valid.has(id));
    const dropped = this.kanban.labels.filter(l => before.has(l.id) && !card.labelIds.includes(l.id) && this.labelSource(l));
    if (dropped.length) {
      // Os arquivados e os excluídos que o Ctrl+Z devolve também contam
      const used = new Set(this.kanban.cards.flatMap(c => c.labelIds || []));
      const kept = JSON.stringify([this.kanban.archived, this._deletions, this.kanban.automations]);
      const gone = new Set(dropped.map(l => l.id).filter(id => !used.has(id) && !kept.includes(JSON.stringify(id))));
      this.kanban.labels = this.kanban.labels.filter(l => !gone.has(l.id));
      if (gone.has(this.filterLabelId)) this.filterLabelId = "all";
    }
    this.syncFilterMenusUI();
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
    this.shownLabelIds.add(id);
    if (nameEl) nameEl.value = "";
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.syncFilterMenusUI();
  },

  deleteBoardLabel(labelId) {
    this.kanban.labels = (this.kanban.labels || []).filter(l => l.id !== labelId);
    this.modalLabelIds.delete(labelId);
    this.shownLabelIds.delete(labelId);
    if (this.filterLabelId === labelId) this.filterLabelId = "all";
    for (const c of [...this.kanban.cards, ...this.kanban.archived.flatMap(a => a.cards)]) {
      if (Array.isArray(c.labelIds)) {
        c.labelIds = c.labelIds.filter(id => id !== labelId);
      }
    }
    this.dropAutomationLabel?.(labelId);
    this.scheduleSave();
    this.renderModalLabelsPicker();
    if (this.openLabelBoardId !== null) this.syncOtherLabelsPanel();
    this.syncFilterMenusUI();
    this.renderBoardColumns();
  }
});
