/* A barra do topo: a busca, os filtros, o menu de configurações e os cartões criados a partir das seções do documento. */
Object.assign(KanbanBoard, {
  /* -------------------- FILTROS E AÇÕES DA BARRA -------------------- */
  closeWorkspacePopovers() {
    let changed = false;
    if (this.openFilterMenu) {
      this.openFilterMenu = null;
      this.syncFilterMenusUI();
      changed = true;
    }
    if (this.settingsOpen) {
      this.closeSettingsPopover();
      changed = true;
    }
    return changed;
  },

  toggleSearch(ev) {
    if (ev) ev.stopPropagation();
    this.openFilterMenu = null;
    this.syncFilterMenusUI();
    this.settingsOpen = false;
    this.closeSettingsPopover();
    this.searchOpen = !this.searchOpen;
    const box = document.getElementById("kanban-search-box");
    const btn = document.getElementById("kanban-search-toggle");
    if (box) {
      box.classList.toggle("is-open", this.searchOpen);
      box.classList.toggle("has-query", !!this.searchQuery.trim());
    }
    if (btn) btn.setAttribute("aria-expanded", this.searchOpen ? "true" : "false");
    if (this.searchOpen) {
      requestAnimationFrame(() => {
        const inp = document.getElementById("kanban-search-input");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });
    }
  },

  setSearch(val) {
    this.searchQuery = val || "";
    const box = document.getElementById("kanban-search-box");
    if (box) box.classList.toggle("has-query", !!this.searchQuery.trim());
    const clearBtn = document.getElementById("kanban-clear-filters-btn");
    if (clearBtn) clearBtn.classList.toggle("hidden", !this.hasActiveFilter());
    this.renderBoardColumns();
  },

  syncFilterMenusUI() {
    const host = document.getElementById("kanban-filters-host");
    if (host) {
      host.innerHTML = this.buildFilterMenusHTML();
    }
    const clearBtn = document.getElementById("kanban-clear-filters-btn");
    if (clearBtn) clearBtn.classList.toggle("hidden", !this.hasActiveFilter());
  },

  toggleFilterMenu(kind, ev) {
    if (ev) ev.stopPropagation();
    this.closeSettingsPopover();
    this.openFilterMenu = this.openFilterMenu === kind ? null : kind;
    this.syncFilterMenusUI();
  },

  setLabelFilter(val) {
    this.filterLabelId = val || "all";
    this.openFilterMenu = null;
    this.syncFilterMenusUI();
    this.renderBoardColumns();
  },

  setPriorityFilter(val) {
    this.filterPriority = val || "all";
    this.openFilterMenu = null;
    this.syncFilterMenusUI();
    this.renderBoardColumns();
  },

  clearFilters() {
    this.searchQuery = "";
    this.searchOpen = false;
    this.filterLabelId = "all";
    this.filterPriority = "all";
    this.openFilterMenu = null;
    const box = document.getElementById("kanban-search-box");
    const btn = document.getElementById("kanban-search-toggle");
    const inp = document.getElementById("kanban-search-input");
    if (box) box.classList.remove("is-open", "has-query");
    if (btn) btn.setAttribute("aria-expanded", "false");
    if (inp) inp.value = "";
    this.syncFilterMenusUI();
    this.renderBoardColumns();
  },

  /* -------------------- CONFIGURAÇÕES DO QUADRO (PADRÃO LOUSA) -------------------- */
  toggleSettingsPopover() {
    if (this.settingsOpen) this.closeSettingsPopover();
    else this.openSettingsPopover();
  },

  openSettingsPopover() {
    this.openFilterMenu = null;
    this.syncFilterMenusUI();
    this.settingsOpen = true;
    const pop = document.getElementById("kanban-settings-popover");
    const fab = document.getElementById("kanban-settings-fab");
    if (pop) pop.classList.remove("hidden");
    if (fab) fab.setAttribute("aria-expanded", "true");
    this.renderSettingsPopover();
  },

  closeSettingsPopover() {
    this.settingsOpen = false;
    const pop = document.getElementById("kanban-settings-popover");
    const fab = document.getElementById("kanban-settings-fab");
    if (pop) pop.classList.add("hidden");
    if (fab) fab.setAttribute("aria-expanded", "false");
  },

  renderSettingsPopover() {
    const pop = document.getElementById("kanban-settings-popover");
    if (!pop) return;
    const scrolled = pop.querySelector(".board-settings-list")?.scrollTop || 0;
    // O menu é refeito a cada mudança: guarda o estado anterior para o botão animar
    const before = new Map([...pop.querySelectorAll(".opt-toggle")].map((b) => [b.getAttribute("onclick"), b.getAttribute("aria-checked")]));
    const sections = APP.currentPaper?.sections || [];
    const canGenerate = sections.length > 0;

    pop.innerHTML = `
      <div class="kanban-settings-head px-4 py-3 flex items-center justify-between">
        <div>
          <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações do Quadro</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Visualização e ações do quadro</div>
        </div>
        <button type="button" onclick="KanbanBoard.closeSettingsPopover()" aria-label="Fechar" title="Fechar"
          class="radial-ed-close-btn">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="board-settings-list p-3.5 space-y-3">
        <button type="button" role="switch" aria-checked="${this.compactMode}"
          onclick="KanbanBoard.toggleCompactMode()" class="opt-toggle">
          <b>Modo compacto</b>
          <span>Esconde etiquetas e detalhes dos cartões.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.showPaperRef}"
          onclick="KanbanBoard.toggleShowPaperRef()" class="opt-toggle">
          <b>Vínculo com o artigo</b>
          <span>Mostra o campo de vínculo no cartão e o selo nos cartões do quadro.</span>
        </button>

        <button type="button" role="switch" aria-checked="${this.effect3d}"
          onclick="KanbanBoard.toggleEffect3d()" class="opt-toggle">
          <b>Efeito 3D</b>
          <span>Ativa ou desativa o relevo 3D nos quadros, cartões e botões.</span>
        </button>

        <button type="button" id="kanban-new-cards-choice" class="kb-choice" onclick="KanbanBoard.toggleNewCardsPlace()">
        </button>

        <button type="button" ${canGenerate ? "" : "disabled"}
          onclick="KanbanBoard.triggerGenerateFromSettings()"
          class="opt-action${canGenerate ? "" : " opacity-50 cursor-not-allowed"}">
          <b>Gerar das Seções</b>
          <span>${canGenerate ? "Cria cartões a partir das seções do artigo aberto." : "Abra um artigo com seções para gerar cartões."}</span>
        </button>
      </div>
    `;

    this.syncNewCardsChoice();
    pop.querySelector(".board-settings-list").scrollTop = scrolled;
    for (const b of pop.querySelectorAll(".opt-toggle")) {
      const now = b.getAttribute("aria-checked"), old = before.get(b.getAttribute("onclick"));
      if (!old || old === now) continue;
      b.setAttribute("aria-checked", old);
      void b.offsetWidth;
      b.setAttribute("aria-checked", now);
    }
  },

  toggleCompactMode() {
    this.compactMode = !this.compactMode;
    this.savePrefs();
    this.renderBoardColumns();
    this.renderSettingsPopover();
  },

  toggleShowPaperRef() {
    this.showPaperRef = !this.showPaperRef;
    this.savePrefs();
    const refField = document.getElementById("kanban-card-ref-field");
    if (refField) refField.classList.toggle("hidden", !this.showPaperRef);
    this.renderBoardColumns();
    this.renderSettingsPopover();
  },

  toggleEffect3d() {
    this.effect3d = !this.effect3d;
    this.savePrefs();
    document.getElementById("kanban-workspace")?.classList.toggle("kanban-flat", !this.effect3d);
    this.renderSettingsPopover();
  },

  toggleNewCardsPlace() {
    this.newCardsOnTop = !this.newCardsOnTop;
    this.savePrefs();
    this.syncNewCardsChoice();
  },

  // As duas escolhas ficam à vista. O botão não é refeito ao trocar, para a marca deslizar de uma para a outra
  syncNewCardsChoice() {
    const btn = document.getElementById("kanban-new-cards-choice");
    if (!btn) return;
    if (!btn.querySelector(".kb-choice-track")) {
      btn.innerHTML = `
          <b>Novos cartões</b>
          <span class="kb-choice-hint"></span>
          <span class="kb-choice-track" aria-hidden="true"><i>Embaixo</i><i>Em cima</i></span>`;
    }
    const top = this.newCardsOnTop;
    btn.classList.toggle("is-second", top);
    btn.querySelector(".kb-choice-hint").textContent = top ? "Entram na primeira posição da lista." : "Entram no fim da lista.";
    btn.setAttribute("aria-label", `Novos cartões: ${top ? "em cima" : "embaixo"}. Trocar para ${top ? "embaixo" : "em cima"}`);
  },

  triggerGenerateFromSettings() {
    if (!APP.currentPaper || !(APP.currentPaper.sections || []).length) return;
    this.closeSettingsPopover();
    this.generateCardsFromSections();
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
    const added = [];

    for (const sec of sections) {
      if (existingRefs.has(sec.id)) continue;
      const now = new Date().toISOString();
      added.push({
        id: this.genId("card"),
        listId: targetListId,
        order: 0,
        parentId: null,
        groupCollapsed: false,
        title: sec.title || sec.id,
        description: sec.summary || "",
        coverColor: "",
        coverImage: "",
        labelIds: [],
        dueDate: "",
        priority: "none",
        paperRef: { kind: "section", id: sec.id },
        checklist: [],
        createdAt: now,
        updatedAt: now
      });
    }

    if (!added.length) {
      showToast("Todas as seções já possuem cartões vinculados.", "info");
      return;
    }
    this.insertNewCards(targetListId, added);
    this.scheduleSave();
    this.renderBoardColumns();
    showToast(`${added.length} cartão(ões) criado(s) a partir das seções.`, "success");
  }
});
