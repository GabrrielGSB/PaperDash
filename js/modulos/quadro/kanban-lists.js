/* As listas: criar, renomear, mover, limpar e excluir. */
Object.assign(KanbanBoard, {
  /* -------------------- LISTAS: CRIAR, RENOMEAR, MOVER, EXCLUIR -------------------- */
  openNewListComposer() {
    this.addingListOpen = true;
    this.addingCardListId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById("kanban-new-list-input");
      inp?.focus();
      inp?.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
    });
  },

  onNewListKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.submitNewList();
    } else if (e.key === "Escape") {
      this.cancelNewList();
    }
  },

  submitNewList() {
    const inp = document.getElementById("kanban-new-list-input");
    const title = (inp?.value || "").trim();
    if (!title) {
      showToast("Digite um nome para a lista.", "error");
      inp?.focus();
      return;
    }
    this.kanban.lists.push({ id: this.genId("lst"), title, collapsed: false });
    this.addingListOpen = false;
    this.scheduleSave();
    this.renderBoardColumns();
  },

  cancelNewList() {
    this.addingListOpen = false;
    this.renderBoardColumns();
  },

  beginEditListTitle(listId) {
    this.editingListTitleId = listId;
    this.kanban.lists.filter(l => l.id === listId).forEach(l => this.setListMinimized(l, false));
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById(`kanban-list-title-input-${listId}`);
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  },

  onListTitleKeyDown(e, listId) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.commitListTitle(listId, e.target.value);
    } else if (e.key === "Escape") {
      this.editingListTitleId = null;
      this.renderBoardColumns();
    }
  },

  commitListTitle(listId, rawTitle) {
    if (this.editingListTitleId !== listId) return;
    this.editingListTitleId = null;
    const title = (rawTitle || "").trim();
    const list = this.kanban.lists.find(l => l.id === listId);
    if (list && title && list.title !== title) {
      list.title = title;
      this.scheduleSave();
    }
    this.renderBoardColumns();
  },

  // Um grupo recolhido conta como uma lista só: a lista passa por cima dele inteiro
  listUnits() {
    return this.listBlocks().flatMap(b => (b.collapsed ? [b.lists] : b.lists.map(l => [l])));
  },

  canMoveList(listId, delta) {
    const units = this.listUnits();
    return !!units[units.findIndex(u => u.some(l => l.id === listId)) + delta];
  },

  moveList(listId, delta) {
    const units = this.listUnits();
    const idx = units.findIndex(u => u.some(l => l.id === listId));
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= units.length) return;
    const [moved] = units.splice(idx, 1);
    units.splice(target, 0, moved);
    this.kanban.lists = units.flat();
    this.tidyListGroups();
    this.commitListChange();
  },

  promptClearList(listId) {
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = `Remover todos os cartões da lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Cartões da lista removidos.", "info");
      };
      openModal("confirm-modal");
    }
  },

  promptDeleteList(listId) {
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const count = this.getListCards(listId, false).length;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = count
        ? `Excluir a lista "${list.title}" e seus ${count} cartão(ões)?`
        : `Excluir a lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.lists = this.kanban.lists.filter(l => l.id !== listId);
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.selectedListIds.delete(listId);
        this.tidyListGroups();
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Lista excluída.", "info");
      };
      openModal("confirm-modal");
    }
  }
});
