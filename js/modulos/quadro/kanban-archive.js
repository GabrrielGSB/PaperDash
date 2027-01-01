/* O arquivo de listas: saem do quadro com os cartões, sem serem excluídas, e voltam quando a pessoa quiser.
   Ficam em kanban.archived: { archivedAt, index, list, cards, group }, com o lugar e o grupo que a lista tinha. */
Object.assign(KanbanBoard, {
  ARCHIVE_ICON: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 002 2h10a2 2 0 002-2V9M10 13h4"/>',

  // Do banco ou de um backup: fica só o que dá para restaurar
  cleanArchive(archived) {
    return (Array.isArray(archived) ? archived : []).filter(a => a?.list && typeof a.list.id === "string" && a.list.id).map(a => ({
      archivedAt: typeof a.archivedAt === "string" ? a.archivedAt : "",
      index: Number.isInteger(a.index) && a.index >= 0 ? a.index : 0,
      list: a.list,
      cards: (Array.isArray(a.cards) ? a.cards : []).filter(c => c && typeof c === "object" && c.id),
      group: a.group?.id ? a.group : null
    }));
  },

  archiveLists(ids) {
    const gone = new Set(ids), kanban = this.kanban;
    const archivedAt = new Date().toISOString();
    const entries = kanban.lists.flatMap((list, index) => {
      if (!gone.has(list.id)) return [];
      const group = this.listGroupById(list.groupId);
      return [{ archivedAt, index, list, cards: kanban.cards.filter(c => c.listId === list.id), group: group && { ...group } }];
    });
    if (!entries.length) return;
    kanban.archived.unshift(...entries);
    kanban.lists = kanban.lists.filter(l => !gone.has(l.id));
    kanban.cards = kanban.cards.filter(c => !gone.has(c.listId));
    this.selectedListIds = new Set();
    this.selectedCardIds = new Set([...(this.selectedCardIds || [])].filter(id => kanban.cards.some(c => c.id === id)));
    if (gone.has(this.addingCardListId)) this.addingCardListId = null;
    this.tidyListGroups();
    this.commitListChange();
    this.syncArchiveButton();
    showToast(entries.length === 1 ? `Lista "${entries[0].list.title}" arquivada.` : `${entries.length} listas arquivadas.`, "success");
  },

  // Voltam para o lugar de antes. O grupo é refeito se ainda existe ou se duas listas dele voltam juntas
  restoreLists(ids) {
    const back = this.kanban.archived.filter(a => ids.includes(a.list.id)).sort((a, b) => a.index - b.index);
    if (!back.length) return;
    this.kanban.archived = this.kanban.archived.filter(a => !back.includes(a));
    for (const { index, list, cards, group } of back) {
      if (group && !this.listGroupById(group.id)) this.kanban.listGroups.push({ ...group });
      list.groupCollapsed = false;
      this.kanban.lists.splice(Math.min(index, this.kanban.lists.length), 0, list);
      this.kanban.cards.push(...cards);
    }
    // Se o grupo está recolhido, quem volta se junta a ele, e não abre o conjunto no meio
    for (const id of new Set(back.map(a => a.list.groupId).filter(Boolean))) {
      const kept = this.kanban.lists.find(l => l.groupId === id && l.groupCollapsed);
      if (kept) this.gatherListGroup(this.listGroupById(id), kept.id);
    }
    this.kanban = this.normalizeRecord(this.kanban, this.kanban.kanban_id);
    this.commitListChange();
    this.syncArchiveButton();
    showToast(back.length === 1 ? `Lista "${back[0].list.title}" restaurada.` : `${back.length} listas restauradas.`, "success");
  },

  promptDeleteArchived(listId) {
    const entry = this.kanban.archived.find(a => a.list.id === listId);
    const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn");
    if (!entry || !text || !btn) return;
    text.textContent = `Excluir de vez a lista arquivada "${entry.list.title}"${entry.cards.length ? ` e seus ${entry.cards.length} cartão(ões)` : ""}?`;
    btn.onclick = () => {
      closeModal("confirm-modal");
      this.rememberDeletion({ archivedId: listId });
      this.kanban.archived = this.kanban.archived.filter(a => a !== entry);
      this.scheduleSave();
      this.syncArchiveButton();
      showToast("Lista arquivada excluída.", "info");
    };
    this.openDeleteConfirm();
  },

  /* -------------------- BOTÃO E PAINEL -------------------- */
  buildArchiveButtonHTML() {
    const count = this.kanban?.archived.length || 0;
    const name = count ? `Listas arquivadas (${count})` : "Listas arquivadas";
    return `
      <button type="button" id="kanban-archive-btn" onclick="event.stopPropagation(); KanbanBoard.openArchive(this)"
        aria-haspopup="dialog" title="${name}" aria-label="${name}" class="kanban-filter-btn">
        <svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${this.ARCHIVE_ICON}</svg>
        ${count ? `<span class="kanban-archive-badge" aria-hidden="true">${count}</span>` : ""}
      </button>`;
  },

  syncArchiveButton() {
    const btn = document.getElementById("kanban-archive-btn");
    if (btn) btn.outerHTML = this.buildArchiveButtonHTML();
  },

  buildArchiveHTML() {
    const archived = this.kanban.archived;
    if (!archived.length) return '<div class="kanban-filter-menu-head">Listas arquivadas</div><div class="kanban-filter-empty">Nada arquivado. Clique com o botão direito em uma lista e escolha Arquivar.</div>';
    const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    return `
      <div class="kanban-archive-head"><span class="kanban-filter-menu-head">Listas arquivadas</span>
        ${archived.length > 1 ? '<button type="button" data-archive="all" class="kanban-archive-all">Restaurar todas</button>' : ""}</div>
      ${archived.map(({ list, cards, archivedAt }, i) => {
        const when = new Date(archivedAt), title = escapeHtml(list.title || "Lista");
        const day = Number.isNaN(when.getTime()) ? "" : ` · ${when.toLocaleDateString("pt-BR")}`;
        return `<div class="kanban-archive-item">
          <div class="kanban-archive-text"><b>${title}</b><span>${cards.length} ${cards.length === 1 ? "cartão" : "cartões"}${day}</span></div>
          <button type="button" data-archive="restore" data-index="${i}" title="Restaurar" aria-label="Restaurar ${title}">${icon('<path d="M4 9h11a5 5 0 010 10h-4M8 5L4 9l4 4"/>')}</button>
          <button type="button" data-archive="delete" data-index="${i}" class="is-danger" title="Excluir de vez" aria-label="Excluir de vez ${title}">${icon(this.LIST_MENU_ICONS.trash)}</button>
        </div>`;
      }).join("")}`;
  },

  openArchive(anchor) {
    const menu = this.openAnchoredMenu(anchor, "kanban-archive-menu", this.buildArchiveHTML());
    if (!menu) return;
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "Listas arquivadas");
    menu.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-archive]");
      if (!btn) return;
      const id = this.kanban.archived[btn.dataset.index]?.list.id;
      if (btn.dataset.archive === "delete") {
        this.closeListFilterMenu();
        this.promptDeleteArchived(id);
        return;
      }
      this.restoreLists(btn.dataset.archive === "all" ? this.kanban.archived.map(a => a.list.id) : [id]);
      if (this.kanban.archived.length) menu.innerHTML = this.buildArchiveHTML();
      else this.closeListFilterMenu();
    });
  }
});
