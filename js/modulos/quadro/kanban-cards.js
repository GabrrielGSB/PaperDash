/* Os cartões no próprio quadro: criar, abrir ou renomear com o clique, o menu do botão direito, excluir, mudar de lugar e agrupar. */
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

  submitNewCard(listId, keepOpen = false) {
    const ta = document.getElementById(`kanban-new-card-title-${listId}`);
    const title = (ta?.value || "").trim();
    if (!title) {
      showToast("Digite um título para o cartão.", "error");
      ta?.focus();
      return;
    }
    const order = this.getListCards(listId, false).length;
    const now = new Date().toISOString();
    this.kanban.cards.push({
      id: this.genId("card"),
      listId,
      order,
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
    });
    this.addingCardListId = keepOpen ? listId : null;
    this._newCardDraft = null;
    this.scheduleSave();
    this.renderBoardColumns();
    this.warnIfListFilterHides(this.kanban.cards[this.kanban.cards.length - 1].id);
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
    }, 280);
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

  /* -------------------- MENU DE BOTÃO DIREITO DO CARTÃO -------------------- */
  closeCardMenu() {
    document.getElementById("kanban-card-context-menu")?.remove();
  },

  openCardMenu(cardId, x, y) {
    this.closeCardMenu();
    const menu = document.createElement("div");
    menu.id = "kanban-card-context-menu";
    menu.setAttribute("role", "menu");
    menu.className = "kanban-title-edit fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
    menu.style.zIndex = "60";
    menu.style.minWidth = "150px";
    menu.innerHTML = `<button type="button" role="menuitem" class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40">Excluir cartão</button>`;
    menu.firstElementChild.addEventListener("click", () => {
      this.closeCardMenu();
      this.promptDeleteEditingCard(cardId);
    });
    menu.addEventListener("contextmenu", (e) => e.preventDefault());
    document.body.appendChild(menu);
    menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, x)))}px`;
    menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, y)))}px`;
  },

  promptDeleteEditingCard(cardId = this.editingCardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;
    const children = this.getGroupChildren(card.id);
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = children.length
        ? `Excluir o cartão "${card.title}"? Os ${children.length} cartão(ões) agrupado(s) virarão cartões normais.`
        : `Tem certeza que deseja excluir o cartão "${card.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        const listId = card.listId;
        const oldParentId = card.parentId;
        if (children.length) {
          const topCards = this.getListCards(listId, false);
          const idx = topCards.findIndex(c => c.id === card.id);
          children.forEach(ch => {
            ch.parentId = null;
            ch.groupCollapsed = false;
            ch.listId = listId;
          });
          const remaining = topCards.filter(c => c.id !== card.id);
          remaining.splice(Math.max(0, idx), 0, ...children);
          remaining.forEach((c, i) => { c.order = i; });
        }
        this.kanban.cards = this.kanban.cards.filter(c => c.id !== card.id);
        if (oldParentId) {
          this.reindexChildren(oldParentId);
        } else if (!children.length) {
          this.reindexList(listId);
        }
        this.scheduleSave();
        closeModal("kanban-card-modal");
        this.editingCardId = null;
        this.renderBoardColumns();
        showToast("Cartão excluído.", "info");
      };
      openModal("confirm-modal");
    }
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
      target.groupCollapsed = true;
      const newChildren = this.getGroupChildren(target.id);
      newChildren.forEach((ch, idx) => { ch.order = idx; });
      if (oldDraggedParentId) this.reindexChildren(oldDraggedParentId);
      if (oldDraggedListId !== targetListId) this.reindexList(oldDraggedListId);
      this._justFormedGroupId = target.id;
      this.scheduleSave();
      this.renderBoardColumns();
      return;
    }

    // Caso B e C: o arrastado vira pai (achata se qualquer lado já tinha filhos)
    const targetTopRef = oldTargetParentId
      ? this.kanban.cards.find(c => c.id === oldTargetParentId)
      : target;
    const topBefore = this.getListCards(targetListId, false);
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
    this.scheduleSave();
    this.renderBoardColumns();
  }
});
