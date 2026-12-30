/* Os filtros de cada lista, por etiqueta e por prioridade. Valem junto com os da barra do topo e, como eles, não são gravados. */
Object.assign(KanbanBoard, {
  // Etiqueta que foi excluída deixa de filtrar
  listFilter(listId) {
    const saved = this.listFilters[listId] || {};
    const labels = (this.kanban?.labels || []).filter(l => saved.label?.includes(l.id));
    const priority = saved.priority && this.PRIORITY_DEFS[saved.priority] ? saved.priority : null;
    return { labels, priority };
  },

  hasListFilter(listId) {
    const { labels, priority } = this.listFilter(listId);
    return !!(labels.length || priority);
  },

  matchesListFilter(card) {
    const { labels, priority } = this.listFilter(card.listId);
    return labels.every(l => (card.labelIds || []).includes(l.id)) && (!priority || card.priority === priority);
  },

  // kind: "label" ou "priority" · value nulo mostra todos
  setListFilter(listId, kind, value) {
    this.listFilters[listId] = { ...this.listFilters[listId], [kind]: kind === "label" && value ? [value] : value };
    this.closeListFilterMenu();
    this.renderBoardColumns();
  },

  // Ctrl e clique: põe ou tira uma etiqueta. O cartão precisa ter todas as escolhidas
  toggleListFilterLabel(listId, labelId) {
    const ids = this.listFilter(listId).labels.map(l => l.id);
    const label = ids.includes(labelId) ? ids.filter(id => id !== labelId) : [...ids, labelId];
    this.listFilters[listId] = { ...this.listFilters[listId], label };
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
    const { labels, priority } = this.listFilter(listId);
    const look = labels.length ? this.labelColorAttrs(labels[0].color) : null;
    const button = (kind, name, icon, cls, style) => `
      <button type="button" class="kanban-list-filter${cls === null ? "" : ` is-active ${cls}`}"${style ? ` style="${style}"` : ""}
        data-list-filter="${kind}" aria-haspopup="menu" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}"
        onclick="event.stopPropagation(); KanbanBoard.openListFilterMenu('${escapeHtml(listId)}', '${kind}', this)">${icon}</button>`;
    return button("label", look ? `${labels.length > 1 ? "Etiquetas" : "Etiqueta"}: ${labels.map(l => l.name).join(", ")}` : "Filtrar a lista por etiqueta", this.tagSvg(), look ? look.cls : null, look?.style)
      + button("priority", priority ? `Prioridade: ${this.PRIORITY_DEFS[priority].label}` : "Filtrar a lista por prioridade", this.flagSvg(), priority ? `kanban-prio-${priority}` : null);
  },

  closeListFilterMenu() {
    this._closeListFilterMenu?.();
  },

  openListFilterMenu(listId, kind, anchor) {
    const isLabel = kind === "label";
    const isSelected = (id) => {
      const { labels, priority } = this.listFilter(listId);
      if (!isLabel) return id === priority;
      return id ? labels.some(l => l.id === id) : !labels.length;
    };
    const options = isLabel
      ? [{ id: null, name: "Todas", mark: '<span class="kanban-filter-dot is-all" aria-hidden="true"></span>' },
        ...this.kanban.labels.map(l => ({ id: l.id, name: l.name, mark: `<span class="kanban-filter-dot" style="background-color:${this.labelDotHex(l.color)}" aria-hidden="true"></span>` }))]
      : [{ id: null, name: "Todas", mark: this.flagSvg("kanban-filter-flag is-all") },
        ...["high", "medium", "low"].map(id => ({ id, name: this.PRIORITY_DEFS[id].label, mark: this.flagSvg(`kanban-filter-flag is-${id}`) }))];

    const menu = this.openAnchoredMenu(anchor, "", `<div class="kanban-filter-menu-head">${isLabel ? "Etiqueta" : "Prioridade"} nesta lista</div>
      ${options.map((o, i) => `<button type="button" role="${isLabel ? "menuitemcheckbox" : "menuitemradio"}" aria-checked="${isSelected(o.id)}" data-index="${i}" class="kanban-filter-option${isSelected(o.id) ? " is-selected" : ""}">
        ${o.mark}<span class="kanban-filter-option-label">${escapeHtml(o.name)}</span>${this.checkSvg()}</button>`).join("")}
      ${options.length > 1 ? "" : '<div class="kanban-filter-empty">Nenhuma etiqueta criada.</div>'}`);
    menu?.addEventListener("click", (e) => {
      e.stopPropagation();
      const option = options[e.target.closest("[data-index]")?.dataset.index];
      if (!option) return;
      if (!isLabel || !option.id || !(e.ctrlKey || e.metaKey)) {
        this.setListFilter(listId, kind, option.id);
        return;
      }
      // O menu fica aberto para escolher mais; o botão foi redesenhado com a lista
      this.toggleListFilterLabel(listId, option.id);
      menu.querySelectorAll("[data-index]").forEach(el => {
        const on = isSelected(options[el.dataset.index].id);
        el.classList.toggle("is-selected", on);
        el.setAttribute("aria-checked", String(on));
      });
      const button = document.querySelector(`[data-kanban-list-id="${CSS.escape(listId)}"] [data-list-filter="label"]`);
      if (button) {
        button.setAttribute("aria-expanded", "true");
        this._listFilterAnchor = button;
      }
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

    // O botão pode ser trocado por outro com o menu aberto, quando a lista é redesenhada
    const outside = (e) => {
      if (!menu.contains(e.target) && !this._listFilterAnchor.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      const button = this._listFilterAnchor;
      close();
      button.focus();
    };
    const close = () => {
      menu.remove();
      this._listFilterAnchor.setAttribute("aria-expanded", "false");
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
