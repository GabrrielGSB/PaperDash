/* Os eventos do quadro, e arrastar cartões e listas com o mouse ou o toque. */
Object.assign(KanbanBoard, {
  /* -------------------- DRAG & DROP (POINTER EVENTS) -------------------- */
  bindGlobalEvents() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    document.addEventListener("pointerdown", (e) => {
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
      if (e.target.closest("input, textarea, select, button")) return;

      const listHandle = e.target.closest(".kanban-list-drag-handle");
      if (listHandle) {
        const colEl = listHandle.closest("[data-kanban-list-id]");
        if (!colEl) return;
        this.prepareDrag(e, "list", colEl.dataset.kanbanListId, colEl);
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
        this._panState = null;
        document.body.style.cursor = "";
      }
      this.onPointerUp(e);
    };
    window.addEventListener("pointerup", finishAll);
    window.addEventListener("pointercancel", finishAll);

    document.addEventListener("contextmenu", (e) => {
      const cardEl = e.target.closest?.("#kanban-board-scroll [data-kanban-card-id]");
      // No toque, segurar o cartão continua sendo arrastar
      if (!cardEl || e.pointerType === "touch" || e.target.closest("textarea")) return;
      e.preventDefault();
      if (this._pendingCardOpen) {
        clearTimeout(this._pendingCardOpen.timer);
        this._pendingCardOpen = null;
      }
      this.openCardMenu(cardEl.dataset.kanbanCardId, e.clientX, e.clientY);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest?.("#kanban-card-context-menu")) this.closeCardMenu();
    }, true);
    window.addEventListener("wheel", () => this.closeCardMenu(), { passive: true });
    window.addEventListener("blur", () => this.closeCardMenu());

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (document.getElementById("kanban-card-context-menu")) {
        this.closeCardMenu();
        return;
      }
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
        }
      }
    });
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
    this.openListMenuId = null;

    const ghost = st.sourceEl.cloneNode(true);
    ghost.classList.add("kanban-drag-ghost");
    ghost.style.width = `${st.width}px`;
    ghost.style.left = `${clientX - st.offsetX}px`;
    ghost.style.top = `${clientY - st.offsetY}px`;
    document.body.appendChild(ghost);
    st.ghostEl = ghost;

    const placeholder = document.createElement("div");
    placeholder.className = st.kind === "card" ? "kanban-drop-placeholder" : "kanban-list-drop-placeholder";
    placeholder.style.height = `${Math.max(44, st.height)}px`;
    if (st.kind === "list") placeholder.style.width = `${st.width}px`;
    st.placeholderEl = placeholder;

    const visualEl = st.dragEl || st.sourceEl;
    visualEl.classList.add("is-dragging");
    visualEl.parentNode.insertBefore(placeholder, visualEl.nextSibling);
    document.body.classList.add("kanban-dragging-active");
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
    if (boardScroll) {
      const bRect = boardScroll.getBoundingClientRect();
      if (e.clientX < bRect.left + 48) boardScroll.scrollLeft -= 14;
      else if (e.clientX > bRect.right - 48) boardScroll.scrollLeft += 14;
    }

    if (st.kind === "card") {
      this.updateCardDropTarget(st, e.clientX, e.clientY);
    } else if (st.kind === "list") {
      this.updateListDropTarget(st, e.clientX);
    }
  },

  updateCardDropTarget(st, clientX, clientY) {
    const clearGroupTarget = () => {
      if (st.groupTargetEl) {
        st.groupTargetEl.classList.remove("is-group-target");
        st.groupTargetEl = null;
      }
      st.groupTargetId = null;
      st.ghostEl?.classList.remove("is-grouping");
      st.placeholderEl?.classList.remove("is-drop-hidden");
    };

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
    if (!targetCol) {
      clearGroupTarget();
      return;
    }

    const host = targetCol.querySelector("[data-kanban-cards-host]");
    if (!host) {
      clearGroupTarget();
      return;
    }

    // 1. Verifica faixa central (25%–75%) sobre qualquer cartão visível para agrupar
    const draggedCard = this.kanban.cards.find(c => c.id === st.id);
    const draggedRoot = draggedCard ? (draggedCard.parentId || draggedCard.id) : st.id;
    const allCardEls = Array.from(host.querySelectorAll("[data-kanban-card-id]"));
    let groupHit = null;
    for (const el of allCardEls) {
      if (el === st.sourceEl || (st.dragEl && st.dragEl.contains(el))) continue;
      // Ignora filhos dentro de grupos recolhidos
      const collapsedAncestor = el.closest(".kanban-group.is-collapsed");
      if (collapsedAncestor && !el.classList.contains("is-group-parent")) continue;
      const r = el.getBoundingClientRect();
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
    let index = topItems.length;
    for (let i = 0; i < topItems.length; i++) {
      const r = topItems[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        insertBeforeEl = topItems[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) host.insertBefore(st.placeholderEl, insertBeforeEl);
    else host.appendChild(st.placeholderEl);

    st.targetListId = targetCol.dataset.kanbanListId;
    st.targetIndex = index;
  },

  updateListDropTarget(st, clientX) {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) return;
    const cols = Array.from(scroll.querySelectorAll(".kanban-column[data-kanban-list-id]"))
      .filter(el => el !== st.sourceEl);

    let insertBeforeEl = null;
    let index = cols.length;
    for (let i = 0; i < cols.length; i++) {
      const r = cols[i].getBoundingClientRect();
      if (clientX < r.left + r.width / 2) {
        insertBeforeEl = cols[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) scroll.insertBefore(st.placeholderEl, insertBeforeEl);
    else {
      const tail = scroll.querySelector(".kanban-new-list-box");
      if (tail) scroll.insertBefore(st.placeholderEl, tail);
      else scroll.appendChild(st.placeholderEl);
    }
    st.targetIndex = index;
  },

  onPointerUp(e) {
    this.cancelPendingPress();
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;
    this._dragState = null;

    if (!st.active) return;

    this._suppressClickUntil = Date.now() + 250;
    document.body.classList.remove("kanban-dragging-active");
    st.groupTargetEl?.classList.remove("is-group-target");
    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.dragEl?.classList.remove("is-dragging");
    st.sourceEl?.classList.remove("is-dragging");

    if (st.kind === "card" && st.groupTargetId) {
      this.groupCards(st.id, st.groupTargetId);
    } else if (st.kind === "card" && st.targetListId) {
      this.moveCardToPosition(st.id, st.targetListId, st.targetIndex);
      this.scheduleSave();
      this.renderBoardColumns();
    } else if (st.kind === "list") {
      const oldIdx = this.kanban.lists.findIndex(l => l.id === st.id);
      if (oldIdx >= 0 && Number.isFinite(st.targetIndex)) {
        const [moved] = this.kanban.lists.splice(oldIdx, 1);
        const clamped = Math.max(0, Math.min(st.targetIndex, this.kanban.lists.length));
        this.kanban.lists.splice(clamped, 0, moved);
        this.scheduleSave();
        this.renderBoardColumns();
      }
    }
  }
});
