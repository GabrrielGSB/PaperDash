/* O Ctrl+Z do Quadro: devolve as últimas exclusões de listas e cartões, uma por vez.
   Cada item guarda só o que saiu, e não o quadro inteiro: desfazer não perde o que a pessoa mudou depois. Vale enquanto o quadro está aberto. */
Object.assign(KanbanBoard, {
  UNDO_MAX: 10,
  _deletions: [],

  // Chamada antes de excluir. Uma exclusão de várias listas ou de vários cartões conta como uma só
  rememberDeletion({ listIds = [], cardIds = [], archivedId = null }) {
    const { lists, cards, archived } = this.kanban;
    const goneLists = new Set(listIds), goneCards = new Set(cardIds);
    const groupIds = new Set(lists.filter(l => goneLists.has(l.id) && l.groupId).map(l => l.groupId));
    const entry = {
      lists: lists.flatMap((list, index) => (goneLists.has(list.id) ? [{ index, list }] : [])),
      listCards: cards.filter(c => goneLists.has(c.listId)),
      groups: this.kanban.listGroups.filter(g => groupIds.has(g.id)).map(group => ({
        group, members: lists.filter(l => l.groupId === group.id).map(l => ({ id: l.id, collapsed: !!l.groupCollapsed }))
      })),
      cards: cards.filter(c => goneCards.has(c.id)).map(card => ({
        card,
        index: (card.parentId ? this.getGroupChildren(card.parentId) : this.getListCards(card.listId, false)).indexOf(card),
        // Os agrupados que ficam no quadro como cartões soltos
        children: this.getGroupChildren(card.id).filter(c => !goneCards.has(c.id)).map(c => c.id)
      })),
      archived: archived.flatMap((item, index) => (item.list.id === archivedId ? [{ index, item }] : []))
    };
    this.pushUndo(JSON.parse(JSON.stringify(entry)));
  },

  // Exclusões e automações dividem a ordem do Ctrl+Z, mas cada uma tem o seu limite: mover muito não apaga uma exclusão
  pushUndo(entry) {
    this._deletions.push(entry);
    const same = this._deletions.filter(e => !!e.automation === !!entry.automation);
    if (same.length > this.UNDO_MAX) this._deletions.splice(this._deletions.indexOf(same[0]), 1);
  },

  forgetDeletions() {
    this._deletions = [];
  },

  undoDeletion() {
    let message = "";
    const before = this.canMoveCards() ? this.snapshotCards(this.cardHosts()) : null;
    while (!message && this._deletions.length) message = this.bringBack(this._deletions.pop());
    if (!message) {
      showToast("Nenhum estado à retornar.", "info");
      return;
    }
    this.scheduleSave();
    this.renderBoardColumns();
    this.syncArchiveButton();
    if (before) this.slideCardsFrom(before, this.cardHosts());
    showToast(message, "success");
  },

  // Devolve a frase do aviso, ou "" se não há mais onde pôr o que saiu
  bringBack({ automation, lists, listCards, groups, cards, archived }) {
    if (automation) return this.restoreAutomation(automation) ? "Automação desfeita." : "";
    const names = (items, one, many) => (items.length === 1 ? `${one} "${items[0]}" de volta.` : `${items.length} ${many} de volta.`);
    if (archived.length) {
      archived.forEach(({ index, item }) => this.kanban.archived.splice(index, 0, item));
      return names(archived.map(a => a.item.list.title), "Lista arquivada", "listas arquivadas");
    }
    if (lists.length) {
      this.bringListsBack(lists, groups);
      this.kanban.cards.push(...listCards);
      return names(lists.map(l => l.list.title), "Lista", "listas");
    }
    const back = cards.filter(item => !item.card.parentId).sort((a, b) => a.index - b.index)
      .concat(cards.filter(item => item.card.parentId).sort((a, b) => a.index - b.index))
      .filter(item => this.bringCardBack(item));
    return back.length ? names(back.map(b => b.card.title), "Cartão", "cartões") : "";
  },

  bringListsBack(lists, groups) {
    lists.forEach(({ index, list }) => this.kanban.lists.splice(Math.min(index, this.kanban.lists.length), 0, list));
    const returned = new Set(lists.map(l => l.list.id));
    groups.forEach(({ group, members }) => {
      const now = this.listGroupById(group.id);
      if (!now) this.kanban.listGroups.push(group);
      else if (group.parentId) now.parentId = group.parentId; // a lista pai volta ao posto
      // Se o grupo ainda existe, vale como a pessoa o deixou: aberto ou recolhido
      const kept = now && this.kanban.lists.find(l => l.groupId === group.id && !returned.has(l.id));
      members.forEach(({ id, collapsed }) => {
        const list = this.kanban.lists.find(l => l.id === id);
        if (!list || (list.groupId && list.groupId !== group.id)) return;
        list.groupId = group.id;
        list.groupCollapsed = kept ? !!kept.groupCollapsed : collapsed;
      });
      if (kept?.groupCollapsed) this.gatherListGroup(this.listGroupById(group.id), kept.id);
    });
    this.tidyListGroups();
  },

  bringCardBack({ card, index, children }) {
    const all = this.kanban.cards;
    if (!this.kanban.lists.some(l => l.id === card.listId)) {
      // A lista foi arquivada depois: o cartão volta para dentro dela
      const box = this.kanban.archived.find(a => a.list.id === card.listId);
      if (!box) return false;
      if (!box.cards.some(c => c.id === card.parentId)) card.parentId = null;
      box.cards.push(card);
      return true;
    }
    const parent = card.parentId && all.find(c => c.id === card.parentId);
    if (!parent || parent.parentId || parent.listId !== card.listId) card.parentId = null;
    // Voltam ao grupo os que continuam soltos na mesma lista
    children.map(id => all.find(c => c.id === id))
      .filter(c => c && !c.parentId && c.listId === card.listId && !this.getGroupChildren(c.id).length)
      .forEach((c, i) => Object.assign(c, { parentId: card.id, order: i }));
    const siblings = card.parentId ? this.getGroupChildren(card.parentId) : this.getListCards(card.listId, false);
    siblings.splice(Math.min(index, siblings.length), 0, card);
    siblings.forEach((c, i) => { c.order = i; });
    all.push(card);
    return true;
  },

  // Digitando, ou com algo aberto por cima do quadro, as teclas não são dele
  boardKeyIsOurs(e) {
    if (APP.activeTab !== "quadro" || !this.kanban || this._dragState?.active) return false;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return false;
    return !(window.KanbanFiles?.open || ColorPicker.isOpen
      || Array.from(document.querySelectorAll('[id$="-modal"]')).some(el => el.getClientRects().length));
  },

  onUndoKey(e) {
    if (e.key.toLowerCase() !== "z" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !this.boardKeyIsOurs(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.closeListRadial();
    this.undoDeletion();
  }
});
