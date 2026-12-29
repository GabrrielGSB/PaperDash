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
        const cardIds = this.kanban.cards.filter(c => c.listId === listId).map(c => c.id);
        if (cardIds.length) this.rememberDeletion({ cardIds });
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Cartões da lista removidos.", "info");
      };
      this.openDeleteConfirm();
    }
  },

  promptDeleteLists(ids) {
    const lists = this.kanban.lists.filter(l => ids.includes(l.id));
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (!lists.length || !textEl || !btn) return;
    const gone = new Set(lists.map(l => l.id)), one = lists.length === 1;
    const count = this.kanban.cards.filter(c => gone.has(c.listId)).length;
    const names = lists.map(l => `"${l.title}"`).join(", ");
    const cards = count ? ` e ${one ? "seus" : "os"} ${count} ${count === 1 ? "cartão" : "cartões"}${one ? "" : " delas"}` : "";
    textEl.textContent = `Excluir ${one ? "a lista" : `${lists.length} listas:`} ${names}${cards}?`;
    btn.onclick = () => {
      closeModal("confirm-modal");
      this.rememberDeletion({ listIds: [...gone] });
      this.kanban.lists = this.kanban.lists.filter(l => !gone.has(l.id));
      this.kanban.cards = this.kanban.cards.filter(c => !gone.has(c.listId));
      this.selectedListIds = new Set([...this.selectedListIds].filter(id => !gone.has(id)));
      if (gone.has(this.addingCardListId)) this.addingCardListId = null;
      this.tidyListGroups();
      this.scheduleSave();
      this.renderWorkspace();
      showToast(one ? "Lista excluída." : `${lists.length} listas excluídas.`, "info");
    };
    this.openDeleteConfirm();
  },

  // Delete pede para excluir o que está selecionado: cartões ou listas
  onDeleteKey(e) {
    if (e.key !== "Delete" || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (!(this.selectedCardIds.size || this.selectedListIds.size) || !this.boardKeyIsOurs(e)) return;
    e.preventDefault();
    this.closeListRadial();
    if (this.selectedCardIds.size) this.promptDeleteCards([...this.selectedCardIds]);
    else this.promptDeleteLists([...this.selectedListIds]);
  }
});
