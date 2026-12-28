/* Os filtros de cada lista, por etiqueta e por prioridade. Valem junto com os da barra do topo e, como eles, não são gravados. */
Object.assign(KanbanBoard, {
  // Etiqueta que foi excluída deixa de filtrar
  listFilter(listId) {
    const saved = this.listFilters[listId] || {};
    const label = this.kanban?.labels.find(l => l.id === saved.label) || null;
    const priority = saved.priority && this.PRIORITY_DEFS[saved.priority] ? saved.priority : null;
    return { label, priority };
  },

  hasListFilter(listId) {
    const { label, priority } = this.listFilter(listId);
    return !!(label || priority);
  },

  matchesListFilter(card) {
    const { label, priority } = this.listFilter(card.listId);
    return (!label || (card.labelIds || []).includes(label.id)) && (!priority || card.priority === priority);
  },

  // kind: "label" ou "priority" · value nulo mostra todos
  setListFilter(listId, kind, value) {
    this.listFilters[listId] = { ...this.listFilters[listId], [kind]: value };
    this.closeListFilterMenu();
    this.renderBoardColumns();
  },

  // Sem o aviso, um cartão que não combina com o filtro pareceria perdido
  warnIfListFilterHides(cardId) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card || !this.hasListFilter(card.listId) || this.matchesListFilter(card)) return;
    if (this.getGroupChildren(card.id).some(c => this.matchesListFilter(c))) return;
    showToast("O cartão está na lista, mas o filtro dela o esconde.", "info");
  },

  /* -------------------- BOTÕES E MENU -------------------- */
  buildListFilterButtonsHTML(listId) {
    const { label, priority } = this.listFilter(listId);
    const look = label ? this.labelColorAttrs(label.color) : null;
    const button = (kind, name, icon, cls, style) => `
      <button type="button" class="kanban-list-filter${cls === null ? "" : ` is-active ${cls}`}"${style ? ` style="${style}"` : ""}
        aria-haspopup="menu" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}"
        onclick="event.stopPropagation(); KanbanBoard.openListFilterMenu('${escapeHtml(listId)}', '${kind}', this)">${icon}</button>`;
    return button("label", label ? `Etiqueta: ${label.name}` : "Filtrar a lista por etiqueta", this.tagSvg(), label ? look.cls : null, look?.style)
      + button("priority", priority ? `Prioridade: ${this.PRIORITY_DEFS[priority].label}` : "Filtrar a lista por prioridade", this.flagSvg(), priority ? `kanban-prio-${priority}` : null);
  },

  closeListFilterMenu() {
    this._closeListFilterMenu?.();
  },

  openListFilterMenu(listId, kind, anchor) {
    const { label, priority } = this.listFilter(listId);
    const isLabel = kind === "label";
    const current = isLabel ? label?.id || null : priority;
    const options = isLabel
      ? [{ id: null, name: "Todas", mark: '<span class="kanban-filter-dot is-all" aria-hidden="true"></span>' },
        ...this.kanban.labels.map(l => ({ id: l.id, name: l.name, mark: `<span class="kanban-filter-dot" style="background-color:${this.labelDotHex(l.color)}" aria-hidden="true"></span>` }))]
      : [{ id: null, name: "Todas", mark: this.flagSvg("kanban-filter-flag is-all") },
        ...["high", "medium", "low"].map(id => ({ id, name: this.PRIORITY_DEFS[id].label, mark: this.flagSvg(`kanban-filter-flag is-${id}`) }))];

    const menu = this.openAnchoredMenu(anchor, "", `<div class="kanban-filter-menu-head">${isLabel ? "Etiqueta" : "Prioridade"} nesta lista</div>
      ${options.map((o, i) => `<button type="button" role="menuitemradio" aria-checked="${o.id === current}" data-index="${i}" class="kanban-filter-option${o.id === current ? " is-selected" : ""}">
        ${o.mark}<span class="kanban-filter-option-label">${escapeHtml(o.name)}</span>${this.checkSvg()}</button>`).join("")}
      ${options.length > 1 ? "" : '<div class="kanban-filter-empty">Nenhuma etiqueta criada.</div>'}`);
    menu?.addEventListener("click", (e) => {
      e.stopPropagation();
      const option = options[e.target.closest("[data-index]")?.dataset.index];
      if (option) this.setListFilter(listId, kind, option.id);
    });
  },

  // Menu preso a um botão, usado pelos filtros e pelo arquivo. Clicar de novo no botão fecha, e aí não devolve nada
  openAnchoredMenu(anchor, cls, html) {
    const again = this._listFilterAnchor === anchor;
    this.closeListFilterMenu();
    if (again) return null;
    this.closeWorkspacePopovers();
    const menu = document.createElement("div");
    menu.className = `kanban-filter-menu kanban-list-filter-menu ${cls}`;
    menu.setAttribute("role", "menu");
    menu.innerHTML = html;
    // Fora da lista, que cortaria o menu, mas dentro do quadro, para seguir o "Efeito 3D"
    document.getElementById("kanban-workspace").appendChild(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)))}px`;
    menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, r.bottom + 8)))}px`;

    const outside = (e) => {
      if (!menu.contains(e.target) && !anchor.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
      anchor.focus();
    };
    const close = () => {
      menu.remove();
      anchor.setAttribute("aria-expanded", "false");
      this._closeListFilterMenu = this._listFilterAnchor = null;
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", outside);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", outside, { passive: true });
    anchor.setAttribute("aria-expanded", "true");
    this._closeListFilterMenu = close;
    this._listFilterAnchor = anchor;
    return menu;
  }
});
