/* =========================================================================
   9C. QUADRO KANBAN (ESTILO TRELLO: LISTAS, CARTÕES, CHECKLISTS, DRAG & DROP)
========================================================================= */
/* Este arquivo guarda o estado, as preferências, abrir e gravar, e os dados que o resto consulta. Os outros arquivos da pasta acrescentam o resto
   ao mesmo objeto, por assunto; o carregamento segue a ordem da ficha (modulo.json). */
const KANBAN_PREFS_KEY = "paperdash-quadro-prefs-v1";

const KanbanBoard = {
  kanban: null,
  saveTimer: null,
  _pendingKanban: null, // o quadro que ainda falta gravar no banco
  _unsaved: new Map(), // id → quadro cuja gravação falhou, para tentar de novo
  _saveFailed: false,
  _loadTurn: 0, // a leitura mais nova: a que foi ultrapassada não vale
  _loading: null,
  unreadableId: null, // o quadro que o banco não conseguiu ler
  searchQuery: "",
  searchOpen: false,
  filterLabelId: "all",
  filterPriority: "all",
  openFilterMenu: null,
  showPaperRef: false,
  effect3d: true,
  newCardsOnTop: false, // onde entram os cartões novos: no fim da lista ou na primeira posição
  settingsOpen: false,
  addingCardListId: null,
  _newCardDraft: null, // { listId, text }: o que estava escrito quando um clique fora fechou a caixa
  addingListOpen: false,
  editingListTitleId: null,
  selectedListIds: new Set(),
  listFilters: {}, // id da lista → { label: [ids], priority }
  groupColors: null, // as cores da roda dos grupos de listas; nulo enquanto forem as padrões

  editingCardId: null,
  isEditingCardDesc: false,
  cardDescCollapsed: false,
  descFullscreenOpen: false,
  descFsMode: "split",
  descFsOrientation: "horizontal",
  descFsRatio: 50,
  descFsScrollSync: false,
  _descFsPrefsLoaded: false,
  _descFsBound: false,
  _descFsPreviewTimer: null,
  _descFsSyncingScroll: false,
  modalChecklist: [],
  modalLabelIds: new Set(),
  shownLabelIds: new Set(), // as que ficam à vista com o grupo de etiquetas recolhido
  labelsCollapsed: true,
  borrowedLabels: [],
  otherLabelBoards: [], // os outros quadros do documento: { id, name, all, labels }
  openLabelBoardId: null,
  modalCoverColor: "",
  modalCoverImage: "",
  modalPriority: "none",
  modalDueDate: "",
  openModalMetaMenu: null,
  newLabelOpen: false,
  newLabelColor: "#6366f1",
  coverDeleteArmedId: null,
  _coverPressTimer: null,
  _coverSuppressClickUntil: 0,
  _colorPicker: null,
  _justFormedGroupId: null,
  _modalPasteBound: false,

  _eventsBound: false,
  _dragState: null,
  _panState: null,
  _pressTimer: null,
  _suppressClickUntil: 0,
  kanbanFullscreen: false,

  loadPrefs() {
    try {
      const raw = localStorage.getItem(KANBAN_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          // "showPaperRef", o nome antigo, era gravado como ligado sem a pessoa escolher: não vale mais
          this.showPaperRef = !!parsed.paperRefOn;
          this.effect3d = parsed.effect3d !== undefined ? !!parsed.effect3d : true;
          this.newCardsOnTop = !!parsed.newCardsOnTop;
          this.groupColors = Array.isArray(parsed.groupColors) ? parsed.groupColors.filter(c => this.isHexColor(c)) : null;
          this.coverHidden = Array.isArray(parsed.coverHidden) ? parsed.coverHidden.filter(c => this.isHexColor(c)) : null;
          const menu = parsed.listMenu;
          this.listMenu = Array.isArray(menu?.items) && Array.isArray(menu.known) ? menu : null;
        }
      }
    } catch (_) {
      // mantém padrões
    }
  },

  savePrefs() {
    try {
      localStorage.setItem(KANBAN_PREFS_KEY, JSON.stringify({
        paperRefOn: !!this.showPaperRef,
        effect3d: !!this.effect3d,
        newCardsOnTop: !!this.newCardsOnTop,
        ...(this.groupColors ? { groupColors: this.groupColors } : {}),
        ...(this.listMenu ? { listMenu: this.listMenu } : {}),
        ...(this.coverHidden?.length ? { coverHidden: this.coverHidden } : {})
      }));
    } catch (_) {
      // ignora erro de armazenamento
    }
  },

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

  COLOR_DEFS: ColorPicker.COLORS,

  defaultCoverPalette() {
    return this.COLOR_DEFS.map(c => ({ id: c.id, label: c.label, hex: c.hex }));
  },

  isHexColor(c) {
    return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c.trim());
  },

  contrastInk(hex) {
    const { r, g, b } = ColorPicker.hexToRgb(hex);
    return (r * 299 + g * 587 + b * 114) / 1000 >= 160 ? "#0f172a" : "#ffffff";
  },

  getCoverHex(colorVal) {
    if (!colorVal) return "";
    if (this.isHexColor(colorVal)) return colorVal.toLowerCase();
    const pal = this.kanban?.coverPalette || this.COLOR_DEFS;
    const found = pal.find(c => c.id === colorVal) || this.COLOR_DEFS.find(c => c.id === colorVal);
    return found ? found.hex : "";
  },

  labelColorAttrs(colorVal) {
    const val = String(colorVal || "indigo");
    if (this.isHexColor(val)) {
      const { r, g, b } = ColorPicker.hexToRgb(val);
      const isDark = document.documentElement.classList.contains("dark");
      const bgAlpha = isDark ? 0.28 : 0.16;
      const borderAlpha = isDark ? 0.45 : 0.35;
      const textCol = isDark
        ? `rgb(${Math.min(255, Math.round(r * 0.55 + 115))}, ${Math.min(255, Math.round(g * 0.55 + 115))}, ${Math.min(255, Math.round(b * 0.55 + 115))})`
        : `rgb(${Math.round(r * 0.62)}, ${Math.round(g * 0.62)}, ${Math.round(b * 0.62)})`;
      return {
        cls: "",
        style: `background-color:rgba(${r},${g},${b},${bgAlpha});color:${textCol};border:1px solid rgba(${r},${g},${b},${borderAlpha});`
      };
    }
    return { cls: `kb-pill-${val}`, style: "" };
  },

  labelDotHex(colorVal) {
    if (this.isHexColor(colorVal)) return colorVal.toLowerCase();
    const found = this.COLOR_DEFS.find(c => c.id === colorVal);
    return found ? found.hex : "#6366f1";
  },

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
    return KanbanIndex.read().current; // o arquivo aberto (kanban-file-manager.js)
  },

  // Até a versão 1.17.0 todo quadro nascia com estas etiquetas. Os dessa época continuam com elas
  OLD_DEFAULT_LABELS: [
    { id: "lbl_prioridade", name: "Prioridade", color: "rose" },
    { id: "lbl_teoria", name: "Teoria", color: "indigo" },
    { id: "lbl_revisar", name: "Revisar", color: "amber" },
    { id: "lbl_concluido", name: "Concluído", color: "emerald" }
  ],

  createDefaultKanban(kanbanId) {
    return {
      kanban_id: kanbanId || this.getKanbanId(),
      updated_at: new Date().toISOString(),
      coverPalette: this.defaultCoverPalette(),
      labels: [],
      lists: [],
      listGroups: [],
      archived: [],
      automations: [],
      cards: []
    };
  },

  normalizeRecord(rec, kanbanId) {
    if (!rec || typeof rec !== "object") return this.createDefaultKanban(kanbanId);
    const def = this.createDefaultKanban(kanbanId);
    const coverPalette = Array.isArray(rec.coverPalette)
      ? rec.coverPalette
          .filter(c => c && typeof c.id === "string" && this.isHexColor(c.hex))
          .map(c => ({ id: c.id, label: String(c.label || c.id), hex: c.hex.toLowerCase() }))
      : this.defaultCoverPalette();

    const rawCards = Array.isArray(rec.cards) ? rec.cards : [];
    const cards = rawCards.filter(c => c && typeof c === "object" && c.id).map(c => {
      const coverImage = typeof c.coverImage === "string" ? c.coverImage : "";
      let coverColor = typeof c.coverColor === "string" ? c.coverColor : "";
      if (coverImage && coverColor) coverColor = "";
      return {
        ...c,
        parentId: typeof c.parentId === "string" && c.parentId ? c.parentId : null,
        groupCollapsed: !!c.groupCollapsed,
        coverColor,
        coverImage
      };
    });

    // Saneamento de grupos: um nível só, sem órfãos, sem ciclo, mesmo listId
    const byId = new Map(cards.map(c => [c.id, c]));
    cards.forEach(c => {
      if (!c.parentId) return;
      if (c.parentId === c.id || !byId.has(c.parentId)) {
        c.parentId = null;
        return;
      }
      // Achata netos até o ancestral raiz (guarda contra ciclos)
      let cur = byId.get(c.parentId);
      const seen = new Set([c.id]);
      while (cur && cur.parentId && byId.has(cur.parentId) && !seen.has(cur.parentId)) {
        seen.add(cur.id);
        cur = byId.get(cur.parentId);
      }
      if (!cur || cur.id === c.id) {
        c.parentId = null;
      } else {
        c.parentId = cur.id;
        c.listId = cur.listId;
        c.groupCollapsed = false;
      }
    });

    return this.tidyListGroups({
      kanban_id: kanbanId,
      updated_at: rec.updated_at || new Date().toISOString(),
      coverPalette,
      labels: Array.isArray(rec.labels) ? rec.labels : this.OLD_DEFAULT_LABELS.map(l => ({ ...l })),
      lists: Array.isArray(rec.lists) && rec.lists.length ? rec.lists : def.lists,
      listGroups: rec.listGroups,
      archived: this.cleanArchive(rec.archived),
      automations: this.cleanAutomations(rec.automations),
      cards
    });
  },

  loadForCurrentContext() {
    return (this._loading = this.readCurrentBoard());
  },

  async readCurrentBoard() {
    const kanbanId = this.getKanbanId(), turn = ++this._loadTurn;
    this.unreadableId = null;
    let rec = APP.kanbanMemory[kanbanId] || null, failed = false;
    if (!rec && DB.available) {
      try {
        rec = await DB.getKanban(kanbanId);
      } catch (err) {
        console.warn("Erro ao carregar quadro Kanban:", err);
        failed = true;
      }
    }
    if (turn !== this._loadTurn) return this._loading; // outro quadro foi pedido enquanto este era lido
    // Sem a leitura não há quadro: um vazio no lugar seria gravado por cima do original
    if (failed) {
      this.kanban = null;
      this.unreadableId = kanbanId;
      showToast("Não foi possível abrir o quadro agora. Nada foi alterado; tente de novo.", "error");
    } else {
      this.kanban = this.normalizeRecord(rec, kanbanId);
      APP.kanbanMemory[kanbanId] = this.kanban;
    }
    this.forgetDeletions();
    this.addingCardListId = null;
    this._newCardDraft = null;
    this.addingListOpen = false;
    this.editingListTitleId = null;
    this.selectedListIds = new Set();
    this.selectedCardIds = new Set();
    this.listFilters = {};
    this.closeListFilterMenu();
    this.closeAutomationToast?.();
    if (APP.activeTab === "quadro") {
      this.renderWorkspace();
    }
    window.KanbanFiles?.render();
  },

  retryLoad() {
    this.unreadableId = null;
    return this.loadForCurrentContext();
  },

  scheduleSave() {
    if (!this.kanban) return;
    this.refreshAutomationNames?.();
    this.kanban.updated_at = new Date().toISOString();
    APP.kanbanMemory[this.kanban.kanban_id] = this.kanban;
    if (!DB.available) return;
    // Trocou de quadro antes de o outro ser gravado: grava o outro já
    if (this._pendingKanban && this._pendingKanban.kanban_id !== this.kanban.kanban_id) this.flushKanbanSave();
    clearTimeout(this.saveTimer);
    this._pendingKanban = this.kanban;
    this.saveTimer = setTimeout(() => this.flushKanbanSave(), 250);
  },

  // Grava já o que estava esperando. Devolve false se não deu
  async flushKanbanSave() {
    clearTimeout(this.saveTimer);
    const pending = this._pendingKanban;
    this._pendingKanban = null;
    const queue = new Map(this._unsaved);
    if (pending) queue.set(pending.kanban_id, pending);
    if (!queue.size || !DB.available) return DB.available;
    let failure = null;
    for (const id of queue.keys()) {
      this._unsaved.delete(id);
      const record = APP.kanbanMemory[id]; // a versão mais nova; sem ela, o quadro foi excluído e não volta
      if (!record) continue;
      try {
        await DB.saveKanban(record);
      } catch (err) {
        console.warn("Erro ao salvar quadro Kanban no IndexedDB:", err);
        this._unsaved.set(id, record);
        failure = err;
      }
    }
    if (failure) {
      if (pending && this._unsaved.has(pending.kanban_id)) this._pendingKanban ||= pending;
      if (!this._saveFailed) showToast(failure.name === "QuotaExceededError" ? "Não há espaço neste aparelho para gravar o Quadro. Libere espaço em Armazenamento." : "Não foi possível gravar o Quadro agora. Nova tentativa na próxima mudança.", "error");
    }
    this._saveFailed = !!failure;
    return !failure;
  },

  leaveProject() { this._finishCardMorph?.(); this.limparFadeCartao?.(); this.stopCardExitRadial?.(); return this.flushKanbanSave(); },

  getGroupChildren(parentId) {
    if (!this.kanban || !parentId) return [];
    return this.kanban.cards
      .filter(c => c.parentId === parentId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },

  getListCards(listId, includeFiltered = true) {
    if (!this.kanban) return [];
    const topCards = this.kanban.cards
      .filter(c => c.listId === listId && !c.parentId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!includeFiltered || !(this.hasActiveFilter() || this.hasListFilter(listId))) return topCards;
    return topCards.filter(c => {
      if (this.matchesFilters(c)) return true;
      return this.getGroupChildren(c.id).some(ch => this.matchesFilters(ch));
    });
  },

  matchesFilters(card) {
    if (!this.matchesListFilter(card)) return false;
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

  // "28/12/2026 às 14:05", no horário do aparelho; vazio se o cartão não tem data
  formatCreatedAt(iso) {
    const when = new Date(iso || NaN);
    if (Number.isNaN(when.getTime())) return "";
    const two = (n) => String(n).padStart(2, "0");
    return `${two(when.getDate())}/${two(when.getMonth() + 1)}/${when.getFullYear()} às ${two(when.getHours())}:${two(when.getMinutes())}`;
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
      switchTab("cofre");
      return;
    }
    if (kind === "glossary") {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === id);
      APP.glossaryKind = "all";
      APP.glossaryGroup = "all";
      APP.glossarySearch = g?.term || g?.display || "";
      switchTab("glossario");
    }
  },

  /* -------------------- RENDERIZAÇÃO DO WORKSPACE -------------------- */
  tagSvg() {
    return `<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" fill-opacity="0.24" stroke-linecap="round" stroke-linejoin="round" d="M9.6 5.6A2 2 0 0 0 8.2 5H3a1 1 0 0 0-1 1v5.2a2 2 0 0 0 .6 1.4l5.7 5.7a2.4 2.4 0 0 0 3.4 0l3.6-3.6a2.4 2.4 0 0 0 0-3.4z" />
      <path stroke-linecap="round" stroke-linejoin="round" d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19" />
      <circle cx="6.6" cy="9.4" r="1.4" fill="currentColor" stroke="none" />
    </svg>`;
  },

  flagSvg(cls = "") {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 3v18M5 4h11l-2.5 4.5L16 13H5" />
    </svg>`;
  },

  checkSvg(cls = "kanban-filter-check") {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
    </svg>`;
  }
};

KanbanBoard.loadPrefs();
window.KanbanBoard = KanbanBoard;
ColorPicker.projectPalette = () => KanbanBoard.kanban?.coverPalette;
