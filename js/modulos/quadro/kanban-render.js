/* Desenha o quadro na tela: a barra do topo, as listas, os grupos e os cartões. */
Object.assign(KanbanBoard, {
  buildFilterMenusHTML() {
    const labels = this.kanban?.labels || [];
    const activeLabel = this.filterLabelId !== "all"
      ? labels.find(l => l.id === this.filterLabelId) || null
      : null;
    if (this.filterLabelId !== "all" && !activeLabel) {
      this.filterLabelId = "all";
    }
    const activeLabelStyle = activeLabel ? this.labelColorAttrs(activeLabel.color) : null;

    const prioActive = this.filterPriority !== "all" ? this.filterPriority : null;
    const prioClsMap = {
      high: "kanban-prio-high",
      medium: "kanban-prio-medium",
      low: "kanban-prio-low"
    };

    const labelFilterHtml = `
      <div class="kanban-filter${this.openFilterMenu === "label" ? " is-open" : ""}" data-filter-kind="label" onclick="event.stopPropagation()">
        <button type="button" id="kanban-filter-label-btn"
          onclick="KanbanBoard.toggleFilterMenu('label', event)"
          aria-haspopup="menu" aria-expanded="${this.openFilterMenu === "label" ? "true" : "false"}"
          title="Filtrar por etiqueta" aria-label="Filtrar por etiqueta"
          class="kanban-filter-btn${activeLabel ? ` is-active ${activeLabelStyle.cls}` : ""}"
          ${activeLabel && activeLabelStyle.style ? `style="${activeLabelStyle.style}"` : ""}>
          ${this.tagSvg()}
          <span class="kanban-filter-value"><span>${activeLabel ? escapeHtml(activeLabel.name) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Etiqueta</div>
          <button type="button" role="menuitemradio" aria-checked="${!activeLabel ? "true" : "false"}"
            onclick="KanbanBoard.setLabelFilter('all')"
            class="kanban-filter-option${!activeLabel ? " is-selected" : ""}">
            <span class="kanban-filter-dot is-all" aria-hidden="true"></span>
            <span class="kanban-filter-option-label">Todas</span>
            ${this.checkSvg()}
          </button>
          ${labels.length ? labels.map(l => {
            const sel = this.filterLabelId === l.id;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setLabelFilter('${escapeHtml(l.id)}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              <span class="kanban-filter-dot" style="background-color:${this.labelDotHex(l.color)}" aria-hidden="true"></span>
              <span class="kanban-filter-option-label">${escapeHtml(l.name)}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("") : `<div class="kanban-filter-empty">Nenhuma etiqueta criada.</div>`}
        </div>
      </div>
    `;

    const prioOptions = [
      { id: "all", label: "Todas", flagCls: "is-all" },
      { id: "high", label: "Alta", flagCls: "is-high" },
      { id: "medium", label: "Média", flagCls: "is-medium" },
      { id: "low", label: "Baixa", flagCls: "is-low" }
    ];

    const prioFilterHtml = `
      <div class="kanban-filter${this.openFilterMenu === "priority" ? " is-open" : ""}" data-filter-kind="priority" onclick="event.stopPropagation()">
        <button type="button" id="kanban-filter-prio-btn"
          onclick="KanbanBoard.toggleFilterMenu('priority', event)"
          aria-haspopup="menu" aria-expanded="${this.openFilterMenu === "priority" ? "true" : "false"}"
          title="Filtrar por prioridade" aria-label="Filtrar por prioridade"
          class="kanban-filter-btn${prioActive ? ` is-active ${prioClsMap[prioActive] || ""}` : ""}">
          ${this.flagSvg()}
          <span class="kanban-filter-value"><span>${prioActive ? escapeHtml(this.PRIORITY_DEFS[prioActive]?.label || prioActive) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Prioridade</div>
          ${prioOptions.map(opt => {
            const sel = this.filterPriority === opt.id;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setPriorityFilter('${opt.id}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              ${this.flagSvg(`kanban-filter-flag ${opt.flagCls}`)}
              <span class="kanban-filter-option-label">${opt.label}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("")}
        </div>
      </div>
    `;

    return labelFilterHtml + prioFilterHtml;
  },

  async renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    if (this.unreadableId !== this.getKanbanId() && (!this.kanban || this.kanban.kanban_id !== this.getKanbanId())) {
      await this.loadForCurrentContext();
      if (APP.activeTab !== "quadro") return;
    }
    // A leitura falhou: no lugar do quadro, só o pedido de tentar de novo
    if (!this.kanban) {
      main.innerHTML = `
        <div role="alert" class="flex flex-col items-center gap-3 p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          <p>Não foi possível abrir este quadro. Nada foi alterado.</p>
          <button type="button" onclick="KanbanBoard.retryLoad()" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Tentar de novo</button>
        </div>`;
      return;
    }
    this.bindGlobalEvents();

    const hasQuery = !!this.searchQuery.trim();

    main.innerHTML = `
      <div id="kanban-workspace" class="kanban-workspace relative${this.kanbanFullscreen ? ' is-kanban-fullscreen' : ''}${this.effect3d ? '' : ' kanban-flat'}"
        onclick="KanbanBoard.closeWorkspacePopovers()">
        <div class="kanban-toolbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div class="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div id="kanban-search-box" class="kanban-search${this.searchOpen ? " is-open" : ""}${hasQuery ? " has-query" : ""}">
              <button type="button" id="kanban-search-toggle"
                onclick="KanbanBoard.toggleSearch(event)"
                aria-expanded="${this.searchOpen ? "true" : "false"}"
                title="Buscar cartões" aria-label="Buscar cartões"
                class="kanban-search-toggle">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
                </svg>
              </button>
              <div class="kanban-search-field-wrap">
                <input id="kanban-search-input" type="text" value="${escapeHtml(this.searchQuery)}"
                  oninput="KanbanBoard.setSearch(this.value)"
                  placeholder="Buscar cartões ou etiquetas..."
                  aria-label="Buscar cartões ou etiquetas"
                  class="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            </div>

            <div id="kanban-filters-host" class="flex items-center gap-2">
              ${this.buildFilterMenusHTML()}
            </div>

            <button type="button" id="kanban-clear-filters-btn"
              onclick="KanbanBoard.clearFilters()"
              class="${this.hasActiveFilter() ? "" : "hidden"} px-2.5 py-1.5 rounded-xl text-xs font-medium text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-slate-800 transition">
              Limpar filtros
            </button>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            ${this.buildAutomationButtonHTML()}
            ${this.buildArchiveButtonHTML()}
            <button type="button" onclick="KanbanBoard.chooseBoardFile()" title="Importar quadro (.json)" aria-label="Importar quadro (.json)" class="kanban-filter-btn">
              <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke="none" fill="currentColor" fill-opacity="0.18" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1H4z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
            <button type="button" onclick="KanbanBoard.exportBoard()" title="Exportar quadro (.json)" aria-label="Exportar quadro (.json)" class="kanban-filter-btn">
              <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke="none" fill="currentColor" fill-opacity="0.18" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1H4z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M12 15V4m0 0l-4 4m4-4l4 4" />
              </svg>
            </button>
            <button type="button" onclick="KanbanBoard.openNewListComposer()"
              title="Nova lista" aria-label="Nova lista"
              class="kanban-new-list-icon-btn inline-flex items-center justify-center rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
          </div>
        </div>

        <div id="kanban-board-scroll" class="kanban-board-scroll" oncontextmenu="event.preventDefault()">
          ${this.buildColumnsHTML()}
        </div>

        <!-- Painel flutuante de configurações (padrão da Lousa) -->
        <div id="kanban-settings-popover"
          onpointerdown="event.stopPropagation()" onclick="event.stopPropagation()" onwheel="event.stopPropagation()"
          class="${this.settingsOpen ? "" : "hidden"} kanban-settings-popover bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl">
        </div>

        <!-- Pilha flutuante: Tela cheia acima, Engrenagem abaixo (padrão da Lousa) -->
        <div class="kanban-fab-stack absolute bottom-4 right-4 z-30 flex items-end gap-2.5"
          onpointerdown="event.stopPropagation()" onclick="event.stopPropagation()">
          <button type="button" id="kanban-files-fab" onclick="KanbanFiles.toggle()"
            title="Quadros (Ctrl+S salva)" aria-label="Quadros" aria-haspopup="dialog" aria-expanded="false"
            class="w-11 h-11 rounded-full shadow-lg border flex items-center justify-center transition active:scale-95">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </button>
          <div class="flex flex-col items-center gap-2">
          <button type="button" id="kanban-fullscreen-btn" onclick="KanbanBoard.toggleKanbanFullscreen()"
            title="${this.kanbanFullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia do quadro'}"
            aria-label="${this.kanbanFullscreen ? 'Sair da tela cheia' : 'Tela cheia do quadro'}"
            aria-pressed="${this.kanbanFullscreen ? 'true' : 'false'}"
            class="board-fullscreen-btn">
            ${this.kanbanFullscreen
              ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
              : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`}
          </button>
          <button type="button" id="kanban-settings-fab" onclick="KanbanBoard.toggleSettingsPopover()"
            title="Configurações do Quadro" aria-label="Configurações do Quadro"
            aria-haspopup="true" aria-expanded="${this.settingsOpen ? "true" : "false"}"
            class="relative w-12 h-12 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-xl border-2 border-white/80 dark:border-slate-800 flex items-center justify-center transition-transform active:scale-95">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round"
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
          </div>
        </div>
      </div>
    `;
    window.KanbanFiles?.mount(document.getElementById("kanban-workspace"));
    // No próprio quadro, e não na página: um ouvinte que segura a roda atrasaria a rolagem do app inteiro
    document.getElementById("kanban-board-scroll")?.addEventListener("wheel", (e) => this.onBoardWheel(e), { passive: false });
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  renderBoardColumns() {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) {
      this.renderWorkspace();
      return;
    }
    const prevScrollLeft = scroll.scrollLeft;
    const prevListScrollTops = new Map();
    scroll.querySelectorAll("[data-kanban-cards-host]").forEach(host => {
      prevListScrollTops.set(host.dataset.kanbanCardsHost, host.scrollTop);
    });
    scroll.innerHTML = this.buildColumnsHTML();
    this.syncAutomationButton?.(); // lista excluída, arquivada ou renomeada muda o estado das regras
    scroll.scrollLeft = prevScrollLeft;
    scroll.querySelectorAll("[data-kanban-cards-host]").forEach(host => {
      const top = prevListScrollTops.get(host.dataset.kanbanCardsHost);
      if (typeof top === "number") host.scrollTop = top;
    });
    if (this._justFormedGroupId) {
      const formedId = this._justFormedGroupId;
      this._justFormedGroupId = null;
      setTimeout(() => {
        const el = document.querySelector(`[data-kanban-group-id="${formedId}"]`);
        if (el) el.classList.remove("is-just-formed");
      }, 600);
    }
  },

  buildColumnsHTML() {
    if (!this.kanban) return "";
    const lists = this.kanban.lists || [];
    const filtering = this.hasActiveFilter();

    const columns = lists.map((list) => {
      const listFiltering = filtering || this.hasListFilter(list.id);
      const cards = this.getListCards(list.id, true);
      const totalInList = this.kanban.cards.filter(c => c.listId === list.id).length;
      const visibleCount = listFiltering
        ? cards.reduce((acc, c) => {
            const ch = this.getGroupChildren(c.id).filter(k => this.matchesFilters(k));
            return acc + (this.matchesFilters(c) ? 1 : 0) + ch.length;
          }, 0)
        : totalInList;
      const isEditingTitle = this.editingListTitleId === list.id;
      const isAddingCard = this.addingCardListId === list.id;
      const group = this.listGroupById(list.groupId);
      // A busca abre a lista minimizada que tem resultados, sem mudar o que está guardado
      const minimized = !!list.minimized && !(filtering && cards.length);
      const family = group?.parentId ? (group.parentId === list.id ? " is-parent-list" : " is-child-list") : "";
      const listColor = this.isHexColor(list.color) ? list.color.trim() : "";
      const listInk = listColor ? this.contrastInk(listColor) : "";
      const listStyle = [group && `--kb-set:${group.color}`, listColor && `--kb-list:${listColor}`, listInk && `--kb-list-ink:${listInk}`].filter(Boolean).join(";");
      const attrs = `class="kanban-column${listColor ? " has-color" : ""}${group ? " is-grouped" : ""}${family}${minimized ? " is-minimized" : ""}${this.selectedListIds.has(list.id) ? " is-selected" : ""}"
          data-kanban-list-id="${escapeHtml(list.id)}"${listStyle ? ` style="${escapeHtml(listStyle)}"` : ""}`;
      if (minimized) return this.buildMiniListHTML(list, attrs, totalInList);

      return `
        <section ${attrs}>
          <div class="kanban-column-header">
            <div class="kanban-list-drag-handle" title="Arrastar para reordenar lista">
              <svg class="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01" />
              </svg>
            </div>

            ${group?.parentId === list.id ? `
              <svg class="kanban-parent-mark" fill="currentColor" viewBox="0 0 24 24" role="img" aria-label="Lista pai"><title>Lista pai</title><path d="M4 18h16v2H4zM4 16L3 6l5.5 4L12 4l3.5 6L21 6l-1 10H4z"/></svg>
            ` : ""}
            ${isEditingTitle ? `
              <input id="kanban-list-title-input-${escapeHtml(list.id)}" type="text"
                value="${escapeHtml(list.title)}"
                onkeydown="KanbanBoard.onListTitleKeyDown(event, '${escapeHtml(list.id)}')"
                onblur="KanbanBoard.commitListTitle('${escapeHtml(list.id)}', this.value)"
                class="flex-1 min-w-0 px-2 py-1 rounded-lg border border-brand-500 bg-white dark:bg-slate-950 text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none" />
            ` : `
              <button type="button" onclick="KanbanBoard.onListTitleClick(event, '${escapeHtml(list.id)}')"
                title="Clique para selecionar, duas vezes para renomear"
                class="kanban-list-title flex-1 min-w-0 text-left text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate hover:text-brand-600 dark:hover:text-brand-400 transition">
                ${escapeHtml(list.title)}
              </button>
            `}

            ${this.buildListFilterButtonsHTML(list.id)}
            <span class="kanban-list-count" title="Cartões nesta lista">
              ${listFiltering ? `${visibleCount}/${totalInList}` : totalInList}
            </span>
          </div>

          <div class="kanban-cards-list" data-kanban-cards-host="${escapeHtml(list.id)}">
            ${cards.map(c => this.buildTopItemHTML(c, listFiltering)).join("")}
          </div>

          <div class="kanban-column-footer">
            ${isAddingCard ? `
              <div class="space-y-2">
                <textarea id="kanban-new-card-title-${escapeHtml(list.id)}" rows="2" data-typing-rise="1"
                  onkeydown="KanbanBoard.onNewCardKeyDown(event, '${escapeHtml(list.id)}')"
                  placeholder="Título do cartão... (Enter para adicionar)"
                  class="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500 resize-none"></textarea>
                <div class="flex items-center gap-1.5">
                  <button type="button" onclick="KanbanBoard.submitNewCard('${escapeHtml(list.id)}', false)"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Adicionar</button>
                  <button type="button" onclick="KanbanBoard.cancelAddCard()"
                    class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">Cancelar</button>
                </div>
              </div>
            ` : `
              <button type="button" onclick="KanbanBoard.openAddCard('${escapeHtml(list.id)}')"
                class="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                <span>Adicionar cartão</span>
              </button>
            `}
          </div>
          ${this.buildFamilyToggleHTML(list, group)}
        </section>
      `;
    });
    const colsHtml = this.joinListBlocksHTML(columns, filtering);

    const addListHtml = this.addingListOpen ? `
      <div class="kanban-column kanban-new-list-box">
        <div class="space-y-2 p-2.5">
          <input id="kanban-new-list-input" type="text"
            onkeydown="KanbanBoard.onNewListKeyDown(event)"
            placeholder="Nome da nova lista..."
            class="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="KanbanBoard.submitNewList()"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Criar lista</button>
            <button type="button" onclick="KanbanBoard.cancelNewList()"
              class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">Cancelar</button>
          </div>
        </div>
      </div>
    ` : "";

    const emptyHtml = !lists.length && !this.addingListOpen
      ? `<p class="kanban-board-empty">Quadro vazio. Use o + no topo para criar a primeira lista.</p>`
      : "";

    return colsHtml + addListHtml + emptyHtml;
  },

  buildTopItemHTML(card, filtering = false) {
    const allChildren = this.getGroupChildren(card.id);
    if (!allChildren.length) {
      return this.buildCardHTML(card, { isParent: false, isChild: false, childCount: 0, collapsed: false });
    }
    const matchingChildren = filtering ? allChildren.filter(ch => this.matchesFilters(ch)) : allChildren;
    const forceExpand = filtering && matchingChildren.length > 0;
    const collapsed = forceExpand ? false : !!card.groupCollapsed;
    const shownChildren = filtering ? matchingChildren : allChildren;
    const justFormed = this._justFormedGroupId === card.id;
    const countLabel = allChildren.length === 1 ? "1 cartão agrupado" : `${allChildren.length} cartões agrupados`;

    return `
      <div class="kanban-group${collapsed ? " is-collapsed" : " is-expanded"}${justFormed ? " is-just-formed" : ""}"
        data-kanban-group-id="${escapeHtml(card.id)}">
        ${this.buildCardHTML(card, {
          isParent: true,
          isChild: false,
          childCount: allChildren.length,
          countLabel,
          collapsed
        })}
        <div class="kanban-group-children">
          <div class="kanban-group-children-inner">
            <div class="kanban-group-children-pad">
              ${shownChildren.map(ch => this.buildCardHTML(ch, { isParent: false, isChild: true })).join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  },

  buildCardHTML(card, opts = {}) {
    const { isParent = false, isChild = false, countLabel = "", collapsed = false } = opts;
    const labels = (card.labelIds || [])
      .map(lid => this.kanban.labels.find(l => l.id === lid))
      .filter(Boolean);
    const checklist = Array.isArray(card.checklist) && !card.checklistHidden ? card.checklist : [];
    const chkDone = checklist.filter(i => i.done).length;
    const due = this.getDueBadgeInfo(card.dueDate);
    const refInfo = this.showPaperRef ? this.getPaperRefDisplay(card.paperRef) : null;
    const hasDesc = !!(card.description && card.description.trim());
    const prio = card.priority && card.priority !== "none" ? card.priority : null;
    const hasCoverImage = !!card.coverImage;
    const safeCoverUrl = hasCoverImage ? String(card.coverImage).replace(/"/g, "&quot;") : "";
    const coverHex = !hasCoverImage && card.coverColor ? (this.isHexColor(card.coverColor) ? card.coverColor : "") : "";
    const coverCls = !hasCoverImage && card.coverColor && !coverHex ? `kb-bg-${escapeHtml(card.coverColor)}` : "";

    const cardColor = this.isHexColor(card.color) ? card.color.trim() : "";
    const cardStyle = [hasCoverImage && `--kb-cover-image:url(&quot;${safeCoverUrl}&quot;)`, cardColor && `--kb-card:${cardColor}`].filter(Boolean).join(";");

    return `
      <article class="kanban-card${cardColor ? " has-color" : ""}${hasCoverImage ? " has-cover-image" : ""}${isParent ? " is-group-parent" : ""}${isChild ? " is-group-child" : ""}${this.selectedCardIds.has(card.id) ? " is-selected" : ""}"
        data-kanban-card-id="${escapeHtml(card.id)}"
        ${cardStyle ? `style="${cardStyle}"` : ""}
        onclick="KanbanBoard.onCardClick(event, '${escapeHtml(card.id)}')">
        <span class="kanban-group-drop-chip" aria-hidden="true">
          <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Soltar para agrupar
        </span>
        ${!hasCoverImage && card.coverColor
          ? `<div class="kanban-card-cover ${coverCls}"${coverHex ? ` style="background-color:${escapeHtml(coverHex)}"` : ""}></div>`
          : ""}
        <div class="kanban-card-body">
          ${labels.length ? `
            <div class="flex flex-wrap gap-1 mb-1.5">
              ${labels.map(l => {
                const la = this.labelColorAttrs(l.color || "indigo");
                return `<span class="kanban-label-pill ${la.cls}"${la.style ? ` style="${la.style}"` : ""}>${escapeHtml(l.name)}</span>`;
              }).join("")}
            </div>
          ` : ""}

          <div class="kanban-card-title text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug break-words">
            ${escapeHtml(card.title)}
          </div>

          ${hasDesc || checklist.length || due || prio || refInfo ? `
            <div class="flex flex-wrap items-center gap-1.5 mt-2 text-[11px]">
              ${prio ? `
                <span class="kanban-meta-chip kanban-prio-${escapeHtml(prio)}">
                  ${escapeHtml(this.PRIORITY_DEFS[prio]?.label || prio)}
                </span>
              ` : ""}

              ${due ? `
                <span title="${escapeHtml(due.title)}" class="kanban-meta-chip kanban-due-${due.status}">
                  <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span>${escapeHtml(due.text)}</span>
                </span>
              ` : ""}

              ${hasDesc ? `
                <span title="Possui descrição" class="kanban-meta-chip kanban-meta-neutral">
                  <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10" />
                  </svg>
                </span>
              ` : ""}

              ${checklist.length ? `
                <span class="kanban-meta-chip ${chkDone === checklist.length ? "kanban-due-done" : "kanban-meta-neutral"}">
                  <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>${chkDone}/${checklist.length}</span>
                </span>
              ` : ""}

              ${refInfo ? `
                <button type="button"
                  onclick="event.stopPropagation(); KanbanBoard.jumpToPaperRef('${escapeHtml(card.paperRef.kind)}', '${escapeHtml(card.paperRef.id)}')"
                  title="Ir para ${escapeHtml(refInfo.kindLabel)}: ${escapeHtml(refInfo.label)}"
                  class="kanban-meta-chip kanban-ref-chip">
                  <span class="truncate" style="max-width: 140px;">${escapeHtml(refInfo.kindLabel)}: ${escapeHtml(refInfo.label)}</span>
                </button>
              ` : ""}
            </div>
          ` : ""}
        </div>
        ${isParent ? `
          <button type="button" class="kanban-group-toggle"
            onclick="event.stopPropagation(); KanbanBoard.toggleGroupCollapsed('${escapeHtml(card.id)}')"
            aria-expanded="${collapsed ? "false" : "true"}"
            title="${collapsed ? "Expandir cartões agrupados" : "Recolher cartões agrupados"}">
            <span class="kanban-group-toggle-label">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              <span>${escapeHtml(countLabel)}</span>
            </span>
            <span class="kanban-group-chevron" aria-hidden="true">
              <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </button>
        ` : ""}
      </article>
    `;
  },

  toggleGroupCollapsed(parentId) {
    const card = this.kanban?.cards.find(c => c.id === parentId);
    if (!card) return;
    card.groupCollapsed = !card.groupCollapsed;
    this.scheduleSave();
    const groupEl = document.querySelector(`[data-kanban-group-id="${parentId}"]`);
    if (groupEl) {
      groupEl.classList.toggle("is-collapsed", card.groupCollapsed);
      groupEl.classList.toggle("is-expanded", !card.groupCollapsed);
      const toggleBtn = groupEl.querySelector(".kanban-group-toggle");
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", card.groupCollapsed ? "false" : "true");
        toggleBtn.title = card.groupCollapsed ? "Expandir cartões agrupados" : "Recolher cartões agrupados";
      }
    } else {
      this.renderBoardColumns();
    }
  }
});
