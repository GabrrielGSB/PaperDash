/* Os eventos do quadro, e arrastar cartões e listas com o mouse ou o toque. */
Object.assign(KanbanBoard, {
  /* -------------------- DRAG & DROP (POINTER EVENTS) -------------------- */
  bindGlobalEvents() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    document.addEventListener("pointerdown", (e) => {
      this._pressInNewCard = !!e.target.closest?.(".kanban-column-footer")?.querySelector("textarea");
    }, true);
    document.addEventListener("click", (e) => {
      this.closeAddCardOnOutsideClick(e);
      this.onBoardClickCapture(e);
    }, true);

    document.addEventListener("pointerdown", (e) => {
      this._panMoved = false;
      if (APP.activeTab !== "quadro" || !this.kanban) return;
      if (e.button === 2) {
        if (e.target.closest("input, textarea, select")) return;
        const scrollEl = e.target.closest("#kanban-board-scroll");
        if (scrollEl) {
          this._panState = {
            pointerId: e.pointerId,
            startX: e.clientX,
            origScrollLeft: scrollEl.scrollLeft,
            scrollEl,
            moved: false
          };
          return;
        }
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (e.pointerType === "touch") this.watchListHold(e);
      // O grupo recolhido é um botão inteiro: arrastar leva todas as listas dele
      const setEl = e.target.closest("#kanban-board-scroll .kanban-set.is-collapsed");
      if (setEl) {
        this.prepareDrag(e, "list", setEl.dataset.kanbanSetFirst, setEl);
        return;
      }
      const miniEl = e.target.closest("#kanban-board-scroll .kanban-column.is-minimized");
      if (miniEl) {
        this.prepareDrag(e, "list", miniEl.dataset.kanbanListId, miniEl.closest(".kanban-set.is-stack") || miniEl);
        return;
      }
      if (e.target.closest("input, textarea, select, button")) return;

      const listHandle = e.target.closest(".kanban-list-drag-handle");
      if (listHandle) {
        const colEl = listHandle.closest("[data-kanban-list-id]");
        if (!colEl) return;
        this.prepareDrag(e, "list", colEl.dataset.kanbanListId, colEl.closest(".kanban-set.is-stack") || colEl);
        return;
      }

      const cardEl = e.target.closest("[data-kanban-card-id]");
      if (cardEl && !this.hasActiveFilter()) {
        this.prepareDrag(e, "card", cardEl.dataset.kanbanCardId, cardEl);
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        const dx = e.clientX - this._panState.startX;
        if (Math.abs(dx) > 3) {
          this._panState.moved = true;
          document.body.style.cursor = "grabbing";
        }
        this._panState.scrollEl.scrollLeft = this._panState.origScrollLeft - dx;
        return;
      }
      this.onPointerMove(e);
    });
    const finishAll = (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        this._panMoved = this._panState.moved;
        this._panState = null;
        document.body.style.cursor = "";
      }
      this.onPointerUp(e);
    };
    window.addEventListener("pointerup", finishAll);
    window.addEventListener("pointercancel", finishAll);

    document.addEventListener("contextmenu", (e) => {
      if (!e.target.closest?.("#kanban-board-scroll") || !this.kanban) return;
      // Arrastar o quadro com o botão direito não abre menu ao soltar
      if (this._panMoved) {
        this._panMoved = false;
        return;
      }
      const cardEl = e.target.closest("[data-kanban-card-id]");
      const listId = this.listIdsAt(e.target)[0] || e.target.closest(".kanban-set")?.dataset.kanbanSetFirst;
      const manySelected = this.selectedListIds.size > 1 && this.selectedListIds.has(listId);
      if (listId && (!cardEl || manySelected)) {
        // No Android, segurar também dispara este evento, com o menu já aberto
        if (e.pointerType === "touch" && this._closeListRadial) {
          e.preventDefault();
          return;
        }
        if (this._dragState?.active || e.target.closest("input, textarea")) return;
        this.cancelPendingPress();
        this._dragState = null;
        e.preventDefault();
        this.openListRadial(listId, e.clientX, e.clientY);
        return;
      }
      // No toque, segurar o cartão continua sendo arrastar
      if (!cardEl || e.pointerType === "touch" || e.target.closest("textarea")) return;
      e.preventDefault();
      if (this._pendingCardOpen) {
        clearTimeout(this._pendingCardOpen.timer);
        this._pendingCardOpen = null;
      }
      this.openCardRadial(cardEl.dataset.kanbanCardId, e.clientX, e.clientY);
    });

    document.addEventListener("keydown", (e) => this.onListArrowKey(e), true);
    document.addEventListener("keydown", (e) => {
      this.onDeleteKey(e);
      this.onUndoKey(e);
      this.onListMenuShortcut(e);
      if (e.key === "Escape" && this.cancelListDrag()) {
        e.stopPropagation();
        return;
      }
      if (e.key !== "Escape") return;
      if (ColorPicker.isOpen) {
        e.stopPropagation();
        ColorPicker.close();
        return;
      }
      if (this.openModalMetaMenu) {
        e.stopPropagation();
        this.openModalMetaMenu = null;
        this.renderModalMetaRow();
        return;
      }
      if (this.coverDeleteArmedId) {
        e.stopPropagation();
        this.disarmCoverDelete();
        return;
      }
      if (APP.activeTab === "quadro") {
        if (this.openFilterMenu) {
          this.openFilterMenu = null;
          this.syncFilterMenusUI();
          return;
        }
        if (this.settingsOpen) {
          this.closeSettingsPopover();
          return;
        }
        if (window.KanbanFiles?.open) {
          window.KanbanFiles.toggle(false);
          return;
        }
        if (this.selectedListIds.size) this.selectLists([]);
        if (this.selectedCardIds.size) this.selectCards([]);
      }
    });
  },

  // A roda leva o quadro para os lados: para cima vai para a direita, para baixo para a esquerda.
  // Sobre uma lista com cartões além da altura, ela continua rolando os cartões
  onBoardWheel(e) {
    const scroll = e.currentTarget;
    if (e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const max = scroll.scrollWidth - scroll.clientWidth;
    if (max <= 1) return;
    const inner = e.target.closest(".kanban-cards-list, textarea");
    if (inner && inner.scrollHeight > inner.clientHeight + 1) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? scroll.clientWidth : 1;
    const running = this._boardGlide?.scroll === scroll;
    const from = running ? this._boardGlide.to : scroll.scrollLeft;
    const to = Math.min(max, Math.max(0, from - e.deltaY * unit));
    if (!this.canMoveCards()) scroll.scrollLeft = to;
    else if (running) this._boardGlide.to = to;
    else this.glideBoard(scroll, to);
  },

  // Desliza até o destino, que pode mudar no caminho a cada giro da roda
  glideBoard(scroll, to) {
    const glide = this._boardGlide = { scroll, to };
    let at = scroll.scrollLeft, before = null;
    const step = (now) => {
      if (this._boardGlide !== glide) return;
      // Outra coisa moveu o quadro, como a barra de rolagem ou o botão direito: ela manda
      if (!scroll.isConnected || Math.abs(scroll.scrollLeft - at) > 2) {
        this._boardGlide = null;
        return;
      }
      const seconds = before === null ? 1 / 60 : Math.min(0.05, (now - before) / 1000);
      before = now;
      at += (glide.to - at) * (1 - Math.exp(-seconds * 16));
      const arrived = Math.abs(glide.to - at) < 0.5;
      if (arrived) at = glide.to;
      scroll.scrollLeft = at;
      const st = this._dragState;
      if (st?.active && st.kind === "card" && st.lastX !== undefined) this.updateCardDropTarget(st, st.lastX, st.lastY);
      if (arrived) this._boardGlide = null;
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  prepareDrag(e, kind, id, sourceEl) {
    this.cancelPendingPress();
    const rect = sourceEl.getBoundingClientRect();
    const candidate = {
      kind,
      id,
      sourceEl,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      ghostEl: null,
      placeholderEl: null,
      targetListId: null,
      targetIndex: 0,
      groupTargetId: null,
      groupTargetEl: null,
      dragEl: kind === "card" ? (sourceEl.closest(".kanban-group[data-kanban-group-id='" + id + "']") || sourceEl) : sourceEl
    };
    this._dragState = candidate;

    if (e.pointerType !== "mouse") {
      this._pressTimer = setTimeout(() => {
        if (this._dragState && this._dragState.pointerId === e.pointerId && !this._dragState.active) {
          this.activateDrag(this._dragState, e.clientX, e.clientY);
        }
      }, 210);
    }
  },

  cancelPendingPress() {
    if (this._pressTimer) {
      clearTimeout(this._pressTimer);
      this._pressTimer = null;
    }
  },

  activateDrag(st, clientX, clientY) {
    this.cancelPendingPress();
    st.active = true;

    const ghost = st.sourceEl.cloneNode(true);
    ghost.classList.add("kanban-drag-ghost");
    ghost.style.width = `${st.width}px`;
    ghost.style.left = `${clientX - st.offsetX}px`;
    ghost.style.top = `${clientY - st.offsetY}px`;
    ghost.style.transformOrigin = `${st.offsetX}px ${st.offsetY}px`;
    document.body.appendChild(ghost);
    st.ghostEl = ghost;

    const placeholder = document.createElement("div");
    placeholder.className = st.kind === "card" ? "kanban-drop-placeholder" : "kanban-list-drop-placeholder";
    // O do cartão é uma fresta de um terço, que só entra na lista quando ele for mesmo mudar de lugar
    placeholder.style.height = `${st.kind === "card" ? Math.max(18, st.height / 3) : Math.max(44, st.height)}px`;
    // O da lista tem um terço da largura dela, e só entra no quadro quando houver um lugar novo
    if (st.kind === "list") placeholder.style.width = placeholder.style.flexBasis = `${Math.max(48, st.width / 3)}px`;
    st.placeholderEl = placeholder;

    const visualEl = st.dragEl || st.sourceEl;
    visualEl.classList.add("is-dragging");
    document.body.classList.add("kanban-dragging-active");
    if (st.kind === "card") this.startCardAutoScroll(st);
    else this.startListAutoScroll(st);
  },

  /* Velocidade da rolagem, em pixels por segundo, com o cartão perto do topo (negativa) ou da base (positiva) da lista.
     Começa devagar e acelera até bem depois da borda */
  cardAutoScrollSpeed(rect, y) {
    const zone = Math.min(90, (rect.bottom - rect.top) * 0.3);
    const speed = (into) => 50 + 350 * Math.min(2, into / zone) ** 2;
    if (y < rect.top + zone) return -speed(rect.top + zone - y);
    if (y > rect.bottom - zone) return speed(y - (rect.bottom - zone));
    return 0;
  },

  // Roda a cada quadro da tela, para a lista seguir rolando com o ponteiro parado
  startCardAutoScroll(st) {
    let before = null, rest = 0;
    const step = (now) => {
      if (this._dragState !== st) return;
      const seconds = before === null ? 0 : Math.min(0.05, (now - before) / 1000);
      before = now;
      const host = st.scrollHost;
      const speed = host ? this.cardAutoScrollSpeed(host.getBoundingClientRect(), st.lastY) : 0;
      // O navegador pode arredondar a rolagem: a fração que falta fica para o próximo quadro
      rest = speed ? rest + speed * seconds : 0;
      const whole = Math.trunc(rest);
      if (whole) {
        rest -= whole;
        const top = host.scrollTop;
        host.scrollTop = top + whole;
        // Os cartões andaram sob o ponteiro: o lugar de soltar muda junto
        if (host.scrollTop !== top) this.updateCardDropTarget(st, st.lastX, st.lastY);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  onPointerMove(e) {
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;

    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (!st.active) {
      if (st.pointerType === "mouse") {
        if (dist < 6) return;
        this.activateDrag(st, e.clientX, e.clientY);
      } else {
        if (dist > 12) {
          this.cancelPendingPress();
          this._dragState = null;
        }
        return;
      }
    }

    e.preventDefault();
    st.ghostEl.style.left = `${e.clientX - st.offsetX}px`;
    st.ghostEl.style.top = `${e.clientY - st.offsetY}px`;

    const boardScroll = document.getElementById("kanban-board-scroll");
    if (boardScroll && st.kind === "card") {
      const bRect = boardScroll.getBoundingClientRect();
      if (e.clientX < bRect.left + 48) boardScroll.scrollLeft -= 14;
      else if (e.clientX > bRect.right - 48) boardScroll.scrollLeft += 14;
    }

    if (st.kind === "card") {
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      this.updateCardDropTarget(st, e.clientX, e.clientY);
    } else if (st.kind === "list") {
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      this.updateListDrag(st, e.clientX, e.clientY);
    }
  },

  updateCardDropTarget(st, clientX, clientY) {
    st.scrollHost = null;
    const clearGroupTarget = () => {
      if (st.groupTargetEl) {
        st.groupTargetEl.classList.remove("is-group-target");
        st.groupTargetEl = null;
      }
      st.groupTargetId = null;
      st.ghostEl?.classList.remove("is-grouping");
      st.placeholderEl?.classList.remove("is-drop-hidden");
    };

    if (this.updateSetDropTarget(st, clientX, clientY)) {
      this.updateMiniDropTarget(st, null);
      st.ghostEl?.classList.add("is-over-set");
      clearGroupTarget();
      this.moveCardPlaceholder(st, null);
      return;
    }

    const cols = Array.from(document.querySelectorAll("#kanban-board-scroll .kanban-column[data-kanban-list-id]"));
    let targetCol = cols.find(col => {
      const r = col.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right;
    });
    if (!targetCol && cols.length) {
      targetCol = cols.reduce((best, col) => {
        const r = col.getBoundingClientRect();
        const cx = (r.left + r.right) / 2;
        const bestR = best.getBoundingClientRect();
        const bestCx = (bestR.left + bestR.right) / 2;
        return Math.abs(clientX - cx) < Math.abs(clientX - bestCx) ? col : best;
      }, cols[0]);
    }
    if (this.updateMiniDropTarget(st, targetCol)) {
      clearGroupTarget();
      this.moveCardPlaceholder(st, null);
      return;
    }
    if (!targetCol) {
      clearGroupTarget();
      return;
    }

    const host = targetCol.querySelector("[data-kanban-cards-host]");
    if (!host) {
      clearGroupTarget();
      return;
    }

    st.scrollHost = host;
    const draggedCard = this.kanban.cards.find(c => c.id === st.id);
    // 1. Verifica faixa central (25%–75%) sobre qualquer cartão visível para agrupar
    const draggedRoot = draggedCard ? (draggedCard.parentId || draggedCard.id) : st.id;
    const allCardEls = Array.from(host.querySelectorAll("[data-kanban-card-id]"));
    let groupHit = null;
    for (const el of allCardEls) {
      if (el === st.sourceEl || (st.dragEl && st.dragEl.contains(el))) continue;
      // Ignora filhos dentro de grupos recolhidos
      const collapsedAncestor = el.closest(".kanban-group.is-collapsed");
      if (collapsedAncestor && !el.classList.contains("is-group-parent")) continue;
      const r = this.cardRestRect(el);
      if (r.height <= 0 || r.width <= 0) continue;
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top + r.height * 0.25 && clientY <= r.top + r.height * 0.75) {
        const candId = el.dataset.kanbanCardId;
        const candCard = this.kanban.cards.find(c => c.id === candId);
        const candRoot = candCard ? (candCard.parentId || candCard.id) : candId;
        if (candCard && candRoot !== draggedRoot) {
          groupHit = { el, id: candId };
        }
        break;
      }
    }

    if (groupHit) {
      if (st.groupTargetEl && st.groupTargetEl !== groupHit.el) {
        st.groupTargetEl.classList.remove("is-group-target");
      }
      groupHit.el.classList.add("is-group-target");
      st.groupTargetEl = groupHit.el;
      st.groupTargetId = groupHit.id;
      st.ghostEl?.classList.add("is-grouping");
      st.placeholderEl?.classList.add("is-drop-hidden");
      st.targetListId = targetCol.dataset.kanbanListId;
      return;
    }

    // 2. Caso contrário, comportamento de reordenar/desagrupar nas bordas
    clearGroupTarget();
    const topItems = Array.from(host.children).filter(el =>
      (el.matches(".kanban-group") || el.matches(".kanban-card")) &&
      el !== st.dragEl &&
      el !== st.sourceEl &&
      el !== st.placeholderEl
    );

    let insertBeforeEl = null;
    for (let i = 0; i < topItems.length; i++) {
      const r = this.cardRestRect(topItems[i]);
      if (clientY < r.top + r.height / 2) {
        insertBeforeEl = topItems[i];
        break;
      }
    }
    // A posição conta também os cartões que o filtro da lista esconde
    const all = this.getListCards(targetCol.dataset.kanbanListId, false).filter(c => c.id !== st.id);
    const indexOf = (el) => all.findIndex(c => c.id === (el.dataset.kanbanGroupId || el.dataset.kanbanCardId));
    const lastEl = topItems[topItems.length - 1];
    const ownPlace = this.isCardOwnPlace(st, host, insertBeforeEl);
    const index = ownPlace ? this.getListCards(targetCol.dataset.kanbanListId, false).findIndex(c => c.id === st.id)
      : insertBeforeEl ? indexOf(insertBeforeEl) : lastEl ? indexOf(lastEl) + 1 : all.length;

    this.moveCardPlaceholder(st, ownPlace ? null : host, insertBeforeEl);

    st.targetListId = targetCol.dataset.kanbanListId;
    st.targetIndex = index;
  },

  updateListDropTarget(st, clientX) {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) return;
    const cols = Array.from(scroll.querySelectorAll(".kanban-column[data-kanban-list-id], .kanban-set.is-collapsed"))
      .map(el => el.closest(".kanban-set.is-stack") || el)
      .filter(el => el !== st.sourceEl);

    const nextEl = cols.find(el => clientX < this.listRestCenter(el, scroll));
    st.beforeListId = nextEl ? nextEl.dataset.kanbanListId || nextEl.dataset.kanbanSetFirst : null;

    let parent = scroll, anchor = null;
    if (nextEl) {
      // Antes da primeira de um conjunto de outro grupo, ou do grupo que está deixando, o lugar é fora da borda dele
      const setEl = nextEl.closest(".kanban-set");
      const groupOf = (id) => this.kanban.lists.find(l => l.id === id)?.groupId;
      const outside = setEl?.dataset.kanbanSetFirst === st.beforeListId && (st.leaving || groupOf(st.id) !== groupOf(st.beforeListId));
      anchor = outside ? setEl : nextEl;
      parent = anchor.parentNode;
    } else anchor = scroll.querySelector(".kanban-new-list-box");

    // No próprio lugar não se abre espaço, e soltar ali não muda nada
    let previous = anchor ? anchor.previousElementSibling : parent.lastElementChild;
    while (previous?.classList.contains("kanban-list-drop-placeholder")) previous = previous.previousElementSibling;
    const own = !!previous && previous === st.sourceEl && !st.leaving;
    if (own) st.beforeListId = undefined;
    this.moveListPlaceholder(st, own ? null : parent, anchor);
  },

  // Desiste do arrasto do cartão: ele fica onde estava
  cancelCardDrag() {
    const st = this._dragState;
    if (!st?.active || st.kind !== "card") return false;
    this._dragState = null;
    this._suppressClickUntil = Date.now() + 250;
    document.body.classList.remove("kanban-dragging-active");
    st.groupTargetEl?.classList.remove("is-group-target");
    this.clearSetDropTarget(st);
    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.dragEl?.classList.remove("is-dragging");
    if (st.dragEl) st.dragEl.style.marginBottom = "";
    st.sourceEl?.classList.remove("is-dragging");
    return true;
  },

  onPointerUp(e) {
    this.cancelPendingPress();
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;
    // O toque interrompido não solta a lista nem o cartão onde estavam passando
    if (e.type === "pointercancel" && (this.cancelListDrag() || this.cancelCardDrag())) return;
    this._dragState = null;

    if (!st.active) return;

    this._suppressClickUntil = Date.now() + 250;
    document.body.classList.remove("kanban-dragging-active");
    st.groupTargetEl?.classList.remove("is-group-target");
    const droppedInSet = !!(st.setEl || st.miniEl);
    const drop = this.captureCardDrop(st);
    const listDrop = this.captureListDrop(st);
    this.clearSetDropTarget(st);
    if (!drop?.ghost && !listDrop) st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.dragEl?.classList.remove("is-dragging");
    if (st.kind === "card" && st.dragEl) st.dragEl.style.marginBottom = "";
    st.sourceEl?.classList.remove("is-dragging");

    if (st.kind === "list" && st.groupTargetId) {
      this.stackLists(st.id, st.groupTargetId);
    } else if (st.kind === "card" && st.groupTargetId) {
      this.groupCards(st.id, st.groupTargetId);
    } else if (st.kind === "card" && st.targetListId) {
      this.moveCardToPosition(st.id, st.targetListId, st.targetIndex);
      this.scheduleSave();
      this.renderBoardColumns();
      // A lista está escondida: sem o aviso, o cartão só sumiria da tela
      if (!droppedInSet) this.warnIfListFilterHides(st.id);
      else showToast(`Cartão colocado em "${this.kanban.lists.find(l => l.id === st.targetListId)?.title || ""}".`, "success");
    } else if (st.kind === "list" && st.beforeListId !== undefined) {
      if (st.leaving) this.leaveFamily(st.id, st.beforeListId);
      else this.moveListsBefore(this.draggedListIds(st.id), st.beforeListId);
      this.commitListChange();
    }
    this.playCardDrop(drop);
    this.playListDrop(listDrop);
  }
});
