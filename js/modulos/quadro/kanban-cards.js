/* Os cartões no próprio quadro: criar, abrir ou renomear com o clique, mudar de lugar e agrupar. */
Object.assign(KanbanBoard, {
  /* -------------------- CARTÕES: CRIAR INLINE -------------------- */
  openAddCard(listId) {
    this.addingCardListId = listId;
    this.kanban.lists.filter(l => l.id === listId).forEach(l => this.setListMinimized(l, false));
    this.addingListOpen = false;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const ta = document.getElementById(`kanban-new-card-title-${listId}`);
      if (ta) {
        if (this._newCardDraft?.listId === listId) ta.value = this._newCardDraft.text;
        if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(ta.parentElement || document.getElementById("kanban-board-scroll"));
        if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
        ta.focus();
      }
    });
  },

  onNewCardKeyDown(e, listId) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      this.submitNewCard(listId, true);
    } else if (e.key === "Escape") {
      this.cancelAddCard();
    }
  },

  // A lista pode ter escolha própria (list.newCardsOnTop); sem ela, vale a do quadro
  newCardsGoOnTop(list) {
    return typeof list?.newCardsOnTop === "boolean" ? list.newCardsOnTop : !!this.newCardsOnTop;
  },

  // Troca o lugar só nesta lista. Voltar ao que o quadro já faz tira a exceção, e ela volta a segui-lo
  toggleListNewCardsPlace(listId) {
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const top = !this.newCardsGoOnTop(list);
    if (top === !!this.newCardsOnTop) delete list.newCardsOnTop;
    else list.newCardsOnTop = top;
    this.scheduleSave();
    showToast(`Nesta lista, os novos cartões entram ${top ? "em cima" : "embaixo"}.`, "success");
  },

  // Os cartões novos da lista passam a nascer com ou sem checklist. Os que já existem não mudam
  toggleListNewCardsChecklist(listId) {
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    if (list.hideChecklistNew) delete list.hideChecklistNew;
    else list.hideChecklistNew = true;
    this.scheduleSave();
    showToast(`Nesta lista, os novos cartões nascem ${list.hideChecklistNew ? "sem" : "com"} checklist.`, "success");
  },

  // Põe os cartões novos no lugar escolhido para a lista. Na lista minimizada, que a busca pode abrir, é sempre o topo
  insertNewCards(listId, cards) {
    const rest = this.getListCards(listId, false);
    const list = this.kanban.lists.find(l => l.id === listId);
    const onTop = this.newCardsGoOnTop(list) || !!list?.minimized;
    (onTop ? [...cards, ...rest] : [...rest, ...cards]).forEach((c, idx) => { c.order = idx; });
    if (list?.hideChecklistNew) cards.forEach(c => { c.checklistHidden = true; });
    this.kanban.cards.push(...cards);
    return onTop;
  },

  submitNewCard(listId, keepOpen = false) {
    const ta = document.getElementById(`kanban-new-card-title-${listId}`);
    const title = (ta?.value || "").trim();
    if (!title) {
      showToast("Digite um título para o cartão.", "error");
      ta?.focus();
      return;
    }
    const now = new Date().toISOString();
    const onTop = this.insertNewCards(listId, [{
      id: this.genId("card"),
      listId,
      order: 0,
      parentId: null,
      groupCollapsed: false,
      title,
      description: "",
      coverColor: "",
      coverImage: "",
      labelIds: [],
      dueDate: "",
      priority: "none",
      paperRef: null,
      checklist: [],
      createdAt: now,
      updatedAt: now
    }]);
    this.addingCardListId = keepOpen ? listId : null;
    this._newCardDraft = null;
    this.scheduleSave();
    const before = onTop && this.canMoveCards() ? this.snapshotCards(this.cardHosts()) : null;
    this.renderBoardColumns();
    if (onTop) {
      // Com a lista rolada, o cartão novo entraria fora da vista
      const hosts = this.cardHosts(), host = hosts.find(el => el.dataset.kanbanCardsHost === listId);
      if (host) host.scrollTop = 0;
      if (before) this.slideCardsFrom(before, hosts);
    }
    const added = this.kanban.cards[this.kanban.cards.length - 1];
    if (this.matchesListFilter(added) && !this.matchesFilters(added)) showToast("O cartão está na lista, mas o filtro do quadro o esconde.", "info");
    else this.warnIfListFilterHides(added.id);
    if (keepOpen) {
      requestAnimationFrame(() => {
        const ta = document.getElementById(`kanban-new-card-title-${listId}`);
        if (ta) {
          if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(ta.parentElement || document.getElementById("kanban-board-scroll"));
          if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
          ta.focus();
        }
      });
    }
  },

  cancelAddCard() {
    this.addingCardListId = null;
    this._newCardDraft = null;
    this.renderBoardColumns();
  },

  // Um clique fora fecha a caixa de novo cartão. O que estava escrito volta ao abri-la de novo na mesma lista
  closeAddCardOnOutsideClick(e) {
    const listId = this.addingCardListId;
    if (!listId) return;
    const find = () => document.getElementById(`kanban-new-card-title-${listId}`);
    const ta = find();
    // Selecionar o texto e soltar o mouse do lado de fora não conta
    if (ta?.closest(".kanban-column-footer").contains(e.target) || this._pressInNewCard) return;
    const text = ta?.value || "";
    this._newCardDraft = text.trim() ? { listId, text } : null;
    this.addingCardListId = null;
    // Só depois do clique, para o botão ou cartão clicado ainda responder; ele mesmo pode já ter redesenhado
    setTimeout(() => {
      if (!this.addingCardListId && find()) this.renderBoardColumns();
    }, 0);
  },

  // Um clique abre o cartão; dois cliques editam só o título, no próprio cartão
  onCardClick(e, cardId) {
    if (Date.now() < this._suppressClickUntil) return;
    if (e.target.closest("button, textarea")) return;
    const pending = this._pendingCardOpen;
    this._pendingCardOpen = null;
    if (pending) clearTimeout(pending.timer);
    if (pending?.cardId === cardId) {
      this.startTitleEdit(e.currentTarget, cardId);
      return;
    }
    const timer = setTimeout(() => {
      this._pendingCardOpen = null;
      if (APP.activeTab === "quadro") this.openCardModal(cardId);
    }, 150);
    this._pendingCardOpen = { cardId, timer };
  },

  startTitleEdit(cardEl, cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    const titleEl = cardEl?.querySelector(".kanban-card-title");
    if (!card || !titleEl || titleEl.querySelector("textarea")) return;

    const ta = document.createElement("textarea");
    ta.rows = 2;
    ta.value = card.title || "";
    ta.dataset.typingRise = "1";
    ta.setAttribute("aria-label", "Título do cartão");
    ta.className = "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500 resize-none";
    const box = document.createElement("div");
    box.className = "kanban-title-edit";
    box.appendChild(ta);
    titleEl.textContent = "";
    titleEl.appendChild(box);

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const title = ta.value.trim();
      if (save && title && title !== card.title) {
        card.title = title;
        card.updatedAt = new Date().toISOString();
        this.scheduleSave();
      }
      // Troca só o título: um redesenho da coluna engoliria o clique que tirou o foco
      titleEl.textContent = card.title;
    };
    ta.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        finish(false);
      }
    });
    ta.addEventListener("blur", () => finish(true));

    if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(box);
    if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  },

  // Já com o foco no Excluir: Enter confirma, Tab leva ao Cancelar. O texto e o onclick são de quem chama
  openDeleteConfirm() {
    openModal("confirm-modal");
    const btn = document.getElementById("confirm-modal-btn");
    // Segurar o Enter que abriu a confirmação não pode já confirmá-la
    btn.onkeydown = (e) => {
      if (e.key === "Enter" && e.repeat) e.preventDefault();
    };
    btn.focus();
  },

  promptDeleteEditingCard() {
    this.promptDeleteCards([this.editingCardId]);
  },

  reindexList(listId) {
    const listCards = this.kanban.cards
      .filter(c => c.listId === listId && !c.parentId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    listCards.forEach((c, idx) => { c.order = idx; });
  },

  reindexChildren(parentId) {
    const children = this.getGroupChildren(parentId);
    children.forEach((c, idx) => { c.order = idx; });
    if (!children.length) {
      const parent = this.kanban.cards.find(c => c.id === parentId);
      if (parent) parent.groupCollapsed = false;
    }
  },

  moveCardToPosition(cardId, targetListId, targetIndex, prevListId = null) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card) return;
    const places = this.cardPlaces();
    const sourceListId = prevListId || card.listId;
    const oldParentId = card.parentId;
    if (oldParentId) {
      card.parentId = null;
      card.groupCollapsed = false;
    }
    card.listId = targetListId;

    const targetCards = this.kanban.cards
      .filter(c => c.listId === targetListId && !c.parentId && c.id !== cardId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const clamped = Math.max(0, Math.min(targetIndex, targetCards.length));
    targetCards.splice(clamped, 0, card);
    targetCards.forEach((c, idx) => { c.order = idx; });

    // Se era pai, sincroniza listId de todos os filhos
    const ownChildren = this.getGroupChildren(card.id);
    ownChildren.forEach(ch => { ch.listId = targetListId; });

    if (oldParentId) this.reindexChildren(oldParentId);
    if (sourceListId !== targetListId) this.reindexList(sourceListId);
    this.runAutomations(places);
  },

  groupCards(draggedId, targetId) {
    if (!this.kanban || draggedId === targetId) return;
    const dragged = this.kanban.cards.find(c => c.id === draggedId);
    const target = this.kanban.cards.find(c => c.id === targetId);
    if (!dragged || !target) return;

    // Bloqueia agrupar cartões que já pertencem ao mesmo grupo
    const draggedRoot = dragged.parentId || dragged.id;
    const targetRoot = target.parentId || target.id;
    if (draggedRoot === targetRoot) return;

    const places = this.cardPlaces();
    const draggedChildren = this.getGroupChildren(dragged.id);
    const targetChildren = this.getGroupChildren(target.id);
    const oldDraggedParentId = dragged.parentId;
    const oldTargetParentId = target.parentId;
    const oldDraggedListId = dragged.listId;
    const targetListId = target.listId;

    // Caso A: soltou cartão comum sobre um pai → entra no grupo do pai-alvo
    if (targetChildren.length > 0 && draggedChildren.length === 0) {
      if (oldDraggedParentId) dragged.parentId = null;
      dragged.parentId = target.id;
      dragged.groupCollapsed = false;
      dragged.listId = targetListId;
      dragged.order = Math.max(...targetChildren.map(c => c.order ?? 0)) + 1; // entra no fim do grupo
      target.groupCollapsed = true;
      const newChildren = this.getGroupChildren(target.id);
      newChildren.forEach((ch, idx) => { ch.order = idx; });
      if (oldDraggedParentId) this.reindexChildren(oldDraggedParentId);
      if (oldDraggedListId !== targetListId) this.reindexList(oldDraggedListId);
      this._justFormedGroupId = target.id;
      this.runAutomations(places);
      this.scheduleSave();
      this.renderBoardColumns();
      return;
    }

    // Caso B e C: o arrastado vira pai (achata se qualquer lado já tinha filhos)
    const targetTopRef = oldTargetParentId
      ? this.kanban.cards.find(c => c.id === oldTargetParentId)
      : target;
    // Sem o arrastado, que sai do lugar de onde está: contá-lo empurrava o grupo uma posição
    const topBefore = this.getListCards(targetListId, false).filter(c => c.id !== dragged.id);
    let insertIdx = targetTopRef ? topBefore.findIndex(c => c.id === targetTopRef.id) : topBefore.length;
    if (insertIdx < 0) insertIdx = topBefore.length;
    if (oldTargetParentId) insertIdx += 1; // fica logo após o antigo pai do alvo

    dragged.parentId = null;
    dragged.listId = targetListId;
    dragged.groupCollapsed = true;

    const adopted = [target, ...targetChildren];
    adopted.forEach(ch => {
      ch.parentId = dragged.id;
      ch.groupCollapsed = false;
      ch.listId = targetListId;
    });
    draggedChildren.forEach(ch => { ch.listId = targetListId; });

    const allChildren = [...draggedChildren, ...adopted];
    allChildren.forEach((ch, idx) => { ch.order = idx; });

    // Posiciona o novo pai no local do alvo
    const finalTop = this.kanban.cards
      .filter(c => c.listId === targetListId && !c.parentId && c.id !== dragged.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const clamped = Math.max(0, Math.min(insertIdx, finalTop.length));
    finalTop.splice(clamped, 0, dragged);
    finalTop.forEach((c, idx) => { c.order = idx; });

    if (oldDraggedParentId) this.reindexChildren(oldDraggedParentId);
    if (oldTargetParentId) this.reindexChildren(oldTargetParentId);
    if (oldDraggedListId !== targetListId) this.reindexList(oldDraggedListId);

    this._justFormedGroupId = dragged.id;
    this.runAutomations(places);
    this.scheduleSave();
    this.renderBoardColumns();
  }
});
