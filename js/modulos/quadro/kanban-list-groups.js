/* Grupos de listas: selecionar, agrupar, recolher e o desenho das listas unidas.
   Cada lista guarda groupId e groupCollapsed; o nome e a cor do grupo ficam em kanban.listGroups. */
Object.assign(KanbanBoard, {
  /* -------------------- REGRAS -------------------- */
  listGroupById(groupId) {
    return (groupId && this.kanban?.listGroups?.find(g => g.id === groupId)) || null;
  },

  // Listas vizinhas do mesmo grupo formam um bloco. As recolhidas e as abertas não se misturam
  listBlocks(lists = this.kanban?.lists || []) {
    const blocks = [];
    lists.forEach(list => {
      const groupId = list.groupId || null;
      const collapsed = !!(groupId && list.groupCollapsed);
      const last = blocks[blocks.length - 1];
      if (groupId && last && last.groupId === groupId && last.collapsed === collapsed) last.lists.push(list);
      else blocks.push({ groupId, collapsed, lists: [list] });
    });
    return blocks;
  },

  listBlockOf(listId) {
    return this.listBlocks().find(b => b.lists.some(l => l.id === listId)) || null;
  },

  // Põe em ordem o que veio do banco, de um backup ou de uma mudança: grupo com uma lista só deixa de existir
  tidyListGroups(record = this.kanban) {
    const groups = (Array.isArray(record.listGroups) ? record.listGroups : [])
      .filter(g => g && typeof g.id === "string" && g.id)
      .map(g => ({
        id: g.id,
        name: String(g.name || "").trim() || "Grupo",
        color: this.isHexColor(g.color) ? g.color.trim().toLowerCase() : ColorPicker.COLORS[0].hex,
        ...(typeof g.parentId === "string" && g.parentId ? { parentId: g.parentId } : {})
      }));
    record.listGroups = groups.filter(g => record.lists.filter(l => l.groupId === g.id).length > 1);
    const valid = new Set(record.listGroups.map(g => g.id));
    record.lists.forEach(l => {
      if (l.groupId && valid.has(l.groupId)) return;
      delete l.groupId;
      delete l.groupCollapsed;
    });
    // Sem a lista pai, que saiu ou foi excluída, a primeira filha assume
    record.listGroups.forEach(g => {
      const members = record.lists.filter(l => l.groupId === g.id);
      if (g.parentId && !members.some(l => l.id === g.parentId)) g.parentId = members[0].id;
    });
    this.listBlocks(record.lists).forEach(b => {
      if (!b.collapsed) return;
      const parentId = record.listGroups.find(g => g.id === b.groupId).parentId;
      if (b.lists.length < 2 || (parentId && !b.lists.some(l => l.id === parentId))) b.lists.forEach(l => { l.groupCollapsed = false; });
    });
    return record;
  },

  // Com parentId, o grupo é uma família: lista pai e filhas (kanban-list-family.js)
  newListGroup(parentId = null) {
    const groups = this.kanban.listGroups ||= [];
    const names = new Set(groups.map(g => g.name));
    let n = 1;
    while (names.has(`Grupo ${n}`)) n++;
    const colors = this.groupPalette();
    const color = colors.find(c => !groups.some(g => g.color === c)) || colors[groups.length % colors.length];
    const group = { id: this.genId("grp"), name: `Grupo ${n}`, color, ...(parentId ? { parentId } : {}) };
    groups.push(group);
    return group;
  },

  // Uma lista solta entra no grupo que já estiver na seleção; sem nenhum, nasce um grupo novo
  groupLists(ids) {
    const lists = this.kanban.lists.filter(l => ids.includes(l.id));
    if (lists.length < 2) return null;
    const group = this.listGroupById(lists.find(l => l.groupId)?.groupId) || this.newListGroup();
    const stacked = group.parentId && this.kanban.lists.some(l => l.groupId === group.id && l.groupCollapsed);
    lists.forEach(l => {
      if (l.groupId === group.id) return;
      l.groupId = group.id;
      l.groupCollapsed = false;
    });
    if (stacked) this.gatherListGroup(group, group.parentId);
    this.tidyListGroups();
    return group;
  },

  // Quem sai do meio de um bloco vai para depois dele, para as outras continuarem unidas
  ungroupLists(ids) {
    this.kanban.lists = this.listBlocks().flatMap(block => {
      const out = block.groupId ? block.lists.filter(l => ids.includes(l.id)) : [];
      if (!out.length) return block.lists;
      const stay = block.lists.filter(l => !ids.includes(l.id));
      const first = block.lists.findIndex(l => !ids.includes(l.id));
      const before = first < 0 ? block.lists : block.lists.slice(0, first);
      const after = out.filter(l => !before.includes(l));
      out.forEach(l => {
        delete l.groupId;
        delete l.groupCollapsed;
      });
      return [...before, ...stay, ...after];
    });
    this.tidyListGroups();
  },

  // beforeId nulo leva para o fim
  moveListsBefore(ids, beforeId) {
    const moved = this.kanban.lists.filter(l => ids.includes(l.id));
    const rest = this.kanban.lists.filter(l => !ids.includes(l.id));
    const at = beforeId ? rest.findIndex(l => l.id === beforeId) : -1;
    rest.splice(at < 0 ? rest.length : at, 0, ...moved);
    this.kanban.lists = rest;
    this.tidyListGroups();
  },

  commitListChange() {
    this.scheduleSave();
    this.renderBoardColumns();
  },

  /* -------------------- SELEÇÃO -------------------- */
  // As listas sob o ponto clicado: uma coluna, ou todas as de um grupo recolhido
  listIdsAt(target) {
    const col = target.closest?.("#kanban-board-scroll [data-kanban-list-id]");
    if (col) return col.closest(".is-stack") ? this.draggedListIds(col.dataset.kanbanListId) : [col.dataset.kanbanListId];
    const set = target.closest?.("#kanban-board-scroll .kanban-set.is-collapsed");
    return set ? this.listBlockOf(set.dataset.kanbanSetFirst)?.lists.map(l => l.id) || [] : [];
  },

  selectLists(ids) {
    this.selectedListIds = new Set(ids);
    if (this.selectedCardIds.size && this.selectedListIds.size) this.selectCards([]);
    document.querySelectorAll("#kanban-board-scroll :is([data-kanban-list-id], .kanban-set.is-collapsed)").forEach(el => {
      el.classList.toggle("is-selected", this.selectedListIds.has(el.dataset.kanbanListId || el.dataset.kanbanSetFirst));
    });
  },

  // Roda antes dos cliques dos botões e cartões: com o Ctrl, o cartão inteiro serve para selecionar, e a lista em volta dele também
  onBoardClickCapture(e) {
    if (APP.activeTab !== "quadro" || !this.kanban || Date.now() < this._suppressClickUntil) return;
    if (!e.target.closest?.("#kanban-board-scroll")) return;
    if (e.target.closest("input, textarea, select, .kanban-new-list-box")) return;
    const ids = this.listIdsAt(e.target);
    if (e.ctrlKey || e.metaKey) {
      if (!ids.length) return;
      const cardEl = e.target.closest("[data-kanban-card-id]");
      if (cardEl) {
        e.preventDefault();
        e.stopPropagation();
        this.toggleCardSelected(cardEl.dataset.kanbanCardId);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const next = new Set(this.selectedListIds);
      const remove = next.has(ids[0]);
      ids.forEach(id => (remove ? next.delete(id) : next.add(id)));
      this.selectLists(next);
      return;
    }
    if (this.selectedCardIds.size) this.selectCards([]);
    if (!ids.length) {
      if (this.selectedListIds.size) this.selectLists([]);
      return;
    }
    if (e.target.closest(".kanban-card, .kanban-set.is-collapsed")) return;
    if (e.target.closest("button") && !e.target.closest(".kanban-list-title, .kanban-list-mini")) return;
    this.selectLists(ids);
    // Dois cliques no corpo da lista a minimizam. No título eles renomeiam, e nos cartões e botões nada muda
    const column = e.detail === 2 && !e.target.closest("button, a") && e.target.closest(".kanban-column[data-kanban-list-id]");
    if (column) this.toggleListMinimized(column.dataset.kanbanListId, true);
  },

  // Um clique seleciona; dois cliques, ou Enter pelo teclado, renomeiam
  onListTitleClick(e, listId) {
    if (e.detail !== 1) this.beginEditListTitle(listId);
  },

  /* -------------------- DESENHO -------------------- */
  // columns: o HTML de cada lista, na ordem de kanban.lists
  joinListBlocksHTML(columns, filtering) {
    let at = 0;
    return this.listBlocks().map(block => {
      const own = columns.slice(at, at += block.lists.length);
      const html = own.join("");
      const group = this.listGroupById(block.groupId);
      if (!group || block.lists.length < 2) return html;
      const first = escapeHtml(block.lists[0].id);
      // A busca abre o grupo que tem resultados, sem mudar o que está guardado
      const found = filtering && block.lists.some(l => l.id !== group.parentId && this.getListCards(l.id, true).length);
      if (block.collapsed && !found && group.parentId) {
        return this.buildListStackHTML(block, group, first, own[block.lists.findIndex(l => l.id === group.parentId)]);
      }
      if (block.collapsed && !found) return this.buildCollapsedSetHTML(block, group, first);
      return `
        <div class="kanban-set" data-kanban-set-first="${first}" style="--kb-set:${group.color}">
          ${group.parentId ? "" : `<button type="button" class="kanban-set-name" title="Mudar o nome do grupo"
            onclick="KanbanBoard.openGroupNameEditor('${escapeHtml(group.id)}', event.clientX, event.clientY)">${escapeHtml(group.name)}</button>`}
          <div class="kanban-set-lists">${html}</div>
        </div>`;
    }).join("");
  },

  buildCollapsedSetHTML(block, group, first) {
    const ids = new Set(block.lists.map(l => l.id));
    const cards = this.kanban.cards.filter(c => ids.has(c.listId)).length;
    const selected = this.selectedListIds.has(block.lists[0].id);
    return `
      <div class="kanban-set is-collapsed${selected ? " is-selected" : ""}" data-kanban-set-first="${first}" style="--kb-set:${group.color}">
        <button type="button" class="kanban-set-open" aria-expanded="false" title="Expandir o grupo"
          onclick="KanbanBoard.toggleListSet('${first}', false)">
          <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/></svg>
          <span class="kanban-set-title">${escapeHtml(group.name)}</span>
          <span class="kanban-set-count">${block.lists.length} listas · ${cards} ${cards === 1 ? "cartão" : "cartões"}</span>
          <span class="kanban-set-members">${block.lists.map(l => `<span data-kanban-set-list="${escapeHtml(l.id)}">${escapeHtml(l.title)}</span>`).join("")}</span>
        </button>
      </div>`;
  },

  /* -------------------- SOLTAR UM CARTÃO NO GRUPO RECOLHIDO -------------------- */
  // Com um cartão por cima, o grupo mostra só os nomes das listas. Devolve true se o cartão está sobre um grupo
  updateSetDropTarget(st, clientX, clientY) {
    const setEl = Array.from(document.querySelectorAll("#kanban-board-scroll .kanban-set.is-collapsed")).find(el => {
      const r = el.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right;
    }) || null;
    if (st.setEl !== setEl) {
      this.clearSetDropTarget(st);
      st.setEl = setEl;
      setEl?.classList.add("is-choosing-list");
      st.ghostEl?.classList.toggle("is-over-set", !!setEl);
    }
    if (!setEl) return false;

    // Entre dois nomes, ou fora deles, vale o mais próximo
    let nameEl = null, best = Infinity;
    setEl.querySelectorAll("[data-kanban-set-list]").forEach(el => {
      const r = el.getBoundingClientRect();
      const distance = Math.max(r.top - clientY, clientY - r.bottom, 0);
      if (distance < best) {
        best = distance;
        nameEl = el;
      }
    });
    if (st.setNameEl !== nameEl) {
      st.setNameEl?.classList.remove("is-drop-target");
      nameEl?.classList.add("is-drop-target");
      st.setNameEl = nameEl;
    }
    st.targetListId = nameEl?.dataset.kanbanSetList || null;
    st.targetIndex = 0;
    return true;
  },

  clearSetDropTarget(st) {
    st.setNameEl?.classList.remove("is-drop-target");
    st.setEl?.classList.remove("is-choosing-list");
    st.ghostEl?.classList.remove("is-over-set");
    st.setEl = st.setNameEl = null;
  },

  /* -------------------- RECOLHER E EXPANDIR -------------------- */
  toggleListSet(listId, collapsed) {
    if (Date.now() < this._suppressClickUntil) return;
    const block = this.listBlockOf(listId);
    const family = this.listGroupById(block?.groupId)?.parentId;
    // A família se junta para recolher; um grupo comum precisa já estar lado a lado
    if (!block?.groupId || (!family && block.lists.length < 2) || block.collapsed === collapsed) return;
    const find = (b) => document.querySelector(`#kanban-board-scroll [data-kanban-set-first="${CSS.escape(b.lists[0].id)}"]`);
    const old = find(block);
    const scroll = document.getElementById("kanban-board-scroll");
    const before = old && {
      rect: old.getBoundingClientRect(),
      clone: old.cloneNode(true),
      tops: [...old.querySelectorAll(".kanban-cards-list")].map(el => el.scrollTop),
      scrollLeft: scroll.scrollLeft
    };
    if (family && collapsed) {
      this.gatherListGroup(this.listGroupById(block.groupId), listId);
      this.tidyListGroups();
    } else {
      block.lists.forEach(l => { l.groupCollapsed = collapsed; });
    }
    if (block.lists.some(l => l.id === this.addingCardListId)) this.addingCardListId = null;
    if (block.lists.some(l => l.id === this.editingListTitleId)) this.editingListTitleId = null;
    this.selectedListIds = new Set();
    this.commitListChange();
    if (before) this.animateListSet(before, find(this.listBlockOf(listId)), collapsed, scroll);
  },

  // A cópia do estado anterior só serve para ver: não pode ser achada por quem procura listas e cartões
  makeCloneInert(clone) {
    [clone, ...clone.querySelectorAll("*")].forEach(node => {
      node.removeAttribute("id");
      Object.keys(node.dataset).filter(k => k.startsWith("kanban")).forEach(k => delete node.dataset[k]);
    });
    clone.setAttribute("aria-hidden", "true");
    clone.inert = true;
  },

  // As listas se empilham sob a primeira (ou saem de trás dela) enquanto o conjunto muda de tamanho
  animateListSet({ rect, clone, tops, scrollLeft }, el, collapsing, scroll) {
    if (!el?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = el.getBoundingClientRect();
    const timing = { duration: 480, easing: "cubic-bezier(0.45, 0, 0.2, 1)" };

    this.makeCloneInert(clone);
    clone.classList.add("kanban-set-leaving");
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    el.classList.add("is-animating");
    el.appendChild(clone);
    clone.querySelectorAll(".kanban-cards-list").forEach((host, i) => { host.scrollTop = tops[i] || 0; });

    const columns = [...(collapsing ? clone : el).querySelectorAll(collapsing ? ".kanban-column" : ":scope > .kanban-set-lists > .kanban-column")];
    columns.forEach((col, i) => {
      const folded = { transform: `translateX(${columns[0].offsetLeft - col.offsetLeft}px)` };
      col.style.zIndex = String(col.classList.contains("is-parent-list") ? columns.length + 1 : columns.length - i);
      col.animate(collapsing ? [{ transform: "none" }, folded] : [folded, { transform: "none" }], { ...timing, fill: "both" });
    });
    clone.animate(collapsing
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }]
      : [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { ...timing, fill: "forwards" });
    const size = (r) => ({ width: `${r.width}px`, height: `${r.height}px` });
    const resize = el.animate([size(rect), size(now)], timing);
    // Agora há de novo a largura de antes: a rolagem volta para onde estava
    scroll.scrollLeft = scrollLeft;
    const done = () => {
      clone.remove();
      el.classList.remove("is-animating");
      if (collapsing) return;
      columns.forEach(col => {
        col.style.zIndex = "";
        col.getAnimations().forEach(a => a.cancel());
      });
    };
    resize.finished.then(done, done);
  }
});
