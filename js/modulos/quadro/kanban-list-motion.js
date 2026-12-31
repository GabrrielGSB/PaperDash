/* O movimento das listas ao arrastar: o espaço de um terço que abre só no lugar novo, as vizinhas que deslizam, a lista
   solta que voa até o lugar, o Esc que a devolve e a rolagem do quadro na borda. */
Object.assign(KanbanBoard, {
  LIST_LAND: { duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },

  /* -------------------- O ESPAÇO -------------------- */
  // Abre o espaço em `parent`, antes de `anchor`; sem `parent`, só fecha. Quem se move de lugar é o layout, junto com a largura
  moveListPlaceholder(st, parent, anchor = null) {
    const gap = st.placeholderEl;
    if (!gap) return;
    const open = !!gap.parentNode;
    if (parent ? gap.parentNode === parent && gap.nextElementSibling === anchor : !open) return;
    const animate = this.canMoveCards();
    if (open) {
      // O que estava aberto se fecha onde está, e um igual abre no lugar novo
      const next = gap.cloneNode(false);
      st.placeholderEl = next;
      if (animate && gap.animate) {
        gap.classList.add("is-closing");
        this.removeAfter(gap, gap.animate(this.listGapFrames(gap).reverse(), { ...this.CARD_SLIDE, fill: "forwards" }));
      } else gap.remove();
    }
    if (!parent) return;
    const fresh = st.placeholderEl;
    parent.insertBefore(fresh, anchor);
    if (animate && fresh.animate) fresh.animate(this.listGapFrames(fresh), this.CARD_SLIDE);
  },

  // Fechado e aberto. A margem negativa desconta o vão que o espaço traz consigo
  listGapFrames(gap) {
    const width = gap.style.width, between = parseFloat(getComputedStyle(gap.parentNode).columnGap) || 0;
    return [
      { width: "0px", minWidth: "0px", flexBasis: "0px", borderLeftWidth: "0px", borderRightWidth: "0px", marginRight: `-${between}px`, opacity: 0 },
      { width, minWidth: width, flexBasis: width, borderLeftWidth: "2px", borderRightWidth: "2px", marginRight: "0px", opacity: 1 }
    ];
  },

  // O meio da lista sem os espaços abertos antes dela: decidir pelo que está na tela faria o destino ir e voltar
  listRestCenter(el, scroll) {
    const r = el.getBoundingClientRect();
    let shift = 0;
    scroll.querySelectorAll(".kanban-list-drop-placeholder").forEach(gap => {
      if (gap.compareDocumentPosition?.(el) & 4) shift += gap.getBoundingClientRect().width + (parseFloat(getComputedStyle(gap.parentNode).columnGap) || 0);
    });
    return r.left - shift + r.width / 2;
  },

  /* -------------------- SOLTAR -------------------- */
  listElKey(el) {
    if (el.dataset.kanbanSetFirst) return `set:${el.dataset.kanbanSetFirst}`;
    return el.dataset.kanbanListId ? `list:${el.dataset.kanbanListId}` : "new";
  },

  listEls() {
    return Array.from(document.querySelectorAll("#kanban-board-scroll :is(.kanban-set, .kanban-column[data-kanban-list-id], .kanban-new-list-box)"));
  },

  // Antes de desfazer o arraste, com tudo ainda no lugar. Devolve null se não há o que animar
  captureListDrop(st) {
    if (st.kind !== "list" || !st.ghostEl || !this.canMoveCards()) return null;
    const before = new Map(this.listEls().map(el => [this.listElKey(el), el.getBoundingClientRect()]));
    return { id: st.id, ghost: st.ghostEl, from: st.ghostEl.getBoundingClientRect(), before };
  },

  // O elemento que representa a lista arrastada: a coluna, ou o conjunto recolhido ou empilhado em que ela está
  draggedListEl(id) {
    const safe = CSS.escape(id);
    const column = document.querySelector(`#kanban-board-scroll [data-kanban-list-id="${safe}"]`);
    return column?.closest(".kanban-set.is-stack") || column || document.querySelector(`#kanban-board-scroll [data-kanban-set-first="${safe}"]`);
  },

  // Depois de redesenhar: as vizinhas saem de onde estavam, e a cópia voa até o lugar
  playListDrop(drop) {
    if (!drop) return;
    const target = this.draggedListEl(drop.id);
    const moved = new Map(); // conjunto → quanto ele andou, para não somar de novo nas colunas de dentro
    this.listEls().forEach(el => {
      const old = drop.before.get(this.listElKey(el));
      if (!old || el === target) return;
      const now = el.getBoundingClientRect();
      const holder = el.parentElement?.closest(".kanban-set");
      const carried = (holder && moved.get(holder)) || 0;
      const dx = old.left - now.left - carried;
      if (el.classList.contains("kanban-set")) moved.set(el, dx);
      if (Math.abs(dx) >= 1) this.runCardMotion(el, { transform: [`translateX(${dx}px)`, "none"] }, this.CARD_SLIDE);
    });
    this.flyListGhost(drop.ghost, drop.from, target);
  },

  // A cópia deixa a inclinação e vai até `target`, que só aparece na chegada. to: para onde ir, se não for onde ele está agora
  flyListGhost(ghost, from, target, to = target?.getBoundingClientRect()) {
    this.makeCloneInert(ghost);
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, transformOrigin: "0 0", transition: "none" });
    if (!to) {
      this.removeAfter(ghost, ghost.animate([{ opacity: 0.94 }, { opacity: 0 }], { ...this.LIST_LAND, fill: "forwards" }));
      return;
    }
    target?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], this.LIST_LAND.duration);
    this.removeAfter(ghost, ghost.animate([
      { transform: "rotate(1.5deg) scale(1.01)", width: `${ghost.offsetWidth}px` },
      { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) rotate(0deg) scale(1)`, width: `${to.width}px`, opacity: 1 }
    ], { ...this.LIST_LAND, fill: "forwards" }));
  },

  /* -------------------- DESISTIR -------------------- */
  // Esc ou toque interrompido: o espaço se fecha, a lista volta e nada muda
  cancelListDrag() {
    const st = this._dragState;
    if (!st?.active || st.kind !== "list") return false;
    this._dragState = null;
    this._suppressClickUntil = Date.now() + 250;
    // O botão do mouse pode continuar apertado: o clique de quando for solto também não vale
    window.addEventListener("pointerup", () => { this._suppressClickUntil = Date.now() + 250; }, { once: true, capture: true });
    document.body.classList.remove("kanban-dragging-active");
    st.groupTargetEl?.classList.remove("is-group-target");
    this.moveListPlaceholder(st, null);
    const source = st.sourceEl;
    const restore = () => source.classList.remove("is-dragging");
    if (!this.canMoveCards() || !st.ghostEl?.animate) {
      st.ghostEl?.remove();
      restore();
      return true;
    }
    // Se a rolagem levou a origem para fora da tela, o quadro volta junto
    const scroll = document.getElementById("kanban-board-scroll");
    const rect = source.getBoundingClientRect(), view = scroll?.getBoundingClientRect();
    let back = 0;
    if (view && (rect.right < view.left || rect.left > view.right)) {
      back = scroll.scrollLeft - st.scrollLeft;
      scroll.scrollTo({ left: st.scrollLeft, behavior: "smooth" });
    }
    const to = { left: rect.left + back, top: rect.top, width: rect.width };
    this.flyListGhost(st.ghostEl, st.ghostEl.getBoundingClientRect(), null, to);
    setTimeout(restore, this.LIST_LAND.duration);
    return true;
  },

  /* -------------------- ROLAGEM NA BORDA -------------------- */
  // Pixels por segundo: negativa na borda esquerda, positiva na direita, crescendo quanto mais perto
  listAutoScrollSpeed(rect, x, zone) {
    const speed = (into) => 900 * Math.min(1, into / zone) ** 2;
    if (x < rect.left + zone) return -speed(rect.left + zone - x);
    if (x > rect.right - zone) return speed(x - (rect.right - zone));
    return 0;
  },

  startListAutoScroll(st) {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) return;
    st.scrollLeft = scroll.scrollLeft;
    let before = null, rest = 0;
    const step = (now) => {
      if (this._dragState !== st) return;
      const seconds = before === null ? 0 : Math.min(0.05, (now - before) / 1000);
      before = now;
      const speed = st.lastX === undefined ? 0 : this.listAutoScrollSpeed(scroll.getBoundingClientRect(), st.lastX, st.pointerType === "touch" ? 56 : 80);
      rest = speed ? rest + speed * seconds : 0;
      const whole = Math.trunc(rest);
      if (whole) {
        rest -= whole;
        const left = scroll.scrollLeft;
        scroll.scrollLeft = left + whole;
        if (scroll.scrollLeft !== left) this.updateListDrag(st, st.lastX, st.lastY);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  // Para onde a lista iria com o ponteiro aqui: agrupar, sair da família ou mudar de lugar
  updateListDrag(st, x, y) {
    const stacking = this.updateListStackTarget(st, x, y);
    this.updateLeavingFamily(st, x, y, stacking);
    if (stacking) this.moveListPlaceholder(st, null);
    else this.updateListDropTarget(st, x);
  }
});
