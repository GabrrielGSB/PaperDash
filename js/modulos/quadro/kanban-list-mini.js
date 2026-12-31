/* A lista minimizada: metade da largura, sem os cartões, e o que for solto nela vai para o topo. Guardada em list.minimized. */
Object.assign(KanbanBoard, {
  toggleListMinimized(listId, minimized) {
    if (Date.now() < this._suppressClickUntil) return;
    const list = this.kanban?.lists.find(l => l.id === listId);
    if (!list || !!list.minimized === minimized) return;
    const find = () => document.querySelector(`#kanban-board-scroll [data-kanban-list-id="${CSS.escape(listId)}"]`);
    const old = find();
    const scroll = document.getElementById("kanban-board-scroll");
    const before = old && { rect: old.getBoundingClientRect(), clone: old.cloneNode(true), scrollLeft: scroll.scrollLeft };
    this.setListMinimized(list, minimized);
    if (this.addingCardListId === listId) this.addingCardListId = null;
    this.selectedListIds = new Set();
    this.commitListChange();
    if (before) this.animateListMini(before, find(), minimized, scroll);
  },

  // Um clique só seleciona (onBoardClickCapture); o segundo, ou o Enter pelo teclado, abre
  onListMiniClick(e, listId) {
    if (e.detail !== 1) this.toggleListMinimized(listId, false);
  },

  setListMinimized(list, minimized) {
    if (minimized) list.minimized = true;
    else delete list.minimized;
  },

  buildMiniListHTML(list, attrs, total) {
    const id = escapeHtml(list.id);
    return `
      <section ${attrs}>
        <button type="button" class="kanban-set-open kanban-list-mini" aria-expanded="false" title="Clique para selecionar, duas vezes para expandir"
          onclick="KanbanBoard.onListMiniClick(event, '${id}')">
          <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${this.LIST_MENU_ICONS.unminimize}</svg>
          <span class="kanban-set-title">${escapeHtml(list.title)}</span>
          <span class="kanban-set-count">${total} ${total === 1 ? "cartão" : "cartões"}</span>
        </button>
      </section>`;
  },

  // O estado anterior some por cima do novo enquanto a lista muda de tamanho
  animateListMini({ rect, clone, scrollLeft }, el, minimizing, scroll) {
    if (!el?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = el.getBoundingClientRect();
    const timing = { duration: 380, easing: "cubic-bezier(0.45, 0, 0.2, 1)" };
    this.makeCloneInert(clone);
    clone.classList.add("kanban-list-leaving");
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    el.classList.add("is-resizing");
    el.classList.toggle("is-restoring", !minimizing);
    el.appendChild(clone);
    clone.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, fill: "forwards" });
    // Os limites de largura valem tanto na fileira do quadro quanto dentro da pilha
    const size = (r) => ({ minWidth: `${r.width}px`, maxWidth: `${r.width}px`, height: `${r.height}px` });
    const resize = el.animate([size(rect), size(now)], timing);
    scroll.scrollLeft = scrollLeft;
    const done = () => {
      clone.remove();
      el.classList.remove("is-resizing", "is-restoring");
    };
    resize.finished.then(done, done);
  },

  // Um cartão por cima de uma lista minimizada só a destaca: a posição é sempre o topo
  updateMiniDropTarget(st, col) {
    const el = col?.classList.contains("is-minimized") ? col : null;
    if (st.miniEl !== el) {
      st.miniEl?.classList.remove("is-card-target");
      el?.classList.add("is-card-target");
      st.ghostEl?.classList.toggle("is-over-set", !!el);
      st.miniEl = el;
    }
    if (!el) return false;
    st.targetListId = el.dataset.kanbanListId;
    st.targetIndex = 0;
    return true;
  }
});
