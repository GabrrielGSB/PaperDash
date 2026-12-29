/* Cartões selecionados: Ctrl e clique, o menu circular do botão direito e excluir ou mover vários de uma vez.
   A seleção é de listas ou de cartões, nunca das duas: o Delete e as setas agem sobre uma coisa só. */
Object.assign(KanbanBoard, {
  selectedCardIds: new Set(),

  CARD_MENU_ICONS: {
    open: '<path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0013.5 3h-8A2.5 2.5 0 003 5.5v8A2.5 2.5 0 005.5 16H8"/>',
    unselect: '<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 3"/><path d="M9 9l6 6M15 9l-6 6"/>'
  },

  selectCards(ids) {
    this.selectedCardIds = new Set(ids);
    if (this.selectedCardIds.size && this.selectedListIds.size) this.selectLists([]);
    document.querySelectorAll("#kanban-board-scroll [data-kanban-card-id]").forEach(el => {
      el.classList.toggle("is-selected", this.selectedCardIds.has(el.dataset.kanbanCardId));
    });
  },

  toggleCardSelected(cardId) {
    const next = new Set(this.selectedCardIds);
    if (!next.delete(cardId)) next.add(cardId);
    this.selectCards(next);
  },

  // Os selecionados que ainda existem, na ordem em que aparecem no quadro
  selectedCards() {
    return this.kanban.lists.flatMap(l => this.getListCards(l.id, false))
      .flatMap(c => [c, ...this.getGroupChildren(c.id)]).filter(c => this.selectedCardIds.has(c.id));
  },

  /* -------------------- MENU CIRCULAR -------------------- */
  openCardRadial(cardId, x, y) {
    if (!this.kanban.cards.some(c => c.id === cardId)) return;
    if (!this.selectedCardIds.has(cardId)) this.selectCards([cardId]);
    const ids = this.selectedCards().map(c => c.id);
    this.openRadial(x, y, () => this.cardMenuActions(ids));
  },

  cardMenuActions(ids) {
    const icons = this.LIST_MENU_ICONS, own = this.CARD_MENU_ICONS, many = ids.length > 1, id = ids[0];
    const actions = [];
    if (!many) {
      const card = this.kanban.cards.find(c => c.id === id);
      actions.push({ id: "abrir", label: "Abrir cartão", icon: own.open, run: () => this.openCardModal(id) });
      actions.push({ id: "renomear", label: "Renomear cartão", icon: icons.rename, run: () => {
        this.startTitleEdit(document.querySelector(`#kanban-board-scroll [data-kanban-card-id="${CSS.escape(id)}"]`), id);
      } });
      actions.push({ id: "duplicar", label: "Duplicar cartão", icon: own.copy, run: () => this.duplicateEditingCard(id) });
      if (card.parentId) actions.push({ id: "desagrupar", label: "Tirar do grupo", icon: icons.leave, run: () => this.takeCardOut(id) });
    }
    if (this.canMoveCardsAside(ids, -1)) actions.push({ id: "esquerda", label: "Mover para a lista à esquerda", icon: icons.left, run: () => this.moveCardsAside(ids, -1) });
    if (this.canMoveCardsAside(ids, 1)) actions.push({ id: "direita", label: "Mover para a lista à direita", icon: icons.right, run: () => this.moveCardsAside(ids, 1) });
    if (many) actions.push({ id: "limpar-selecao", label: "Limpar seleção", icon: own.unselect, run: () => this.selectCards([]) });
    actions.push({ id: "excluir", label: many ? `Excluir ${ids.length} cartões` : "Excluir cartão", icon: icons.trash, run: () => this.promptDeleteCards(ids) });
    return actions;
  },

  // Redesenha e desliza quem mudou de lugar
  commitCardChange() {
    const before = this.canMoveCards() ? this.snapshotCards(this.cardHosts()) : null;
    this.scheduleSave();
    this.renderBoardColumns();
    if (before) this.slideCardsFrom(before, this.cardHosts());
  },

  // Sai do grupo de cartões e fica logo abaixo dele
  takeCardOut(cardId) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card?.parentId) return;
    const at = this.getListCards(card.listId, false).findIndex(c => c.id === card.parentId);
    this.moveCardToPosition(cardId, card.listId, at + 1);
    this.commitCardChange();
  },

  canMoveCardsAside(ids, delta) {
    return this.kanban.cards.filter(c => ids.includes(c.id))
      .every(c => this.kanban.lists[this.kanban.lists.findIndex(l => l.id === c.listId) + delta]);
  },

  // Cada um vai para o fim da lista vizinha da sua. Quem está em um grupo que também vai segue com ele
  moveCardsAside(ids, delta) {
    if (!this.canMoveCardsAside(ids, delta)) return;
    const lists = this.kanban.lists;
    const moves = ids.map(id => this.kanban.cards.find(c => c.id === id)).filter(c => !ids.includes(c.parentId))
      .map(c => [c.id, lists[lists.findIndex(l => l.id === c.listId) + delta]]);
    moves.forEach(([id, list]) => this.moveCardToPosition(id, list.id, Infinity));
    this.commitCardChange();
    const targets = new Set(moves.map(([, list]) => list));
    const where = targets.size === 1 ? `para "${[...targets][0].title}"` : `para as listas à ${delta > 0 ? "direita" : "esquerda"}`;
    showToast(ids.length === 1 ? `Cartão movido ${where}.` : `${ids.length} cartões movidos ${where}.`, "success");
  },

  /* -------------------- EXCLUIR -------------------- */
  promptDeleteCards(ids) {
    const cards = this.kanban.cards.filter(c => ids.includes(c.id));
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (!cards.length || !textEl || !btn) return;
    const gone = new Set(cards.map(c => c.id)), one = cards.length === 1;
    const loose = this.kanban.cards.filter(c => gone.has(c.parentId) && !gone.has(c.id)).length;
    const names = cards.slice(0, 5).map(c => `"${c.title}"`).join(", ") + (cards.length > 5 ? ` e mais ${cards.length - 5}` : "");
    textEl.textContent = (one ? `Tem certeza que deseja excluir o cartão ${names}?` : `Excluir ${cards.length} cartões: ${names}?`)
      + (loose === 1 ? " O cartão agrupado virará um cartão normal." : loose ? ` Os ${loose} cartões agrupados virarão cartões normais.` : "");
    btn.onclick = () => {
      closeModal("confirm-modal");
      this.rememberDeletion({ cardIds: [...gone] });
      this.removeCards(gone);
      this.closeCardWindow();
      this.editingCardId = null;
      this.selectedCardIds = new Set([...this.selectedCardIds].filter(id => !gone.has(id)));
      this.commitCardChange();
      showToast(one ? "Cartão excluído." : `${cards.length} cartões excluídos.`, "info");
    };
    this.openDeleteConfirm();
  },

  // Os agrupados que ficam tomam o lugar do cartão principal excluído
  removeCards(gone) {
    const out = this.kanban.cards.filter(c => gone.has(c.id));
    const tops = [...new Set(out.map(c => c.listId))].map(listId => this.getListCards(listId, false)
      .flatMap(c => (gone.has(c.id) ? this.getGroupChildren(c.id).filter(k => !gone.has(k.id)) : [c])));
    const parents = new Set(out.map(c => c.parentId).filter(id => id && !gone.has(id)));
    this.kanban.cards = this.kanban.cards.filter(c => !gone.has(c.id));
    tops.forEach(list => list.forEach((c, i) => {
      if (c.parentId) Object.assign(c, { parentId: null, groupCollapsed: false });
      c.order = i;
    }));
    parents.forEach(id => this.reindexChildren(id));
  }
});
