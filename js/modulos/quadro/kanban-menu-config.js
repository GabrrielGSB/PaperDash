/* O menu do botão direito das listas, arrumado pela pessoa no editor de menus circulares: quais opções aparecem, em que
   ordem, e os atalhos delas. Guardado nas preferências do Quadro, em listMenu: { items, known, shortcuts }. */
Object.assign(KanbanBoard, {
  // Todas as opções que se podem arrumar. "off": vem oculta até a pessoa trazer no editor
  LIST_MENU_ENTRIES: [
    { id: "agrupar", label: "Agrupar listas", icon: "group" },
    { id: "recolher", label: "Colapsar ou expandir grupo", icon: "collapse" },
    { id: "nome", label: "Nome do grupo", icon: "name" },
    { id: "cor-grupo", label: "Cor do grupo", icon: "groupColor" },
    { id: "pai", label: "Tornar lista pai", icon: "parent" },
    { id: "excluir", label: "Excluir do agrupamento", icon: "leave" },
    { id: "cor-lista", label: "Cor da lista", icon: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M5 8h14"/>' },
    { id: "renomear", label: "Renomear lista", icon: "rename" },
    { id: "cartao", label: "Adicionar cartão", icon: "card" },
    { id: "novos-cartoes", label: "Padrão dos novos cartões", icon: "newTop" },
    { id: "minimizar", label: "Minimizar lista", icon: "minimize", off: true },
    { id: "esquerda", label: "Mover para a esquerda", icon: "left", off: true },
    { id: "direita", label: "Mover para a direita", icon: "right", off: true },
    { id: "limpar", label: "Limpar cartões", icon: "clear" },
    { id: "arquivar", label: "Arquivar lista", icon: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9M10 13h4"/>' },
    { id: "excluir-lista", label: "Excluir lista", icon: "trash" }
  ],

  // Os ids do menu que mudam conforme a situação, e a opção do editor a que pertencem
  listMenuEntryOf(actionId) {
    return { expandir: "recolher", "novos-checklist": "novos-cartoes", "page:cor": "cor-grupo", "page:pintar": "cor-lista", "excluir-listas": "excluir-lista" }[actionId] || actionId;
  },

  // Os escolhidos, na ordem da pessoa. Uma opção criada depois de ela salvar entra no fim, se não vier oculta
  visibleListMenu() {
    const saved = this.listMenu, all = this.LIST_MENU_ENTRIES;
    const shown = all.filter(e => !e.off).map(e => e.id);
    if (!saved) return shown;
    const items = saved.items.filter(id => all.some(e => e.id === id));
    return [...items, ...shown.filter(id => !saved.known.includes(id))];
  },

  arrangeListMenu(actions) {
    const order = this.visibleListMenu();
    // Abrir a lista minimizada não se oculta: fica junto das opções de cartão
    const rank = (a) => {
      if (a.id !== "expandir-lista") return order.indexOf(this.listMenuEntryOf(a.id));
      const at = Math.max(order.indexOf("cartao"), order.indexOf("novos-cartoes"));
      return at < 0 ? order.length : at + 0.5;
    };
    return actions.map(a => [a, rank(a)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([a]) => a);
  },

  openListMenuEditor() {
    if (typeof RadialMenuEditor === "undefined") return;
    this.closeSettingsPopover();
    this.selectLists([]); // um Delete dentro do editor não pode apagar o que está selecionado atrás
    const entry = (e) => ({ id: e.id, label: e.label, icon: e.icon === "groupColor" ? this.groupColorIcon("none") : this.LIST_MENU_ICONS[e.icon] || e.icon });
    const all = this.LIST_MENU_ENTRIES.map(entry);
    const defaults = all.filter((_, i) => !this.LIST_MENU_ENTRIES[i].off);
    RadialMenuEditor.open({
      ariaLabel: "Editor do menu das listas",
      allowAddSubmenu: false,
      editablePages: [{ id: "main", label: "Menu das listas" }],
      getDefaultPageItems: () => defaults,
      getSidebarTopItems: () => all,
      getCatalogMap: () => new Map(all.map(e => [e.id, e])),
      // Com 16 lugares, trazer uma opção oculta não obriga a tirar outra
      loadConfig: () => ({ sections: { main: { items: this.visibleListMenu(), maxItems: 16 } }, shortcuts: { ...this.listMenu?.shortcuts } }),
      saveConfig: (draft) => {
        this.listMenu = { items: [...draft.sections.main.items], known: all.map(e => e.id), shortcuts: { ...draft.shortcuts } };
        this.savePrefs();
      }
    });
  },

  // O atalho escolhido no editor vale para as listas selecionadas
  onListMenuShortcut(e) {
    const shortcuts = this.listMenu?.shortcuts;
    if (!shortcuts || e.repeat || APP.activeTab !== "quadro" || !this.kanban || !this.selectedListIds.size) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const open = (id) => document.getElementById(id)?.classList.contains("hidden") === false;
    if (open("confirm-modal") || open("kanban-card-modal") || document.getElementById("board-radial-editor-backdrop")) return;
    const keys = window.RadialShortcuts?.combo(e);
    const entry = keys && Object.keys(shortcuts).find(id => shortcuts[id] === keys);
    if (!entry) return;
    const ids = this.kanban.lists.filter(l => this.selectedListIds.has(l.id)).map(l => l.id);
    // As opções que abrem outra página da roda só existem com o menu aberto
    const action = this.listMenuActions(ids, ids[0], () => {}).find(a => this.listMenuEntryOf(a.id) === entry && !a.stay);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action.run({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  }
});
