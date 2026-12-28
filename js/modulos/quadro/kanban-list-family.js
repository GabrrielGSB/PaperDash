/* Lista pai e listas filhas: soltar uma lista sobre outra forma uma família, que recolhida vira uma pilha.
   A família é um grupo de listas (kanban-list-groups.js) com parentId, o id da lista pai. */
Object.assign(KanbanBoard, {
  /* -------------------- REGRAS -------------------- */
  // As listas que o arraste leva: a pilha ou o grupo recolhido vão inteiros
  draggedListIds(listId) {
    const block = this.listBlockOf(listId);
    if (!block) return [];
    return block.collapsed ? block.lists.map(l => l.id) : [listId];
  },

  canStackLists(draggedId, targetId) {
    const block = this.listBlockOf(draggedId);
    const target = this.listBlockOf(targetId);
    if (!block || !target || this.draggedListIds(draggedId).includes(targetId)) return false;
    if (!block.groupId || block.groupId !== target.groupId) return true;
    // Quem já é da família só volta a se juntar se estiver separado; lado a lado, arrastar troca a ordem
    return !!this.listGroupById(block.groupId).parentId && !block.lists.some(l => l.id === targetId);
  },

  /* As mesmas regras dos cartões: solta sobre quem já tem grupo, a lista entra nele; senão, quem foi arrastada vira pai.
     Uma lista pai, ou um grupo recolhido, leva o próprio grupo e adota o alvo */
  stackLists(draggedId, targetId) {
    if (!this.canStackLists(draggedId, targetId)) return;
    const lists = this.kanban.lists;
    const ids = this.draggedListIds(draggedId);
    const dragged = lists.filter(l => ids.includes(l.id));
    const target = lists.find(l => l.id === targetId);
    const own = this.listGroupById(dragged[0].groupId);
    const other = this.listGroupById(target.groupId);
    const join = (some, group) => some.forEach(l => { l.groupId = group.id; });
    let group, collapsed = true;

    if (own && (own === other || ids.length > 1 || own.parentId === draggedId)) {
      group = own;
      join(other ? lists.filter(l => l.groupId === other.id) : [target], group);
    } else if (other) {
      group = other;
      join(dragged, group);
      collapsed = !!group.parentId || !!target.groupCollapsed;
    } else {
      group = this.newListGroup(draggedId);
      join([...dragged, target], group);
    }

    if (group.parentId || collapsed) {
      this.gatherListGroup(group, targetId);
    } else {
      // Grupo comum aberto: só a lista que chegou muda de lugar, para depois do alvo
      dragged.forEach(l => { l.groupCollapsed = false; });
      const rest = lists.filter(l => !dragged.includes(l));
      rest.splice(rest.indexOf(target) + 1, 0, ...dragged);
      this.kanban.lists = rest;
    }
    this.tidyListGroups();
    this.selectedListIds = new Set();
    this._justStackedId = group.id;
    this.commitListChange();
    this._justStackedId = null;
  },

  // Junta e recolhe o grupo inteiro onde está a lista atId. A pai vai para a frente se o grupo estava espalhado
  gatherListGroup(group, atId) {
    const lists = this.kanban.lists;
    const members = lists.filter(l => l.groupId === group.id);
    const at = lists.findIndex(l => l.id === atId);
    const start = lists.indexOf(members[0]);
    const together = members.every((l, i) => lists[start + i] === l);
    members.forEach(l => { l.groupCollapsed = true; });
    if (together && members.some(l => l.id === atId) && !group.parentId) return;
    if (group.parentId) members.sort((a, b) => (b.id === group.parentId) - (a.id === group.parentId));
    const before = lists.slice(0, at).filter(l => !members.includes(l));
    const after = lists.slice(at).filter(l => !members.includes(l));
    this.kanban.lists = [...before, ...members, ...after];
  },

  setParentList(listId) {
    const group = this.listGroupById(this.kanban.lists.find(l => l.id === listId)?.groupId);
    if (!group?.parentId) return;
    group.parentId = listId;
    this.commitListChange();
  },

  /* -------------------- DESENHO -------------------- */
  // Uma sombra para cada filha. Com muitas, o passo diminui para a pilha não crescer demais
  buildListStackHTML(block, group, first, parentHTML) {
    const children = block.lists.filter(l => l.id !== group.parentId);
    const step = Math.max(3, Math.min(10, Math.floor(60 / children.length)));
    const shadows = children.map((l, i) => `<span class="kanban-stack-shadow" style="--i:${i + 1}" title="${escapeHtml(l.title)}"></span>`);
    return `
      <div class="kanban-set is-stack${this._justStackedId === group.id ? " is-just-stacked" : ""}" data-kanban-set-first="${first}"
        style="--kb-set:${group.color}; --kb-children:${children.length}; --kb-step:${step}px">
        ${shadows.reverse().join("")}
        ${parentHTML}
      </div>`;
  },

  buildFamilyToggleHTML(list, group) {
    if (!group || group.parentId !== list.id) return "";
    const count = this.kanban.lists.filter(l => l.groupId === group.id).length - 1;
    const collapsed = !!list.groupCollapsed;
    const label = collapsed ? "Expandir listas filhas" : "Colapsar listas filhas";
    return `
      <button type="button" class="kanban-group-toggle kanban-family-toggle" aria-expanded="${!collapsed}" title="${label}" aria-label="${label}"
        onclick="event.stopPropagation(); KanbanBoard.toggleListSet('${escapeHtml(list.id)}', ${!collapsed})">
        <span>${count === 1 ? "1 lista filha" : `${count} listas filhas`}</span>
        <span class="kanban-group-chevron" aria-hidden="true">
          <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${collapsed ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"}" /></svg>
        </span>
      </button>`;
  },

  /* -------------------- ARRASTAR -------------------- */
  // Uma filha arrastada para fora da borda do conjunto vai sair da família. A pai, não: ela só se separa
  updateLeavingFamily(st, clientX, clientY, stacking) {
    const list = this.kanban.lists.find(l => l.id === st.id);
    const parentId = this.listGroupById(list?.groupId)?.parentId;
    const setEl = parentId && parentId !== st.id && !list.groupCollapsed ? st.sourceEl.closest(".kanban-set") : null;
    const r = setEl?.getBoundingClientRect();
    const slack = 40; // para cima e para baixo, o ponteiro escapa sem querer
    st.leaving = !!r && !stacking && (clientX < r.left || clientX > r.right || clientY < r.top - slack || clientY > r.bottom + slack);
    st.ghostEl?.classList.toggle("is-leaving-family", st.leaving);
  },

  leaveFamily(listId, beforeId) {
    const groupId = this.kanban.lists.find(l => l.id === listId)?.groupId;
    const stay = this.kanban.lists.filter(l => l.groupId === groupId && l.id !== listId).map(l => l.id);
    this.ungroupLists([listId]);
    // Solta acima ou abaixo do conjunto, não entra no meio de quem ficou: já está ao lado dele
    if (stay.indexOf(beforeId) < 1) this.moveListsBefore([listId], beforeId);
  },

  // A faixa do meio de uma lista agrupa; as beiradas continuam trocando a ordem. Devolve true se está agrupando
  updateListStackTarget(st, clientX, clientY) {
    const els = Array.from(document.querySelectorAll("#kanban-board-scroll :is(.kanban-column[data-kanban-list-id], .kanban-set.is-collapsed)"));
    const hit = els.find(el => {
      if (st.sourceEl.contains(el)) return false;
      const r = el.getBoundingClientRect();
      return clientX >= r.left + r.width * 0.25 && clientX <= r.left + r.width * 0.75 && clientY >= r.top && clientY <= r.bottom;
    });
    const id = hit && (hit.dataset.kanbanListId || hit.dataset.kanbanSetFirst);
    const el = id && this.canStackLists(st.id, id) ? hit : null;
    if (st.groupTargetEl !== el) {
      st.groupTargetEl?.classList.remove("is-group-target");
      el?.classList.add("is-group-target");
    }
    st.groupTargetEl = el;
    st.groupTargetId = el ? id : null;
    st.ghostEl?.classList.toggle("is-stacking", !!el);
    st.placeholderEl?.classList.toggle("is-drop-hidden", !!el);
    return !!el;
  }
});
