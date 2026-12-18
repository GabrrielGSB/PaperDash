/* =========================================================================
   9C. QUADRO KANBAN (ESTILO TRELLO: LISTAS, CARTÕES, CHECKLISTS, DRAG & DROP)
========================================================================= */
const KanbanBoard = {
  kanban: null,
  saveTimer: null,
  searchQuery: "",
  filterLabelId: "all",
  filterPriority: "all",
  compactMode: false,
  addingCardListId: null,
  addingListOpen: false,
  editingListTitleId: null,
  openListMenuId: null,

  editingCardId: null,
  isEditingCardDesc: false,
  cardDescCollapsed: false,
  modalChecklist: [],
  modalLabelIds: new Set(),
  modalCoverColor: "",

  _eventsBound: false,
  _dragState: null,
  _panState: null,
  _pressTimer: null,
  _suppressClickUntil: 0,
  kanbanFullscreen: false,

  toggleKanbanFullscreen(forceState) {
    this.kanbanFullscreen = typeof forceState === "boolean" ? forceState : !this.kanbanFullscreen;
    const ws = document.getElementById("kanban-workspace");
    const btn = document.getElementById("kanban-fullscreen-btn");
    if (ws) ws.classList.toggle("is-kanban-fullscreen", this.kanbanFullscreen);
    if (btn) {
      btn.innerHTML = this.kanbanFullscreen
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
      const lbl = this.kanbanFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do quadro";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.kanbanFullscreen ? "Sair da tela cheia" : "Tela cheia do quadro");
      btn.setAttribute("aria-pressed", this.kanbanFullscreen ? "true" : "false");
    }
  },

  COLOR_DEFS: [
    { id: "indigo", label: "Índigo" },
    { id: "sky", label: "Azul" },
    { id: "emerald", label: "Verde" },
    { id: "amber", label: "Âmbar" },
    { id: "rose", label: "Rosa" },
    { id: "purple", label: "Roxo" },
    { id: "slate", label: "Cinza" }
  ],

  PRIORITY_DEFS: {
    none: { label: "Sem prioridade" },
    low: { label: "Baixa" },
    medium: { label: "Média" },
    high: { label: "Alta" }
  },

  genId(prefix = "kb") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  },

  getKanbanId() {
    if (APP.currentPaper?.paper_id) return `paper:${APP.currentPaper.paper_id}`;
    return "global";
  },

  createDefaultKanban(kanbanId) {
    return {
      kanban_id: kanbanId || this.getKanbanId(),
      updated_at: new Date().toISOString(),
      labels: [
        { id: "lbl_prioridade", name: "Prioridade", color: "rose" },
        { id: "lbl_teoria", name: "Teoria", color: "indigo" },
        { id: "lbl_revisar", name: "Revisar", color: "amber" },
        { id: "lbl_concluido", name: "Concluído", color: "emerald" }
      ],
      lists: [
        { id: "lst_todo", title: "A Fazer", collapsed: false },
        { id: "lst_doing", title: "Estudando", collapsed: false },
        { id: "lst_review", title: "Revisar", collapsed: false },
        { id: "lst_done", title: "Concluído", collapsed: false }
      ],
      cards: []
    };
  },

  normalizeRecord(rec, kanbanId) {
    if (!rec || typeof rec !== "object") return this.createDefaultKanban(kanbanId);
    const def = this.createDefaultKanban(kanbanId);
    return {
      kanban_id: kanbanId,
      updated_at: rec.updated_at || new Date().toISOString(),
      labels: Array.isArray(rec.labels) ? rec.labels : def.labels,
      lists: Array.isArray(rec.lists) && rec.lists.length ? rec.lists : def.lists,
      cards: Array.isArray(rec.cards) ? rec.cards : []
    };
  },

  async loadForCurrentContext() {
    const kanbanId = this.getKanbanId();
    let rec = APP.kanbanMemory[kanbanId] || null;
    if (!rec && DB.available) {
      try {
        rec = await DB.getKanban(kanbanId);
      } catch (err) {
        console.warn("Erro ao carregar quadro Kanban:", err);
      }
    }
    this.kanban = this.normalizeRecord(rec, kanbanId);
    APP.kanbanMemory[kanbanId] = this.kanban;
    this.addingCardListId = null;
    this.addingListOpen = false;
    this.editingListTitleId = null;
    this.openListMenuId = null;
    if (APP.activeTab === "kanban") {
      this.renderWorkspace();
    }
  },

  scheduleSave() {
    if (!this.kanban) return;
    this.kanban.updated_at = new Date().toISOString();
    APP.kanbanMemory[this.kanban.kanban_id] = this.kanban;
    if (!DB.available) return;
    clearTimeout(this.saveTimer);
    const snapshot = this.kanban;
    this.saveTimer = setTimeout(async () => {
      try {
        await DB.saveKanban(snapshot);
      } catch (err) {
        console.warn("Erro ao salvar quadro Kanban no IndexedDB:", err);
      }
    }, 250);
  },

  getListCards(listId, includeFiltered = true) {
    if (!this.kanban) return [];
    let cards = this.kanban.cards
      .filter(c => c.listId === listId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!includeFiltered) return cards;
    return cards.filter(c => this.matchesFilters(c));
  },

  matchesFilters(card) {
    const q = (this.searchQuery || "").trim().toLowerCase();
    if (q) {
      const labelNames = (card.labelIds || [])
        .map(lid => this.kanban.labels.find(l => l.id === lid)?.name || "")
        .join(" ")
        .toLowerCase();
      const hay = `${card.title || ""} ${card.description || ""} ${labelNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (this.filterLabelId !== "all") {
      if (!(card.labelIds || []).includes(this.filterLabelId)) return false;
    }
    if (this.filterPriority !== "all") {
      if ((card.priority || "none") !== this.filterPriority) return false;
    }
    return true;
  },

  hasActiveFilter() {
    return !!(this.searchQuery.trim() || this.filterLabelId !== "all" || this.filterPriority !== "all");
  },

  getDueBadgeInfo(dueDateStr) {
    if (!dueDateStr) return null;
    const today = new Date();
    const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const [y, m, d] = dueDateStr.split("-");
    const formatted = (y && m && d) ? `${d}/${m}` : dueDateStr;
    if (dueDateStr < todayYmd) {
      return { text: formatted, status: "overdue", title: "Prazo vencido" };
    }
    if (dueDateStr === todayYmd) {
      return { text: `Hoje`, status: "soon", title: "Vence hoje" };
    }
    return { text: formatted, status: "normal", title: `Entrega em ${formatted}` };
  },

  getPaperRefDisplay(ref) {
    if (!ref || !ref.id || !APP.currentPaper) return null;
    if (ref.kind === "section") {
      const s = (APP.currentPaper.sections || []).find(x => x.id === ref.id);
      if (!s) return null;
      return { label: s.title || s.id, kindLabel: "Seção" };
    }
    if (ref.kind === "vault") {
      const v = (APP.currentPaper.technical_vault || []).find(x => x.id === ref.id);
      if (!v) return null;
      return { label: v.label || v.id, kindLabel: "Cofre" };
    }
    if (ref.kind === "glossary") {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === ref.id);
      if (!g) return null;
      return { label: g.display || g.term || g.id, kindLabel: "Glossário" };
    }
    return null;
  },

  jumpToPaperRef(kind, id) {
    if (!kind || !id || !APP.currentPaper) return;
    if (kind === "section") {
      jumpToSection(id);
      return;
    }
    if (kind === "vault") {
      APP.vaultKind = "all";
      APP.vaultSection = "all";
      APP.highlightVaultId = id;
      switchTab("vault");
      return;
    }
    if (kind === "glossary") {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === id);
      APP.glossaryKind = "all";
      APP.glossaryGroup = "all";
      APP.glossarySearch = g?.term || g?.display || "";
      switchTab("glossary");
    }
  },

  /* -------------------- RENDERIZAÇÃO DO WORKSPACE -------------------- */
  async renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    if (!this.kanban || this.kanban.kanban_id !== this.getKanbanId()) {
      await this.loadForCurrentContext();
      if (APP.activeTab !== "kanban") return;
    }
    this.bindGlobalEvents();

    const sections = APP.currentPaper?.sections || [];
    const totalCards = this.kanban.cards.length;
    const labels = this.kanban.labels || [];

    main.innerHTML = `
      <div id="kanban-workspace" class="kanban-workspace relative${this.kanbanFullscreen ? ' is-kanban-fullscreen' : ''}" onclick="KanbanBoard.closeListMenus()">
        <div class="kanban-toolbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
          <div class="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div class="kanban-search-wrap">
              <input id="kanban-search-input" type="text" value="${escapeHtml(this.searchQuery)}"
                oninput="KanbanBoard.setSearch(this.value)"
                placeholder="Buscar cartões ou etiquetas..."
                class="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
            </div>

            <select onchange="KanbanBoard.setLabelFilter(this.value)"
              class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200 outline-none">
              <option value="all" ${this.filterLabelId === "all" ? "selected" : ""}>Etiqueta: Todas</option>
              ${labels.map(l => `<option value="${escapeHtml(l.id)}" ${this.filterLabelId === l.id ? "selected" : ""}>${escapeHtml(l.name)}</option>`).join("")}
            </select>

            <select onchange="KanbanBoard.setPriorityFilter(this.value)"
              class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200 outline-none">
              <option value="all" ${this.filterPriority === "all" ? "selected" : ""}>Prioridade: Todas</option>
              <option value="high" ${this.filterPriority === "high" ? "selected" : ""}>Alta</option>
              <option value="medium" ${this.filterPriority === "medium" ? "selected" : ""}>Média</option>
              <option value="low" ${this.filterPriority === "low" ? "selected" : ""}>Baixa</option>
            </select>

            ${this.hasActiveFilter() ? `
              <button type="button" onclick="KanbanBoard.clearFilters()"
                class="px-2.5 py-1.5 rounded-xl text-xs font-medium text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-slate-800 transition">
                Limpar filtros
              </button>
            ` : ""}
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <span class="text-xs text-slate-400 hidden sm:inline tabular-nums">${totalCards} ${totalCards === 1 ? "cartão" : "cartões"}</span>

            <button type="button" onclick="KanbanBoard.toggleCompactMode()"
              title="${this.compactMode ? "Modo detalhado" : "Modo compacto"}"
              class="px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${this.compactMode
                ? "bg-brand-600 text-white border-brand-600 shadow-sm"
                : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"}">
              Compacto
            </button>

            ${sections.length ? `
              <button type="button" onclick="KanbanBoard.generateCardsFromSections()"
                title="Criar cartões a partir das seções do artigo"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                Gerar das Seções
              </button>
            ` : ""}

            <button type="button" onclick="KanbanBoard.openNewListComposer()"
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>Nova lista</span>
            </button>
          </div>
        </div>

        <div id="kanban-board-scroll" class="kanban-board-scroll" oncontextmenu="event.preventDefault()">
          ${this.buildColumnsHTML()}
        </div>
        <button type="button" id="kanban-fullscreen-btn" onclick="event.stopPropagation(); KanbanBoard.toggleKanbanFullscreen()"
          title="${this.kanbanFullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia do quadro'}"
          aria-label="${this.kanbanFullscreen ? 'Sair da tela cheia' : 'Tela cheia do quadro'}"
          aria-pressed="${this.kanbanFullscreen ? 'true' : 'false'}"
          class="board-fullscreen-btn fixed bottom-4 right-4 z-30">
          ${this.kanbanFullscreen
            ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
            : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`}
        </button>
      </div>
    `;
    if (typeof initCustomSelects === "function") initCustomSelects(main);
  },

  renderBoardColumns() {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) {
      this.renderWorkspace();
      return;
    }
    const prevScrollLeft = scroll.scrollLeft;
    scroll.innerHTML = this.buildColumnsHTML();
    scroll.scrollLeft = prevScrollLeft;
  },

  buildColumnsHTML() {
    if (!this.kanban) return "";
    const lists = this.kanban.lists || [];
    const filtering = this.hasActiveFilter();

    const colsHtml = lists.map((list, idx) => {
      const cards = this.getListCards(list.id, true);
      const totalInList = this.getListCards(list.id, false).length;
      const isEditingTitle = this.editingListTitleId === list.id;
      const isMenuOpen = this.openListMenuId === list.id;
      const isAddingCard = this.addingCardListId === list.id;

      return `
        <section class="kanban-column" data-kanban-list-id="${escapeHtml(list.id)}">
          <div class="kanban-column-header">
            <div class="kanban-list-drag-handle" title="Arrastar para reordenar lista">
              <svg class="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01" />
              </svg>
            </div>

            ${isEditingTitle ? `
              <input id="kanban-list-title-input-${escapeHtml(list.id)}" type="text"
                value="${escapeHtml(list.title)}"
                onkeydown="KanbanBoard.onListTitleKeyDown(event, '${escapeHtml(list.id)}')"
                onblur="KanbanBoard.commitListTitle('${escapeHtml(list.id)}', this.value)"
                class="flex-1 min-w-0 px-2 py-1 rounded-lg border border-brand-500 bg-white dark:bg-slate-950 text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none" />
            ` : `
              <button type="button" onclick="KanbanBoard.beginEditListTitle('${escapeHtml(list.id)}')"
                title="Clique para renomear"
                class="flex-1 min-w-0 text-left text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate hover:text-brand-600 dark:hover:text-brand-400 transition">
                ${escapeHtml(list.title)}
              </button>
            `}

            <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              ${filtering ? `${cards.length}/${totalInList}` : totalInList}
            </span>

            <div class="relative shrink-0" onclick="event.stopPropagation()">
              <button type="button" onclick="KanbanBoard.toggleListMenu('${escapeHtml(list.id)}')"
                title="Opções da lista" aria-label="Opções da lista ${escapeHtml(list.title)}"
                class="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v.01M12 12v.01M12 19v.01" />
                </svg>
              </button>
              ${isMenuOpen ? `
                <div class="kanban-list-menu bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 space-y-0.5">
                  <button type="button" onclick="KanbanBoard.beginEditListTitle('${escapeHtml(list.id)}')"
                    class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">Renomear lista</button>
                  <button type="button" onclick="KanbanBoard.openAddCard('${escapeHtml(list.id)}')"
                    class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">Adicionar cartão</button>
                  ${idx > 0 ? `
                    <button type="button" onclick="KanbanBoard.moveList('${escapeHtml(list.id)}', -1)"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">Mover para esquerda</button>
                  ` : ""}
                  ${idx < lists.length - 1 ? `
                    <button type="button" onclick="KanbanBoard.moveList('${escapeHtml(list.id)}', 1)"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">Mover para direita</button>
                  ` : ""}
                  ${totalInList > 0 ? `
                    <button type="button" onclick="KanbanBoard.promptClearList('${escapeHtml(list.id)}')"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-slate-800">Limpar cartões (${totalInList})</button>
                  ` : ""}
                  <button type="button" onclick="KanbanBoard.promptDeleteList('${escapeHtml(list.id)}')"
                    class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40">Excluir lista</button>
                </div>
              ` : ""}
            </div>
          </div>

          <div class="kanban-cards-list" data-kanban-cards-host="${escapeHtml(list.id)}">
            ${cards.map(c => this.buildCardHTML(c)).join("")}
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
        </section>
      `;
    }).join("");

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
    ` : `
      <button type="button" onclick="KanbanBoard.openNewListComposer()" class="kanban-add-list-btn">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        <span>Adicionar outra lista</span>
      </button>
    `;

    return colsHtml + addListHtml;
  },

  buildCardHTML(card) {
    const labels = (card.labelIds || [])
      .map(lid => this.kanban.labels.find(l => l.id === lid))
      .filter(Boolean);
    const checklist = Array.isArray(card.checklist) ? card.checklist : [];
    const chkDone = checklist.filter(i => i.done).length;
    const due = this.getDueBadgeInfo(card.dueDate);
    const refInfo = this.getPaperRefDisplay(card.paperRef);
    const hasDesc = !!(card.description && card.description.trim());
    const prio = card.priority && card.priority !== "none" ? card.priority : null;

    return `
      <article class="kanban-card" data-kanban-card-id="${escapeHtml(card.id)}"
        onclick="KanbanBoard.onCardClick(event, '${escapeHtml(card.id)}')">
        ${card.coverColor ? `<div class="kanban-card-cover kb-bg-${escapeHtml(card.coverColor)}"></div>` : ""}
        <div class="kanban-card-body">
          ${!this.compactMode && labels.length ? `
            <div class="flex flex-wrap gap-1 mb-1.5">
              ${labels.map(l => `
                <span class="kanban-label-pill kb-pill-${escapeHtml(l.color || "indigo")}">${escapeHtml(l.name)}</span>
              `).join("")}
            </div>
          ` : ""}

          <div class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug break-words">
            ${escapeHtml(card.title)}
          </div>

          ${!this.compactMode && (hasDesc || checklist.length || due || prio || refInfo) ? `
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
      </article>
    `;
  },

  /* -------------------- FILTROS E AÇÕES DA BARRA -------------------- */
  setSearch(val) {
    this.searchQuery = val || "";
    this.renderBoardColumns();
  },

  setLabelFilter(val) {
    this.filterLabelId = val || "all";
    this.renderWorkspace();
  },

  setPriorityFilter(val) {
    this.filterPriority = val || "all";
    this.renderWorkspace();
  },

  clearFilters() {
    this.searchQuery = "";
    this.filterLabelId = "all";
    this.filterPriority = "all";
    this.renderWorkspace();
  },

  toggleCompactMode() {
    this.compactMode = !this.compactMode;
    this.renderWorkspace();
  },

  generateCardsFromSections() {
    if (!APP.currentPaper || !Array.isArray(APP.currentPaper.sections) || !this.kanban) return;
    if (!this.kanban.lists.length) {
      this.kanban.lists.push({ id: this.genId("lst"), title: "A Fazer", collapsed: false });
    }
    const targetListId = this.kanban.lists[0].id;
    const existingRefs = new Set(
      this.kanban.cards
        .filter(c => c.paperRef?.kind === "section" && c.paperRef.id)
        .map(c => c.paperRef.id)
    );
    const sections = [...APP.currentPaper.sections].sort((a, b) => (a.order || 0) - (b.order || 0));
    let nextOrder = this.getListCards(targetListId, false).length;
    let added = 0;

    for (const sec of sections) {
      if (existingRefs.has(sec.id)) continue;
      const now = new Date().toISOString();
      this.kanban.cards.push({
        id: this.genId("card"),
        listId: targetListId,
        order: nextOrder++,
        title: sec.title || sec.id,
        description: sec.summary || "",
        coverColor: "",
        labelIds: [],
        dueDate: "",
        priority: "none",
        paperRef: { kind: "section", id: sec.id },
        checklist: [],
        createdAt: now,
        updatedAt: now
      });
      added++;
    }

    if (!added) {
      showToast("Todas as seções já possuem cartões vinculados.", "info");
      return;
    }
    this.scheduleSave();
    this.renderWorkspace();
    showToast(`${added} cartão(ões) criado(s) a partir das seções.`, "success");
  },

  /* -------------------- LISTAS: CRIAR, RENOMEAR, MOVER, EXCLUIR -------------------- */
  openNewListComposer() {
    this.addingListOpen = true;
    this.addingCardListId = null;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById("kanban-new-list-input");
      inp?.focus();
      inp?.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
    });
  },

  onNewListKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.submitNewList();
    } else if (e.key === "Escape") {
      this.cancelNewList();
    }
  },

  submitNewList() {
    const inp = document.getElementById("kanban-new-list-input");
    const title = (inp?.value || "").trim();
    if (!title) {
      showToast("Digite um nome para a lista.", "error");
      inp?.focus();
      return;
    }
    this.kanban.lists.push({ id: this.genId("lst"), title, collapsed: false });
    this.addingListOpen = false;
    this.scheduleSave();
    this.renderBoardColumns();
  },

  cancelNewList() {
    this.addingListOpen = false;
    this.renderBoardColumns();
  },

  toggleListMenu(listId) {
    this.openListMenuId = this.openListMenuId === listId ? null : listId;
    this.renderBoardColumns();
  },

  closeListMenus() {
    if (this.openListMenuId) {
      this.openListMenuId = null;
      this.renderBoardColumns();
    }
  },

  beginEditListTitle(listId) {
    this.editingListTitleId = listId;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById(`kanban-list-title-input-${listId}`);
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  },

  onListTitleKeyDown(e, listId) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.commitListTitle(listId, e.target.value);
    } else if (e.key === "Escape") {
      this.editingListTitleId = null;
      this.renderBoardColumns();
    }
  },

  commitListTitle(listId, rawTitle) {
    if (this.editingListTitleId !== listId) return;
    this.editingListTitleId = null;
    const title = (rawTitle || "").trim();
    const list = this.kanban.lists.find(l => l.id === listId);
    if (list && title && list.title !== title) {
      list.title = title;
      this.scheduleSave();
    }
    this.renderBoardColumns();
  },

  moveList(listId, delta) {
    this.openListMenuId = null;
    const idx = this.kanban.lists.findIndex(l => l.id === listId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= this.kanban.lists.length) return;
    const [moved] = this.kanban.lists.splice(idx, 1);
    this.kanban.lists.splice(target, 0, moved);
    this.scheduleSave();
    this.renderBoardColumns();
  },

  promptClearList(listId) {
    this.openListMenuId = null;
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = `Remover todos os cartões da lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Cartões da lista removidos.", "info");
      };
      openModal("confirm-modal");
    }
  },

  promptDeleteList(listId) {
    this.openListMenuId = null;
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const count = this.getListCards(listId, false).length;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = count
        ? `Excluir a lista "${list.title}" e seus ${count} cartão(ões)?`
        : `Excluir a lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.lists = this.kanban.lists.filter(l => l.id !== listId);
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Lista excluída.", "info");
      };
      openModal("confirm-modal");
    }
  },

  /* -------------------- CARTÕES: CRIAR INLINE -------------------- */
  openAddCard(listId) {
    this.addingCardListId = listId;
    this.addingListOpen = false;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const ta = document.getElementById(`kanban-new-card-title-${listId}`);
      if (ta) {
        if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(ta.parentElement || document.getElementById("kanban-board-scroll"));
        if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
        ta.focus();
      }
    });
  },

  onNewCardKeyDown(e, listId) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      this.submitNewCard(listId, true);
    } else if (e.key === "Escape") {
      this.cancelAddCard();
    }
  },

  submitNewCard(listId, keepOpen = false) {
    const ta = document.getElementById(`kanban-new-card-title-${listId}`);
    const title = (ta?.value || "").trim();
    if (!title) {
      showToast("Digite um título para o cartão.", "error");
      ta?.focus();
      return;
    }
    const order = this.getListCards(listId, false).length;
    const now = new Date().toISOString();
    this.kanban.cards.push({
      id: this.genId("card"),
      listId,
      order,
      title,
      description: "",
      coverColor: "",
      labelIds: [],
      dueDate: "",
      priority: "none",
      paperRef: null,
      checklist: [],
      createdAt: now,
      updatedAt: now
    });
    this.addingCardListId = keepOpen ? listId : null;
    this.scheduleSave();
    this.renderWorkspace();
    if (keepOpen) {
      requestAnimationFrame(() => {
        const ta = document.getElementById(`kanban-new-card-title-${listId}`);
        if (ta) {
          if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(ta.parentElement || document.getElementById("kanban-board-scroll"));
          if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
          ta.focus();
        }
      });
    }
  },

  cancelAddCard() {
    this.addingCardListId = null;
    this.renderBoardColumns();
  },

  onCardClick(e, cardId) {
    if (Date.now() < this._suppressClickUntil) return;
    if (e.target.closest("button")) return;
    this.openCardModal(cardId);
  },

  /* -------------------- MODAL DO CARTÃO -------------------- */
  openCardModal(cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;

    this.editingCardId = card.id;
    this.modalCoverColor = card.coverColor || "";
    this.modalLabelIds = new Set(Array.isArray(card.labelIds) ? card.labelIds : []);
    this.modalChecklist = Array.isArray(card.checklist)
      ? card.checklist.map(i => ({ id: i.id || this.genId("chk"), text: i.text || "", done: !!i.done }))
      : [];

    document.getElementById("kanban-card-title-input").value = card.title || "";
    document.getElementById("kanban-card-desc-input").value = card.description || "";
    document.getElementById("kanban-card-priority-select").value = card.priority || "none";
    document.getElementById("kanban-card-due-input").value = card.dueDate || "";

    const listSel = document.getElementById("kanban-card-list-select");
    listSel.innerHTML = (this.kanban.lists || [])
      .map(l => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.title)}</option>`)
      .join("");
    listSel.value = card.listId;
    this.syncCardPositionSelect(card.listId, card.id);

    this.populatePaperRefSelect(card.paperRef);
    this.renderModalCoverPicker();
    this.renderModalLabelsPicker();
    this.renderModalChecklist();
    this.setCardDescEditMode(false);
    this.setCardDescCollapsed(false);

    openModal("kanban-card-modal");
    requestAnimationFrame(() => {
      const modal = document.getElementById("kanban-card-modal");
      initTypingRiseMirrors(modal);
      if (typeof syncAllTypingRiseMirrors === "function") syncAllTypingRiseMirrors(modal);
    });
  },

  syncCardPositionSelect(listId, cardId = null) {
    const posSel = document.getElementById("kanban-card-pos-select");
    if (!posSel || !this.kanban) return;
    const listCards = this.getListCards(listId, false);
    const sameList = cardId && listCards.some(c => c.id === cardId);
    const maxPos = sameList ? listCards.length : listCards.length + 1;
    const curIdx = sameList ? listCards.findIndex(c => c.id === cardId) : listCards.length;
    posSel.innerHTML = Array.from({ length: Math.max(1, maxPos) }, (_, i) =>
      `<option value="${i}">${i + 1}</option>`
    ).join("");
    posSel.value = String(Math.max(0, curIdx));
    if (typeof refreshCustomSelect === "function") refreshCustomSelect(posSel);
  },

  onModalListChange() {
    const listId = document.getElementById("kanban-card-list-select")?.value;
    if (listId) this.syncCardPositionSelect(listId, this.editingCardId);
  },

  populatePaperRefSelect(currentRef) {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel) return;

    const paper = APP.currentPaper;
    if (!paper) {
      sel.innerHTML = `<option value="">Nenhum artigo aberto</option>`;
      sel.disabled = true;
      if (goBtn) goBtn.classList.add("hidden");
      return;
    }

    sel.disabled = false;
    const sections = [...(paper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    const vault = paper.technical_vault || [];
    const glossary = paper.glossary || [];

    const curVal = currentRef?.kind && currentRef?.id ? `${currentRef.kind}:${currentRef.id}` : "";

    sel.innerHTML = [
      `<option value="">Nenhum vínculo</option>`,
      sections.length ? `<optgroup label="Seções">${sections.map(s => `<option value="section:${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`).join("")}</optgroup>` : "",
      vault.length ? `<optgroup label="Cofre Técnico">${vault.map(v => `<option value="vault:${escapeHtml(v.id)}">${escapeHtml(v.label || v.id)}</option>`).join("")}</optgroup>` : "",
      glossary.length ? `<optgroup label="Glossário">${glossary.map(g => `<option value="glossary:${escapeHtml(g.id)}">${escapeHtml(g.display || g.term || g.id)}</option>`).join("")}</optgroup>` : ""
    ].join("");
    sel.value = curVal;
    this.syncPaperRefGoBtn();
  },

  syncPaperRefGoBtn() {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel || !goBtn) return;
    goBtn.classList.toggle("hidden", !sel.value);
  },

  jumpFromModalRef() {
    const val = document.getElementById("kanban-card-ref-select")?.value || "";
    if (!val.includes(":")) return;
    const [kind, ...rest] = val.split(":");
    const id = rest.join(":");
    closeModal("kanban-card-modal");
    this.jumpToPaperRef(kind, id);
  },

  renderModalCoverPicker() {
    const host = document.getElementById("kanban-card-cover-picker");
    if (!host) return;
    host.innerHTML = [
      `<button type="button" onclick="KanbanBoard.setModalCover('')" title="Sem capa"
        class="kanban-cover-btn ${!this.modalCoverColor ? "is-active" : ""}">×</button>`,
      ...this.COLOR_DEFS.map(c => `
        <button type="button" onclick="KanbanBoard.setModalCover('${c.id}')" title="${c.label}"
          class="kanban-cover-btn kb-bg-${c.id} ${this.modalCoverColor === c.id ? "is-active" : ""}"></button>
      `)
    ].join("");
  },

  setModalCover(colorId) {
    this.modalCoverColor = colorId || "";
    this.renderModalCoverPicker();
  },

  renderModalLabelsPicker() {
    const host = document.getElementById("kanban-card-labels-picker");
    const colorSel = document.getElementById("kanban-new-label-color");
    if (colorSel && !colorSel.options.length) {
      colorSel.innerHTML = this.COLOR_DEFS
        .map(c => `<option value="${c.id}">${c.label}</option>`)
        .join("");
    }
    if (!host || !this.kanban) return;
    const labels = this.kanban.labels || [];
    if (!labels.length) {
      host.innerHTML = `<span class="text-xs text-slate-400">Nenhuma etiqueta criada ainda.</span>`;
      return;
    }
    host.innerHTML = labels.map(l => {
      const active = this.modalLabelIds.has(l.id);
      return `
        <div class="inline-flex items-center rounded-xl overflow-hidden border ${active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 dark:border-slate-700"}">
          <button type="button" onclick="KanbanBoard.toggleModalLabel('${escapeHtml(l.id)}')"
            class="px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 kb-pill-${escapeHtml(l.color || "indigo")}">
            <span>${escapeHtml(l.name)}</span>
            ${active ? `<span>✓</span>` : ""}
          </button>
          <button type="button" onclick="KanbanBoard.deleteBoardLabel('${escapeHtml(l.id)}')"
            title="Remover etiqueta do quadro" aria-label="Remover etiqueta ${escapeHtml(l.name)}"
            class="px-1.5 py-1 text-[11px] bg-white dark:bg-slate-900 text-slate-400 hover:text-rose-600 transition">×</button>
        </div>
      `;
    }).join("");
  },

  toggleModalLabel(labelId) {
    if (this.modalLabelIds.has(labelId)) this.modalLabelIds.delete(labelId);
    else this.modalLabelIds.add(labelId);
    this.renderModalLabelsPicker();
  },

  createBoardLabel() {
    const nameEl = document.getElementById("kanban-new-label-name");
    const colorEl = document.getElementById("kanban-new-label-color");
    const name = (nameEl?.value || "").trim();
    if (!name) {
      showToast("Digite um nome para a etiqueta.", "error");
      nameEl?.focus();
      return;
    }
    const id = this.genId("lbl");
    const color = colorEl?.value || "indigo";
    this.kanban.labels.push({ id, name, color });
    this.modalLabelIds.add(id);
    if (nameEl) nameEl.value = "";
    this.scheduleSave();
    this.renderModalLabelsPicker();
  },

  deleteBoardLabel(labelId) {
    this.kanban.labels = (this.kanban.labels || []).filter(l => l.id !== labelId);
    this.modalLabelIds.delete(labelId);
    for (const c of this.kanban.cards) {
      if (Array.isArray(c.labelIds)) {
        c.labelIds = c.labelIds.filter(id => id !== labelId);
      }
    }
    this.scheduleSave();
    this.renderModalLabelsPicker();
  },

  toggleCardDescCollapse() {
    this.setCardDescCollapsed(!this.cardDescCollapsed);
  },

  setCardDescCollapsed(collapsed) {
    this.cardDescCollapsed = !!collapsed;
    if (this.cardDescCollapsed && this.isEditingCardDesc) {
      this.setCardDescEditMode(false);
    }
    const body = document.getElementById("kanban-card-desc-body");
    const hint = document.getElementById("kanban-card-desc-hint");
    const btn = document.getElementById("kanban-card-desc-collapse-btn");
    const icon = document.getElementById("kanban-card-desc-collapse-icon");

    if (body) body.classList.toggle("hidden", this.cardDescCollapsed);
    if (hint) hint.classList.toggle("hidden", this.cardDescCollapsed);
    if (btn) {
      btn.setAttribute("aria-expanded", String(!this.cardDescCollapsed));
      btn.title = this.cardDescCollapsed ? "Expandir descrição" : "Recolher descrição";
    }
    if (icon) icon.classList.toggle("-rotate-90", this.cardDescCollapsed);
  },

  setCardDescEditMode(editing, caretPos = null) {
    this.isEditingCardDesc = !!editing;
    const preview = document.getElementById("kanban-card-desc-preview");
    const wrap = document.getElementById("kanban-card-desc-editor-wrap");
    const ta = document.getElementById("kanban-card-desc-input");
    const hint = document.getElementById("kanban-card-desc-hint");

    if (preview) preview.classList.toggle("hidden", this.isEditingCardDesc);
    if (wrap) wrap.classList.toggle("hidden", !this.isEditingCardDesc);
    if (hint) {
      hint.textContent = this.isEditingCardDesc
        ? "Esc ou clique fora para visualizar"
        : "Clique 3× para editar";
    }

    if (this.isEditingCardDesc && ta) {
      if (typeof initTypingRiseMirrors === "function" && wrap) {
        initTypingRiseMirrors(wrap);
      }
      if (typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(ta, true);
      }
      ta.focus({ preventScroll: true });
      const pos = caretPos == null
        ? ta.value.length
        : Math.max(0, Math.min(ta.value.length, caretPos));
      ta.setSelectionRange(pos, pos);
      this.scrollTextareaToCaret(ta, pos);
      try {
        ta.scrollIntoView({ block: "nearest", behavior: "instant" });
      } catch (_) {
        ta.scrollIntoView({ block: "nearest" });
      }
      if (typeof syncTypingRiseMirror === "function") {
        syncTypingRiseMirror(ta, true);
      }
      requestAnimationFrame(() => {
        if (!this.isEditingCardDesc || !ta.isConnected) return;
        this.scrollTextareaToCaret(ta, pos);
        if (typeof syncTypingRiseMirror === "function") {
          syncTypingRiseMirror(ta, true);
        }
      });
    } else {
      this.updateCardDescPreview();
    }
  },

  scrollTextareaToCaret(ta, pos) {
    if (!ta || ta.clientWidth === 0 || ta.clientHeight === 0) return;
    const cs = window.getComputedStyle(ta);
    const div = document.createElement("div");
    div.style.position = "fixed";
    div.style.visibility = "hidden";
    div.style.top = "-9999px";
    div.style.left = "-9999px";
    div.style.pointerEvents = "none";
    div.style.boxSizing = cs.boxSizing;
    div.style.width = `${ta.clientWidth}px`;
    div.style.paddingTop = cs.paddingTop;
    div.style.paddingRight = cs.paddingRight;
    div.style.paddingBottom = cs.paddingBottom;
    div.style.paddingLeft = cs.paddingLeft;
    div.style.fontFamily = cs.fontFamily;
    div.style.fontSize = cs.fontSize;
    div.style.fontWeight = cs.fontWeight;
    div.style.fontStyle = cs.fontStyle;
    div.style.letterSpacing = cs.letterSpacing;
    div.style.wordSpacing = cs.wordSpacing;
    div.style.lineHeight = cs.lineHeight;
    div.style.tabSize = cs.tabSize;
    div.style.whiteSpace = "pre-wrap";
    div.style.overflowWrap = "break-word";
    div.style.wordBreak = "normal";

    div.textContent = ta.value.slice(0, pos);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    div.appendChild(marker);
    document.body.appendChild(div);
    const markerTop = marker.offsetTop;
    document.body.removeChild(div);

    const lineH = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 14) * 1.5 || 20;
    const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
    const targetScrollTop = Math.max(
      0,
      Math.min(maxScroll, markerTop - Math.floor(ta.clientHeight / 2) + Math.floor(lineH / 2))
    );
    ta.scrollTop = targetScrollTop;
    const mirror = ta._typingRiseState?.mirror;
    if (mirror) {
      mirror.scrollTop = ta.scrollTop;
      mirror.scrollLeft = ta.scrollLeft;
    }
  },

  onCardDescPreviewClick(e) {
    if (e.detail !== 3) return;
    const preview = document.getElementById("kanban-card-desc-preview");
    const rawText = document.getElementById("kanban-card-desc-input")?.value || "";
    const caretPos = preview
      ? this.findRawOffsetFromRenderedClick(preview, rawText, e.clientX, e.clientY)
      : rawText.length;
    try {
      window.getSelection()?.removeAllRanges?.();
    } catch (_) {}
    this.setCardDescEditMode(true, caretPos);
  },

  findRawOffsetFromRenderedClick(previewEl, rawText, clientX, clientY) {
    if (!rawText || !rawText.trim()) return 0;
    let node = null;
    let offset = 0;
    if (typeof document.caretPositionFromPoint === "function") {
      const pos = document.caretPositionFromPoint(clientX, clientY);
      if (pos) {
        node = pos.offsetNode;
        offset = pos.offset;
      }
    } else if (typeof document.caretRangeFromPoint === "function") {
      const range = document.caretRangeFromPoint(clientX, clientY);
      if (range) {
        node = range.startContainer;
        offset = range.startOffset;
      }
    }
    if (!node || !previewEl.contains(node)) return rawText.length;

    let renderedPrefix = "";
    try {
      const r = document.createRange();
      r.setStart(previewEl, 0);
      r.setEnd(node, offset);
      renderedPrefix = r.toString();
    } catch (_) {
      return rawText.length;
    }

    const renderedFull = previewEl.innerText || previewEl.textContent || "";
    const expectedRatio = renderedPrefix.length / Math.max(1, renderedFull.length);
    const expectedPos = Math.round(expectedRatio * rawText.length);

    const before = renderedPrefix.slice(-24).replace(/\s+/g, " ").trimStart();
    const after = renderedFull.slice(renderedPrefix.length, renderedPrefix.length + 24).replace(/\s+/g, " ").trimEnd();

    const findClosestIndex = (haystack, needle, target, addLen = 0) => {
      if (!needle) return -1;
      let best = -1;
      let bestDist = Infinity;
      let from = 0;
      while (from <= haystack.length - needle.length) {
        const idx = haystack.indexOf(needle, from);
        if (idx === -1) break;
        const pos = idx + addLen;
        const dist = Math.abs(pos - target);
        if (dist < bestDist) {
          bestDist = dist;
          best = pos;
        }
        from = idx + 1;
      }
      return best;
    };

    const lengths = [18, 12, 8, 5, 3];
    if (before) {
      const afterProbe = after.slice(0, 4);
      for (const len of lengths) {
        if (before.length < len) continue;
        const sub = before.slice(-len);
        const idx = findClosestIndex(rawText, sub, expectedPos, sub.length);
        if (idx !== -1) {
          if (afterProbe) {
            const ahead = rawText.slice(idx, idx + 12);
            if (ahead.includes(afterProbe)) return idx;
          } else {
            return idx;
          }
        }
      }
      for (const len of lengths) {
        if (before.length < len) continue;
        const sub = before.slice(-len);
        const idx = findClosestIndex(rawText, sub, expectedPos, sub.length);
        if (idx !== -1) return idx;
      }
    } else if (after) {
      for (const len of lengths) {
        if (after.length < len) continue;
        const sub = after.slice(0, len);
        const idx = findClosestIndex(rawText, sub, expectedPos, 0);
        if (idx !== -1) return idx;
      }
    }

    return Math.max(0, Math.min(rawText.length, expectedPos));
  },

  onCardDescBlur() {
    this.setCardDescEditMode(false);
  },

  onCardDescKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.setCardDescEditMode(false);
    }
  },

  updateCardDescPreview() {
    const preview = document.getElementById("kanban-card-desc-preview");
    const val = document.getElementById("kanban-card-desc-input")?.value || "";
    if (!preview) return;
    if (!val.trim()) {
      preview.innerHTML = `<span class="text-xs text-slate-400 italic">Sem descrição ainda. Clique 3 vezes para editar...</span>`;
      return;
    }
    preview.innerHTML = typeof linkifyHtmlGlossaryTerms === "function"
      ? linkifyHtmlGlossaryTerms(renderMarkdownRichText(val))
      : renderRichText(val);
  },

  renderModalChecklist() {
    const barEl = document.getElementById("kanban-card-chk-progress");
    const txtEl = document.getElementById("kanban-card-chk-text");
    const host = document.getElementById("kanban-card-chk-list");
    if (!host) return;

    const total = this.modalChecklist.length;
    const done = this.modalChecklist.filter(i => i.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    if (barEl) barEl.style.width = `${pct}%`;
    if (txtEl) txtEl.textContent = `${done}/${total} (${pct}%)`;

    if (!total) {
      host.innerHTML = `<div class="text-xs text-slate-400 italic py-1">Nenhum item na checklist.</div>`;
      return;
    }

    host.innerHTML = this.modalChecklist.map((item, idx) => `
      <div class="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
        <input type="checkbox" ${item.done ? "checked" : ""}
          onchange="KanbanBoard.toggleChecklistItem(${idx})"
          class="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-brand-600 focus:ring-brand-500 shrink-0" />
        <input type="text" value="${escapeHtml(item.text)}"
          oninput="KanbanBoard.modalChecklist[${idx}].text = this.value"
          class="flex-1 min-w-0 bg-transparent text-xs sm:text-sm outline-none ${item.done ? "line-through text-slate-400" : "text-slate-800 dark:text-slate-100"}" />
        <button type="button" onclick="KanbanBoard.removeChecklistItem(${idx})"
          title="Remover item" class="p-1 text-slate-400 hover:text-rose-600 transition shrink-0">×</button>
      </div>
    `).join("");
  },

  toggleChecklistItem(idx) {
    const item = this.modalChecklist[idx];
    if (!item) return;
    item.done = !item.done;
    this.renderModalChecklist();
  },

  removeChecklistItem(idx) {
    this.modalChecklist.splice(idx, 1);
    this.renderModalChecklist();
  },

  onChecklistInputKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.addChecklistItem();
    }
  },

  addChecklistItem() {
    const inp = document.getElementById("kanban-card-chk-input");
    const text = (inp?.value || "").trim();
    if (!text) return;
    this.modalChecklist.push({ id: this.genId("chk"), text, done: false });
    if (inp) {
      inp.value = "";
      inp.focus();
    }
    this.renderModalChecklist();
  },

  saveCardModal() {
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;

    const title = (document.getElementById("kanban-card-title-input")?.value || "").trim();
    if (!title) {
      showToast("O título do cartão não pode ficar vazio.", "error");
      document.getElementById("kanban-card-title-input")?.focus();
      return;
    }

    const targetListId = document.getElementById("kanban-card-list-select")?.value || card.listId;
    const targetPos = parseInt(document.getElementById("kanban-card-pos-select")?.value || "0", 10);
    const description = (document.getElementById("kanban-card-desc-input")?.value || "").trim();
    const priority = document.getElementById("kanban-card-priority-select")?.value || "none";
    const dueDate = document.getElementById("kanban-card-due-input")?.value || "";
    const refRaw = document.getElementById("kanban-card-ref-select")?.value || "";

    card.title = title;
    card.description = description;
    card.priority = priority;
    card.dueDate = dueDate;
    card.coverColor = this.modalCoverColor || "";
    const validLabels = new Set((this.kanban.labels || []).map(l => l.id));
    card.labelIds = Array.from(this.modalLabelIds).filter(id => validLabels.has(id));
    card.checklist = this.modalChecklist
      .map(i => ({ id: i.id || this.genId("chk"), text: (i.text || "").trim(), done: !!i.done }))
      .filter(i => i.text);

    if (refRaw && refRaw.includes(":")) {
      const [kind, ...rest] = refRaw.split(":");
      card.paperRef = { kind, id: rest.join(":") };
    } else {
      card.paperRef = null;
    }

    card.updatedAt = new Date().toISOString();

    const oldListId = card.listId;
    this.moveCardToPosition(card.id, targetListId, Number.isFinite(targetPos) ? targetPos : 0, oldListId);

    this.scheduleSave();
    closeModal("kanban-card-modal");
    this.editingCardId = null;
    this.renderWorkspace();
    showToast("Cartão atualizado.", "success");
  },

  duplicateEditingCard() {
    const src = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!src) return;
    const siblings = this.getListCards(src.listId, false);
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = this.genId("card");
    copy.title = `${src.title} (cópia)`;
    copy.order = siblings.length;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    if (Array.isArray(copy.checklist)) {
      copy.checklist = copy.checklist.map(i => ({ ...i, id: this.genId("chk") }));
    }
    this.kanban.cards.push(copy);
    this.scheduleSave();
    closeModal("kanban-card-modal");
    this.editingCardId = null;
    this.renderWorkspace();
    showToast("Cartão duplicado.", "success");
  },

  promptDeleteEditingCard() {
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = `Tem certeza que deseja excluir o cartão "${card.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.cards = this.kanban.cards.filter(c => c.id !== card.id);
        this.reindexList(card.listId);
        this.scheduleSave();
        closeModal("kanban-card-modal");
        this.editingCardId = null;
        this.renderWorkspace();
        showToast("Cartão excluído.", "info");
      };
      openModal("confirm-modal");
    }
  },

  reindexList(listId) {
    const listCards = this.kanban.cards
      .filter(c => c.listId === listId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    listCards.forEach((c, idx) => { c.order = idx; });
  },

  moveCardToPosition(cardId, targetListId, targetIndex, prevListId = null) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card) return;
    const sourceListId = prevListId || card.listId;
    card.listId = targetListId;

    const targetCards = this.kanban.cards
      .filter(c => c.listId === targetListId && c.id !== cardId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const clamped = Math.max(0, Math.min(targetIndex, targetCards.length));
    targetCards.splice(clamped, 0, card);
    targetCards.forEach((c, idx) => { c.order = idx; });

    if (sourceListId !== targetListId) {
      this.reindexList(sourceListId);
    }
  },

  /* -------------------- DRAG & DROP (POINTER EVENTS) -------------------- */
  bindGlobalEvents() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    document.addEventListener("pointerdown", (e) => {
      if (APP.activeTab !== "kanban" || !this.kanban) return;
      if (e.button === 2) {
        if (e.target.closest("input, textarea, select")) return;
        const scrollEl = e.target.closest("#kanban-board-scroll");
        if (scrollEl) {
          this._panState = {
            pointerId: e.pointerId,
            startX: e.clientX,
            origScrollLeft: scrollEl.scrollLeft,
            scrollEl,
            moved: false
          };
          return;
        }
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (e.target.closest("input, textarea, select, button")) return;

      const listHandle = e.target.closest(".kanban-list-drag-handle");
      if (listHandle) {
        const colEl = listHandle.closest("[data-kanban-list-id]");
        if (!colEl) return;
        this.prepareDrag(e, "list", colEl.dataset.kanbanListId, colEl);
        return;
      }

      const cardEl = e.target.closest("[data-kanban-card-id]");
      if (cardEl && !this.hasActiveFilter()) {
        this.prepareDrag(e, "card", cardEl.dataset.kanbanCardId, cardEl);
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        const dx = e.clientX - this._panState.startX;
        if (Math.abs(dx) > 3) {
          this._panState.moved = true;
          document.body.style.cursor = "grabbing";
        }
        this._panState.scrollEl.scrollLeft = this._panState.origScrollLeft - dx;
        return;
      }
      this.onPointerMove(e);
    });
    const finishAll = (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        this._panState = null;
        document.body.style.cursor = "";
      }
      this.onPointerUp(e);
    };
    window.addEventListener("pointerup", finishAll);
    window.addEventListener("pointercancel", finishAll);
  },

  prepareDrag(e, kind, id, sourceEl) {
    this.cancelPendingPress();
    const rect = sourceEl.getBoundingClientRect();
    const candidate = {
      kind,
      id,
      sourceEl,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      ghostEl: null,
      placeholderEl: null,
      targetListId: null,
      targetIndex: 0
    };
    this._dragState = candidate;

    if (e.pointerType !== "mouse") {
      this._pressTimer = setTimeout(() => {
        if (this._dragState && this._dragState.pointerId === e.pointerId && !this._dragState.active) {
          this.activateDrag(this._dragState, e.clientX, e.clientY);
        }
      }, 210);
    }
  },

  cancelPendingPress() {
    if (this._pressTimer) {
      clearTimeout(this._pressTimer);
      this._pressTimer = null;
    }
  },

  activateDrag(st, clientX, clientY) {
    this.cancelPendingPress();
    st.active = true;
    this.openListMenuId = null;

    const ghost = st.sourceEl.cloneNode(true);
    ghost.classList.add("kanban-drag-ghost");
    ghost.style.width = `${st.width}px`;
    ghost.style.left = `${clientX - st.offsetX}px`;
    ghost.style.top = `${clientY - st.offsetY}px`;
    document.body.appendChild(ghost);
    st.ghostEl = ghost;

    const placeholder = document.createElement("div");
    placeholder.className = st.kind === "card" ? "kanban-drop-placeholder" : "kanban-list-drop-placeholder";
    placeholder.style.height = `${Math.max(44, st.height)}px`;
    if (st.kind === "list") placeholder.style.width = `${st.width}px`;
    st.placeholderEl = placeholder;

    st.sourceEl.classList.add("is-dragging");
    st.sourceEl.parentNode.insertBefore(placeholder, st.sourceEl.nextSibling);
    document.body.classList.add("kanban-dragging-active");
  },

  onPointerMove(e) {
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;

    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (!st.active) {
      if (st.pointerType === "mouse") {
        if (dist < 6) return;
        this.activateDrag(st, e.clientX, e.clientY);
      } else {
        if (dist > 12) {
          this.cancelPendingPress();
          this._dragState = null;
        }
        return;
      }
    }

    e.preventDefault();
    st.ghostEl.style.left = `${e.clientX - st.offsetX}px`;
    st.ghostEl.style.top = `${e.clientY - st.offsetY}px`;

    const boardScroll = document.getElementById("kanban-board-scroll");
    if (boardScroll) {
      const bRect = boardScroll.getBoundingClientRect();
      if (e.clientX < bRect.left + 48) boardScroll.scrollLeft -= 14;
      else if (e.clientX > bRect.right - 48) boardScroll.scrollLeft += 14;
    }

    if (st.kind === "card") {
      this.updateCardDropTarget(st, e.clientX, e.clientY);
    } else if (st.kind === "list") {
      this.updateListDropTarget(st, e.clientX);
    }
  },

  updateCardDropTarget(st, clientX, clientY) {
    const cols = Array.from(document.querySelectorAll("#kanban-board-scroll .kanban-column[data-kanban-list-id]"));
    let targetCol = cols.find(col => {
      const r = col.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right;
    });
    if (!targetCol && cols.length) {
      targetCol = cols.reduce((best, col) => {
        const r = col.getBoundingClientRect();
        const cx = (r.left + r.right) / 2;
        const bestR = best.getBoundingClientRect();
        const bestCx = (bestR.left + bestR.right) / 2;
        return Math.abs(clientX - cx) < Math.abs(clientX - bestCx) ? col : best;
      }, cols[0]);
    }
    if (!targetCol) return;

    const host = targetCol.querySelector("[data-kanban-cards-host]");
    if (!host) return;
    const cards = Array.from(host.querySelectorAll("[data-kanban-card-id]"))
      .filter(el => el !== st.sourceEl);

    let insertBeforeEl = null;
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        insertBeforeEl = cards[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) host.insertBefore(st.placeholderEl, insertBeforeEl);
    else host.appendChild(st.placeholderEl);

    st.targetListId = targetCol.dataset.kanbanListId;
    st.targetIndex = index;
  },

  updateListDropTarget(st, clientX) {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) return;
    const cols = Array.from(scroll.querySelectorAll(".kanban-column[data-kanban-list-id]"))
      .filter(el => el !== st.sourceEl);

    let insertBeforeEl = null;
    let index = cols.length;
    for (let i = 0; i < cols.length; i++) {
      const r = cols[i].getBoundingClientRect();
      if (clientX < r.left + r.width / 2) {
        insertBeforeEl = cols[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) scroll.insertBefore(st.placeholderEl, insertBeforeEl);
    else {
      const tail = scroll.querySelector(".kanban-add-list-btn, .kanban-new-list-box");
      if (tail) scroll.insertBefore(st.placeholderEl, tail);
      else scroll.appendChild(st.placeholderEl);
    }
    st.targetIndex = index;
  },

  onPointerUp(e) {
    this.cancelPendingPress();
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;
    this._dragState = null;

    if (!st.active) return;

    this._suppressClickUntil = Date.now() + 250;
    document.body.classList.remove("kanban-dragging-active");
    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.sourceEl?.classList.remove("is-dragging");

    if (st.kind === "card" && st.targetListId) {
      this.moveCardToPosition(st.id, st.targetListId, st.targetIndex);
      this.scheduleSave();
      this.renderBoardColumns();
    } else if (st.kind === "list") {
      const oldIdx = this.kanban.lists.findIndex(l => l.id === st.id);
      if (oldIdx >= 0 && Number.isFinite(st.targetIndex)) {
        const [moved] = this.kanban.lists.splice(oldIdx, 1);
        const clamped = Math.max(0, Math.min(st.targetIndex, this.kanban.lists.length));
        this.kanban.lists.splice(clamped, 0, moved);
        this.scheduleSave();
        this.renderBoardColumns();
      }
    }
  }
};
