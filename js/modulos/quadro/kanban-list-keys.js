/* As setas do teclado movem as listas selecionadas, uma casa por vez. Quem não tem para onde ir bate no limite, ou na vizinha, e volta. */
Object.assign(KanbanBoard, {
  LIST_BUMP_MS: 240,

  onListArrowKey(e) {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!delta || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (!this.selectedListIds.size || this._closeListRadial || !this.boardKeyIsOurs(e)) return;
    e.preventDefault();
    e.stopPropagation(); // com um PDF ao lado, a mesma tecla passaria a página dele
    // Com a tecla presa, um passo por animação; toques soltos valem todos
    if (e.repeat && Date.now() < (this._listStepUntil || 0)) return;
    this._listStepUntil = Date.now() + this.LIST_BUMP_MS;
    this.stepSelectedLists(delta);
  },

  /* Começa por quem está mais perto do limite. Trocar só com quem não está selecionado mantém a ordem da seleção
     e, se ela está alternada, a distância entre as listas. Devolve as que ficaram, da mais perto do limite para a mais longe */
  shiftSelectedUnits(units, delta) {
    const selected = (u) => u.some(l => this.selectedListIds.has(l.id));
    const blocked = [];
    for (let i = delta > 0 ? units.length - 1 : 0; units[i]; i -= delta) {
      if (!selected(units[i])) continue;
      const next = units[i + delta];
      if (!next || selected(next)) blocked.push(units[i]);
      else [units[i], units[i + delta]] = [next, units[i]];
    }
    return blocked;
  },

  stepSelectedLists(delta) {
    const units = this.listUnits(), order = units.flat().map(l => l.id).join();
    const animate = this.canMoveCards();
    const before = animate ? new Map(units.map(u => [u[0].id, this.listUnitEl(u)?.getBoundingClientRect()])) : null;
    const blocked = this.shiftSelectedUnits(units, delta);
    const moved = units.flat().map(l => l.id).join() !== order;
    if (moved) {
      this.kanban.lists = units.flat();
      this.tidyListGroups();
      this.commitListChange();
      this.revealSelectedLists(delta);
      if (animate) this.slideListsFrom(before);
    }
    if (animate) this.bumpLists(blocked, delta);
  },

  // A coluna, ou o conjunto inteiro se as listas estão recolhidas nele
  listUnitEl(unit) {
    const id = CSS.escape(unit[0].id);
    return document.querySelector(unit.length > 1
      ? `#kanban-board-scroll [data-kanban-set-first="${id}"]`
      : `#kanban-board-scroll [data-kanban-list-id="${id}"]`);
  },

  slideListsFrom(before) {
    const sets = new Map(); // o conjunto aberto, ou a própria lista → quem está nele
    this.listUnits().forEach(unit => {
      const el = this.listUnitEl(unit), from = before.get(unit[0].id);
      if (!el || !from) return;
      const item = { el, dx: from.left - el.getBoundingClientRect().left, top: unit.some(l => this.selectedListIds.has(l.id)) };
      const holder = el.closest(".kanban-set") || el;
      sets.set(holder, [...(sets.get(holder) || []), item]);
    });
    const slide = (el, dx, top) => {
      if (Math.abs(dx) >= 1) this.runCardMotion(el, { transform: [`translateX(${dx}px)`, "none"], zIndex: top ? [2, 2] : [1, 1] }, this.CARD_SLIDE);
    };
    sets.forEach((items, holder) => {
      // Todas andaram igual: vai o conjunto, com a borda
      if (items.every(i => Math.abs(i.dx - items[0].dx) < 1)) slide(holder, items[0].dx, items.some(i => i.top));
      else items.forEach(i => slide(i.el, i.dx, i.top));
    });
  },

  // A primeira bate no limite; a seguinte bate nela um instante depois
  bumpLists(blocked, delta) {
    blocked.forEach((unit, i) => {
      const el = this.listUnitEl(unit);
      if (!el) return;
      this.stopCardMotion(el);
      this.runCardMotion(el, [
        { transform: "none", easing: "ease-in" },
        { transform: `translateX(${12 * delta}px)`, offset: 0.4, easing: "ease-out" },
        { transform: `translateX(${-4 * delta}px)`, offset: 0.75, easing: "ease-in-out" },
        { transform: "none" }
      ], { duration: this.LIST_BUMP_MS, delay: Math.min(i, 4) * 45 });
    });
  },

  // O quadro acompanha a lista que vai na frente, se ela sair da tela. Chamada antes do deslize, que mudaria as medidas
  revealSelectedLists(delta) {
    const scroll = document.getElementById("kanban-board-scroll");
    const chosen = this.listUnits().filter(u => u.some(l => this.selectedListIds.has(l.id)));
    const el = scroll && chosen.length && this.listUnitEl(delta > 0 ? chosen[chosen.length - 1] : chosen[0]);
    if (!el) return;
    const r = el.getBoundingClientRect(), view = scroll.getBoundingClientRect(), room = 20;
    let by = Math.max(0, r.right + room - view.right);
    if (r.left - by < view.left + room) by = r.left - room - view.left; // não cabe inteira, ou está à esquerda da tela
    const to = Math.max(0, Math.min(scroll.scrollWidth - scroll.clientWidth, scroll.scrollLeft + by));
    if (Math.abs(to - scroll.scrollLeft) < 1) return;
    if (this.canMoveCards()) this.glideBoard(scroll, to);
    else scroll.scrollLeft = to;
  }
});
