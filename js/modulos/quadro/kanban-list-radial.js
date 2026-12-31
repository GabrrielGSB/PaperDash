/* O menu circular do botão direito nas listas: agrupar, recolher, nome e cor do grupo, renomear, mover, limpar e excluir.
   O visual e o destaque dos setores vêm de js/componentes/radial-sectors.js. */
Object.assign(KanbanBoard, {
  GROUP_COLORS_MAX: 11, // o que cabe na roda, além do +
  WHEEL_ITEMS_MAX: 14, // com "Sem cor", as capturadas e o conta-gotas, sem os itens se encostarem

  LIST_MENU_ICONS: {
    group: '<rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/><path d="M10 12h4"/>',
    leave: '<rect x="3" y="5" width="7" height="14" rx="1.5"/><path d="M14 12h7M18 8.5l3.5 3.5-3.5 3.5"/>',
    collapse: '<path d="M3 6l6 6-6 6M21 6l-6 6 6 6"/>',
    expand: '<path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/>',
    parent: '<path d="M4 18h16M4 15l-1-9 5.5 4L12 4l3.5 6L21 6l-1 9H4z"/>',
    minimize: '<path d="M3 12h6M6 9l3 3-3 3M21 12h-6M18 9l-3 3 3 3M12 4v16"/>',
    unminimize: '<path d="M9 12H3M6 9l-3 3 3 3M15 12h6M18 9l3 3-3 3M12 4v16"/>', // o minimize com as setas para fora
    left: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
    right: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    clear: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9l6 6M15 9l-6 6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    name: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
    trashAll: '<path d="M3 8.5h12M6.5 8.5V6h5v2.5M4.5 8.5l1 12.5h7l1-12.5M14 4.5h7M16 4.5V3h3v1.5M19.5 4.5l-1 12.5h-2.5"/>',
    rename: '<path d="M16.7 3.7a2.5 2.5 0 013.6 3.6L7.5 20.1 3 21l.9-4.5L16.7 3.7z"/>',
    card: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>',
    newTop: '<path d="M5 4h14M12 20V9M7.5 13.5L12 9l4.5 4.5"/>',
    newBottom: '<path d="M5 20h14M12 4v11M7.5 10.5L12 15l4.5-4.5"/>',
    newNoChecklist: '<path d="M9 6h11M9 12h5M4 6l1 1 2-2M4 12l1 1 2-2M3 3l18 18"/>',
    newChecklist: '<path d="M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'
  },

  // A moldura do grupo com duas listas, que se enchem com a cor dele
  groupColorIcon(color) {
    const lists = '<rect x="6.5" y="7.5" width="4" height="9" rx="1"/><rect x="13.5" y="7.5" width="4" height="9" rx="1"/>';
    return `<g fill="${color}" stroke="none">${lists}</g><rect x="3" y="4" width="18" height="16" rx="3.5"/>${lists}`;
  },

  // As cores da roda valem para todos os projetos
  groupPalette() {
    return this.groupColors?.length ? this.groupColors : ColorPicker.COLORS.map(c => c.hex);
  },

  saveGroupPalette(colors) {
    this.groupColors = colors;
    this.savePrefs();
  },

  listMenuActions(ids, clickedId, show) {
    const lists = this.kanban.lists.filter(l => ids.includes(l.id));
    const clicked = lists.find(l => l.id === clickedId);
    const group = this.listGroupById(clicked.groupId);
    const block = this.listBlockOf(clickedId);
    const icons = this.LIST_MENU_ICONS;
    const family = group?.parentId;
    const actions = [];
    const archive = { id: "arquivar", label: lists.length > 1 ? `Arquivar ${lists.length} listas` : "Arquivar lista", icon: this.ARCHIVE_ICON, run: () => this.archiveLists(ids) };

    if (lists.length > 1 && !(group && lists.every(l => l.groupId === group.id))) {
      actions.push({ id: "agrupar", label: `Agrupar ${lists.length} listas`, icon: icons.group, run: () => {
        this.groupLists(ids);
        this.selectedListIds = new Set();
        this.commitListChange();
      } });
    }

    if (group) {
      if (block.collapsed) {
        actions.push({ id: "expandir", label: "Expandir grupo", icon: icons.expand, run: () => this.toggleListSet(clickedId, false) });
      } else if ((family || block.lists.length > 1) && !this.hasActiveFilter()) {
        actions.push({ id: "recolher", label: "Colapsar grupo", icon: icons.collapse, run: () => this.toggleListSet(clickedId, true) });
      }
      if (!family) actions.push({ id: "nome", label: `Nome do grupo: ${group.name}`, icon: icons.name, run: (at) => this.openGroupNameEditor(group.id, at.x, at.y) });
      // O "page:" avisa o radial-sectors que o clique troca de página
      actions.push({ id: "page:cor", label: "Cor do grupo", icon: this.groupColorIcon(group.color), stay: true, run: () => this.showGroupColors(group, show) });
      if (family && family !== clickedId && !block.collapsed && lists.length === 1) {
        actions.push({ id: "pai", label: "Tornar lista pai", icon: icons.parent, run: () => this.setParentList(clickedId) });
      }
      if (!block.collapsed) {
        const leaving = lists.filter(l => l.groupId);
        actions.push({ id: "excluir", label: leaving.length > 1 ? `Excluir ${leaving.length} listas do agrupamento` : "Excluir do agrupamento", icon: icons.leave, run: () => {
          this.ungroupLists(leaving.map(l => l.id));
          this.selectedListIds = new Set();
          this.commitListChange();
        } });
      }
    }

    // A cor é da lista, ou de todas as selecionadas
    actions.push(this.colorMenuItem("list", lists, () => this.commitListChange(), show));

    // Na pilha, a lista à vista é a pai
    const stacked = family && block.collapsed;
    if (lists.length === 1 || (stacked && lists.every(l => l.groupId === group.id))) {
      const shownId = stacked ? family : clickedId;
      actions.push({ id: "renomear", label: "Renomear lista", icon: icons.rename, run: () => this.beginEditListTitle(shownId) });
      actions.push({ id: "cartao", label: "Adicionar cartão", icon: icons.card, run: () => this.openAddCard(shownId) });
      const shownList = this.kanban.lists.find(l => l.id === shownId);
      const toTop = !this.newCardsGoOnTop(shownList);
      actions.push({ id: "novos-cartoes", label: `Novos cartões ${toTop ? "em cima" : "embaixo"}`, icon: toTop ? icons.newTop : icons.newBottom,
        run: () => this.toggleListNewCardsPlace(shownId) });
      const bare = !!shownList.hideChecklistNew;
      actions.push({ id: "novos-checklist", label: `Novos cartões ${bare ? "com" : "sem"} checklist`, icon: bare ? icons.newChecklist : icons.newNoChecklist,
        run: () => this.toggleListNewCardsChecklist(shownId) });
      const small = !!shownList.minimized;
      actions.push({ id: small ? "expandir-lista" : "minimizar", label: small ? "Expandir lista" : "Minimizar lista", icon: small ? icons.unminimize : icons.minimize,
        run: () => this.toggleListMinimized(shownId, !small) });
      if (this.canMoveList(shownId, -1)) actions.push({ id: "esquerda", label: "Mover para a esquerda", icon: icons.left, run: () => this.moveList(shownId, -1) });
      if (this.canMoveList(shownId, 1)) actions.push({ id: "direita", label: "Mover para a direita", icon: icons.right, run: () => this.moveList(shownId, 1) });
      const count = this.kanban.cards.filter(c => c.listId === shownId).length;
      if (count) actions.push({ id: "limpar", label: `Limpar cartões (${count})`, icon: icons.clear, run: () => this.promptClearList(shownId) });
      actions.push(archive);
      actions.push({ id: "excluir-lista", label: "Excluir lista", icon: icons.trash, run: () => this.promptDeleteLists([shownId]) });
    }
    if (!actions.includes(archive)) actions.push(archive);
    if (lists.length > 1) actions.push({ id: "excluir-listas", label: `Excluir ${lists.length} listas`, icon: icons.trashAll, run: () => this.promptDeleteLists(ids) });
    return actions;
  },

  showGroupColors(group, show) {
    this.showColorWheel({
      title: "Nova cor do grupo",
      current: () => this.listGroupById(group.id)?.color || "",
      apply: (color) => {
        const now = this.listGroupById(group.id);
        if (!now) return;
        now.color = color;
        this.commitListChange();
      }
    }, show);
  },

  // O item que abre a roda de cores para as listas ou os cartões escolhidos. O desenho se enche com a cor de agora
  colorMenuItem(kind, items, commit, show) {
    const many = items.length > 1;
    const label = kind === "list" ? (many ? `Cor das listas (${items.length})` : "Cor da lista")
      : (many ? `Cor dos cartões (${items.length})` : "Cor do cartão");
    const ids = items.map(x => x.id);
    const now = () => [...this.kanban.lists, ...this.kanban.cards].filter(x => ids.includes(x.id));
    const current = () => {
      const all = new Set(now().map(x => x.color || ""));
      return all.size === 1 ? [...all][0] : "";
    };
    const apply = (color) => {
      now().forEach(x => {
        if (color) x.color = color;
        else delete x.color;
      });
      commit();
    };
    const fill = current() || "none";
    const icon = kind === "list"
      ? `<rect x="5" y="3" width="14" height="5" rx="2.5" fill="${fill}" stroke="none"/><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M5 8h14"/>`
      : `<rect x="3" y="6" width="18" height="12" rx="2.5" fill="${fill}" fill-opacity=".85"/><path d="M7 10.5h10M7 14h6"/>`;
    return { id: "page:pintar", label, stay: true, icon,
      run: () => this.showColorWheel({ title: label, current, apply, clearable: true }, show) };
  },

  // A roda de cores, a mesma para o grupo, a lista e o cartão: as normais, as do conta-gotas, o + e o conta-gotas.
  // clearable traz o "Sem cor". Segurar uma cor (ou Delete nela) mostra o × para apagá-la, como na Lousa e no SPICE
  showColorWheel(target, show, armed = null) {
    const { title, current, apply, clearable } = target;
    const max = this.GROUP_COLORS_MAX - (clearable ? 1 : 0);
    const colors = this.groupPalette();
    const full = colors.length >= this.GROUP_COLORS_MAX;
    const again = (next = null) => this.showColorWheel(target, show, next);
    const shown = colors.length > max ? colors.slice(-max) : colors;
    const normal = shown.map(hex => {
      const name = ColorPicker.COLORS.find(c => c.hex === hex)?.label || hex;
      return this.wheelColor(hex, {
        label: colors.length > 1 ? `${name} · segure para apagar` : name,
        armed, current, apply, arm: colors.length > 1 ? () => again(hex) : null,
        erase: () => {
          this.saveGroupPalette(colors.filter(c => c !== hex)); // o grupo que já usa a cor continua com ela
          again();
        }
      });
    });
    // Das capturadas, entram as mais novas que couberem; as que são iguais a uma normal já estão na roda
    const captured = ColorPicker.captured().filter(hex => !colors.includes(hex));
    const room = this.WHEEL_ITEMS_MAX - normal.length - 1 - (clearable ? 1 : 0) - (ColorPicker.canPick ? 1 : 0);
    const inWheel = room > 0 ? captured.slice(-room) : [];
    const actions = [...normal, ...inWheel.map(hex => this.wheelCaptured(hex, { armed, current, apply, redraw: again }))];
    actions.push({ id: "nova-cor", label: full ? `A roda já tem ${this.GROUP_COLORS_MAX} cores: apague uma antes` : "Criar uma cor", disabled: full, stay: true,
      html: '<span class="kanban-set-dot is-add"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg></span>',
      run: (_at, anchorEl, close) => ColorPicker.open({ title, initialHex: current() || colors[0], anchorEl, onApply: (hex) => {
        const color = hex.toLowerCase();
        if (!colors.includes(color)) this.saveGroupPalette([...colors, color]);
        close();
        apply(color);
      } }) });
    // O conta-gotas aplica direto. Se alguma capturada ficou de fora, segurá-lo abre a página com todas
    if (ColorPicker.canPick) {
      const over = captured.length > inWheel.length;
      actions.push({ id: "conta-gotas", label: over ? "Conta-gotas · segure para as recentes" : "Conta-gotas", icon: ColorPicker.DROPPER,
        run: async () => {
          const hex = await ColorPicker.pick();
          if (hex) apply(hex);
        },
        hold: over ? () => this.showCapturedColors(target, show) : null });
    }
    if (clearable) actions.unshift({ id: "sem-cor", label: "Sem cor", active: !current(), html: '<span class="kanban-set-dot is-none"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round"/></svg></span>', run: () => apply("") });
    show(actions, true, armed ? () => again() : null);
  },

  showCapturedColors(target, show, armed = null) {
    const redraw = (next = null) => this.showCapturedColors(target, show, next);
    const { current, apply } = target;
    show(ColorPicker.captured().map(hex => this.wheelCaptured(hex, { armed, current, apply, redraw })), true, armed ? () => redraw() : null);
  },

  wheelCaptured(hex, { armed, current, apply, redraw }) {
    return this.wheelColor(hex, {
      label: `${hex} · segure para apagar`, armed, current, apply, arm: () => redraw(hex),
      erase: () => {
        ColorPicker.forget(hex); // o que já está pintado continua com a cor
        redraw();
      }
    });
  },

  // Um item de cor da roda, ou o × dele quando está armado. remove: a tecla Delete
  wheelColor(hex, { label, armed, current, apply, arm, erase }) {
    if (armed === hex) {
      return { id: `apagar:${hex}`, label: "Apagar esta cor da roda", stay: true, run: erase, remove: erase,
        html: `<span class="kanban-set-dot is-delete" style="--c:${hex}"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>` };
    }
    return { id: `cor:${hex}`, label, active: current() === hex, html: `<span class="kanban-set-dot" style="--c:${hex}"></span>`,
      run: () => apply(hex), hold: arm, remove: arm && erase };
  },

  // No toque, segurar a lista faz o papel do botão direito. Segurar um cartão ou a alça continua sendo arrastar
  watchListHold(e) {
    const target = e.target;
    const ids = this.listIdsAt(target);
    if (!ids.length || target.closest(".kanban-card, .kanban-list-drag-handle, .kanban-set.is-collapsed, input, textarea, select")) return;
    if (target.closest("button") && !target.closest(".kanban-list-title")) return;
    const { clientX: x, clientY: y } = e;
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", moved, true);
      window.removeEventListener("pointerup", stop, true);
      window.removeEventListener("pointercancel", stop, true);
      // O toque que abriu o menu não vale como clique no que está embaixo do dedo
      if (this._closeListRadial) this._suppressClickUntil = Date.now() + 250;
    };
    const moved = (ev) => {
      if (Math.hypot(ev.clientX - x, ev.clientY - y) > 10) stop();
    };
    const timer = setTimeout(() => {
      if (!this._closeListRadial) this.openListRadial(target.closest("[data-kanban-list-id]").dataset.kanbanListId, x, y);
    }, 500);
    window.addEventListener("pointermove", moved, true);
    window.addEventListener("pointerup", stop, true);
    window.addEventListener("pointercancel", stop, true);
  },

  closeListRadial() {
    this._closeListRadial?.();
  },

  openListRadial(listId, clientX, clientY) {
    const block = this.listBlockOf(listId);
    if (!block) return;
    if (!this.selectedListIds.has(listId)) this.selectLists(block.collapsed ? block.lists.map(l => l.id) : [listId]);
    const ids = this.kanban.lists.filter(l => this.selectedListIds.has(l.id)).map(l => l.id);
    this.openRadial(clientX, clientY, (show) => this.arrangeListMenu(this.listMenuActions(ids, listId, show)));
  },

  // actionsOf(show) devolve os itens da primeira página. Serve às listas e aos cartões
  openRadial(clientX, clientY, actionsOf) {
    this.closeListRadial();
    const menu = document.createElement("div");
    menu.id = "kanban-list-radial";
    menu.setAttribute("role", "menu");
    menu.setAttribute("data-open", "false");
    const half = 112, margin = 14;
    const fit = (v, max) => Math.min(Math.max(v, half + margin), Math.max(half + margin, max - half - margin));
    menu.style.left = `${Math.round(fit(clientX, window.innerWidth) - half)}px`;
    menu.style.top = `${Math.round(fit(clientY, window.innerHeight - 24) - half)}px`;

    let holdTimer = null, ignoreUntil = 0, disarm = null;
    const release = () => {
      clearTimeout(holdTimer);
      // O clique de quando se solta uma cor segurada não conta
      if (ignoreUntil === Infinity) ignoreUntil = Date.now() + 80;
    };
    const outside = (e) => {
      if (!menu.contains(e.target) && !e.target.closest?.(".kb-color-popover")) close();
    };
    const onKey = (e) => {
      if (e.key !== "Escape" || ColorPicker.isOpen) return;
      e.stopPropagation();
      if (disarm) disarm(); // com o × à mostra, o Esc só o esconde
      else close();
    };
    const close = () => {
      release();
      menu.remove();
      this._closeListRadial = null;
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("wheel", outside);
    };

    const svg = (body, size) => `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
    const show = (actions, isPage = false, onDisarm = null) => {
      disarm = onDisarm;
      const hub = isPage ? "Voltar" : "Fechar menu";
      menu.innerHTML = `
        <div class="pdf-radial-ring"></div>
        <div class="pdf-radial-hub">
          <button type="button" class="pdf-radial-hub-btn" title="${hub}" aria-label="${hub}" data-hovered="false">${isPage
            ? '<svg fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 19l-7-7 7-7v14z"/></svg>'
            : svg('<path d="M6 18L18 6M6 6l12 12"/>', 16)}</button>
        </div>
        ${actions.map((a, i) => {
          const angle = (i / actions.length) * Math.PI * 2 - Math.PI / 2;
          const at = (r) => [Math.cos(angle) * r, Math.sin(angle) * r].map(v => `${v.toFixed(2)}px`);
          const [x, y] = at(78), [xh, yh] = at(86);
          const label = escapeHtml(a.label);
          return `<button type="button" role="menuitem" class="pdf-radial-item" data-item-id="${escapeHtml(a.id)}" data-index="${i}" data-hovered="false" data-active="${!!a.active}"
            title="${label}" aria-label="${label}"${a.disabled ? " disabled" : ""} style="--rx:${x}; --ry:${y}; --rx-hover:${xh}; --ry-hover:${yh};">${a.html || svg(a.icon, 21)}</button>`;
        }).join("")}
        <div class="pdf-radial-caption" data-visible="false"></div>`;
      const caption = menu.querySelector(".pdf-radial-caption");
      menu.querySelectorAll("button").forEach(btn => {
        const action = actions[Number(btn.dataset.index)];
        const light = (on) => () => {
          btn.setAttribute("data-hovered", String(on));
          caption.textContent = on ? btn.title : "";
          caption.setAttribute("data-visible", String(on));
        };
        btn.addEventListener("pointerenter", light(true));
        btn.addEventListener("pointerleave", light(false));
        btn.addEventListener("focus", light(true));
        btn.addEventListener("blur", light(false));
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (Date.now() < ignoreUntil) return;
          if (!action) {
            if (isPage) show(actionsOf(show));
            else close();
            return;
          }
          if (!action.stay) close();
          action.run({ x: clientX, y: clientY }, btn, close);
        });
        btn.addEventListener("keydown", (e) => {
          if (e.key !== "Delete" || !action?.remove) return;
          e.preventDefault();
          e.stopPropagation(); // senão o Delete do quadro agiria sobre o que está selecionado
          action.remove();
        });
        btn.addEventListener("pointerdown", (e) => {
          clearTimeout(holdTimer);
          if (e.button !== 0 || !action?.hold) return;
          holdTimer = setTimeout(() => {
            ignoreUntil = Infinity;
            action.hold();
          }, 500);
        });
      });
    };

    // Com o × à mostra, tocar em outro lugar da roda só o esconde
    menu.addEventListener("pointerdown", (e) => {
      if (!disarm || e.button !== 0 || e.target.closest('[data-item-id^="apagar:"], .pdf-radial-hub')) return;
      const lit = !e.target.closest("button") && menu.querySelector('[data-item-id^="apagar:"][data-hovered="true"]');
      if (lit) return;
      e.stopPropagation();
      ignoreUntil = Date.now() + 400;
      disarm();
    }, true);
    menu.addEventListener("contextmenu", (e) => e.preventDefault());
    document.body.appendChild(menu);
    show(actionsOf(show));
    requestAnimationFrame(() => requestAnimationFrame(() => menu.setAttribute("data-open", "true")));
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("blur", close);
    window.addEventListener("wheel", outside, { passive: true });
    this._closeListRadial = close;
  },

  /* -------------------- NOME DO GRUPO -------------------- */
  openGroupNameEditor(groupId, x, y) {
    const group = this.listGroupById(groupId);
    if (!group) return;
    document.getElementById("kanban-group-name-editor")?.remove();
    const box = document.createElement("div");
    box.id = "kanban-group-name-editor";
    box.className = "kanban-title-edit fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
    box.innerHTML = `<input type="text" maxlength="60" aria-label="Nome do grupo" placeholder="Nome do grupo"
      class="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />`;
    box.style.zIndex = "60";
    document.body.appendChild(box);
    box.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, x - box.offsetWidth / 2)))}px`;
    box.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, y)))}px`;

    const input = box.firstElementChild;
    input.value = group.name;
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      box.remove();
      const now = this.listGroupById(groupId);
      if (!save || !now || !name || name === now.name) return;
      now.name = name;
      this.scheduleSave();
      // Só quando o quadro está na tela: o foco também sai ao trocar de aba
      if (document.getElementById("kanban-board-scroll")) this.renderBoardColumns();
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
    input.focus();
    input.select();
  }
});
