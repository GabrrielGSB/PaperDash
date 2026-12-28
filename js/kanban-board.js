/* =========================================================================
   9C. QUADRO KANBAN (ESTILO TRELLO: LISTAS, CARTÕES, CHECKLISTS, DRAG & DROP)
========================================================================= */
const KANBAN_PREFS_KEY = "paperdash-kanban-prefs-v1";

const KanbanBoard = {
  kanban: null,
  saveTimer: null,
  searchQuery: "",
  searchOpen: false,
  filterLabelId: "all",
  filterPriority: "all",
  openFilterMenu: null,
  compactMode: false,
  showPaperRef: true,
  effect3d: true,
  settingsOpen: false,
  addingCardListId: null,
  addingListOpen: false,
  editingListTitleId: null,
  openListMenuId: null,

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
          this.compactMode = !!parsed.compactMode;
          this.showPaperRef = parsed.showPaperRef !== undefined ? !!parsed.showPaperRef : true;
          this.effect3d = parsed.effect3d !== undefined ? !!parsed.effect3d : true;
        }
      }
    } catch (_) {
      // mantém padrões
    }
  },

  savePrefs() {
    try {
      localStorage.setItem(KANBAN_PREFS_KEY, JSON.stringify({
        compactMode: !!this.compactMode,
        showPaperRef: !!this.showPaperRef,
        effect3d: !!this.effect3d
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

  COLOR_DEFS: [
    { id: "indigo", label: "Índigo", hex: "#6366f1" },
    { id: "sky", label: "Azul", hex: "#0ea5e9" },
    { id: "emerald", label: "Verde", hex: "#10b981" },
    { id: "amber", label: "Âmbar", hex: "#f59e0b" },
    { id: "rose", label: "Rosa", hex: "#f43f5e" },
    { id: "purple", label: "Roxo", hex: "#a855f7" },
    { id: "slate", label: "Cinza", hex: "#64748b" }
  ],

  defaultCoverPalette() {
    return this.COLOR_DEFS.map(c => ({ id: c.id, label: c.label, hex: c.hex }));
  },

  isHexColor(c) {
    return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c.trim());
  },

  normalizeHex(str) {
    if (typeof str !== "string") return null;
    let s = str.trim();
    if (!s.startsWith("#")) s = `#${s}`;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : null;
  },

  hexToRgb(hex) {
    const h = this.normalizeHex(hex) || "#6366f1";
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16)
    };
  },

  rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return `#${[clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, "0")).join("")}`;
  },

  hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return {
      r: Math.round((r + m) * 255),
      g: Math.round((g + m) * 255),
      b: Math.round((b + m) * 255)
    };
  },

  rgbToHsv(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = 60 * (((gn - bn) / d) % 6);
      else if (max === gn) h = 60 * ((bn - rn) / d + 2);
      else h = 60 * ((rn - gn) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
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
      const { r, g, b } = this.hexToRgb(val);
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
    if (APP.currentPaper?.paper_id) return `paper:${APP.currentPaper.paper_id}`;
    return "global";
  },

  createDefaultKanban(kanbanId) {
    return {
      kanban_id: kanbanId || this.getKanbanId(),
      updated_at: new Date().toISOString(),
      coverPalette: this.defaultCoverPalette(),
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

    return {
      kanban_id: kanbanId,
      updated_at: rec.updated_at || new Date().toISOString(),
      coverPalette,
      labels: Array.isArray(rec.labels) ? rec.labels : def.labels,
      lists: Array.isArray(rec.lists) && rec.lists.length ? rec.lists : def.lists,
      cards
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
    if (!includeFiltered || !this.hasActiveFilter()) return topCards;
    return topCards.filter(c => {
      if (this.matchesFilters(c)) return true;
      return this.getGroupChildren(c.id).some(ch => this.matchesFilters(ch));
    });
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
  flagSvg(cls = "") {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 3v18M5 4h11l-2.5 4.5L16 13H5" />
    </svg>`;
  },

  checkSvg(cls = "kanban-filter-check") {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
    </svg>`;
  },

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
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" fill-opacity="0.24" stroke-linecap="round" stroke-linejoin="round" d="M9.6 5.6A2 2 0 0 0 8.2 5H3a1 1 0 0 0-1 1v5.2a2 2 0 0 0 .6 1.4l5.7 5.7a2.4 2.4 0 0 0 3.4 0l3.6-3.6a2.4 2.4 0 0 0 0-3.4z" />
            <path stroke-linecap="round" stroke-linejoin="round" d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19" />
            <circle cx="6.6" cy="9.4" r="1.4" fill="currentColor" stroke="none" />
          </svg>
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
    if (!this.kanban || this.kanban.kanban_id !== this.getKanbanId()) {
      await this.loadForCurrentContext();
      if (APP.activeTab !== "kanban") return;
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
        <div class="kanban-fab-stack absolute bottom-4 right-4 z-30 flex flex-col items-center gap-2"
          onpointerdown="event.stopPropagation()" onclick="event.stopPropagation()">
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
    `;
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

    const colsHtml = lists.map((list, idx) => {
      const cards = this.getListCards(list.id, true);
      const totalInList = this.kanban.cards.filter(c => c.listId === list.id).length;
      const visibleCount = filtering
        ? cards.reduce((acc, c) => {
            const ch = this.getGroupChildren(c.id).filter(k => this.matchesFilters(k));
            return acc + (this.matchesFilters(c) ? 1 : 0) + ch.length;
          }, 0)
        : totalInList;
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
              ${filtering ? `${visibleCount}/${totalInList}` : totalInList}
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
            ${cards.map(c => this.buildTopItemHTML(c, filtering)).join("")}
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
    ` : "";

    return colsHtml + addListHtml;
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
    const checklist = Array.isArray(card.checklist) ? card.checklist : [];
    const chkDone = checklist.filter(i => i.done).length;
    const due = this.getDueBadgeInfo(card.dueDate);
    const refInfo = this.showPaperRef ? this.getPaperRefDisplay(card.paperRef) : null;
    const hasDesc = !!(card.description && card.description.trim());
    const prio = card.priority && card.priority !== "none" ? card.priority : null;
    const hasCoverImage = !!card.coverImage;
    const safeCoverUrl = hasCoverImage ? String(card.coverImage).replace(/"/g, "&quot;") : "";
    const coverHex = !hasCoverImage && card.coverColor ? (this.isHexColor(card.coverColor) ? card.coverColor : "") : "";
    const coverCls = !hasCoverImage && card.coverColor && !coverHex ? `kb-bg-${escapeHtml(card.coverColor)}` : "";

    return `
      <article class="kanban-card${hasCoverImage ? " has-cover-image" : ""}${isParent ? " is-group-parent" : ""}${isChild ? " is-group-child" : ""}"
        data-kanban-card-id="${escapeHtml(card.id)}"
        ${hasCoverImage ? `style="--kb-cover-image:url(&quot;${safeCoverUrl}&quot;)"` : ""}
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
          ${!this.compactMode && labels.length ? `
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
  },

  /* -------------------- FILTROS E AÇÕES DA BARRA -------------------- */
  closeWorkspacePopovers() {
    let changed = false;
    if (this.openListMenuId) {
      this.openListMenuId = null;
      this.renderBoardColumns();
      changed = true;
    }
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

        <button type="button" ${canGenerate ? "" : "disabled"}
          onclick="KanbanBoard.triggerGenerateFromSettings()"
          class="opt-action${canGenerate ? "" : " opacity-50 cursor-not-allowed"}">
          <b>Gerar das Seções</b>
          <span>${canGenerate ? "Cria cartões a partir das seções do artigo aberto." : "Abra um artigo com seções para gerar cartões."}</span>
        </button>
      </div>
    `;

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
    let nextOrder = this.getListCards(targetListId, false).length;
    let added = 0;

    for (const sec of sections) {
      if (existingRefs.has(sec.id)) continue;
      const now = new Date().toISOString();
      this.kanban.cards.push({
        id: this.genId("card"),
        listId: targetListId,
        order: nextOrder++,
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
      added++;
    }

    if (!added) {
      showToast("Todas as seções já possuem cartões vinculados.", "info");
      return;
    }
    this.scheduleSave();
    this.renderBoardColumns();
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
      parentId: null,
      groupCollapsed: false,
      title,
      description: "",
      coverColor: "",
      coverImage: "",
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
    this.renderBoardColumns();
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

  // Um clique abre o cartão; dois cliques editam só o título, no próprio cartão
  onCardClick(e, cardId) {
    if (Date.now() < this._suppressClickUntil) return;
    if (e.target.closest("button, textarea")) return;
    const pending = this._pendingCardOpen;
    this._pendingCardOpen = null;
    if (pending) clearTimeout(pending.timer);
    if (pending?.cardId === cardId) {
      this.startTitleEdit(e.currentTarget, cardId);
      return;
    }
    const timer = setTimeout(() => {
      this._pendingCardOpen = null;
      if (APP.activeTab === "kanban") this.openCardModal(cardId);
    }, 280);
    this._pendingCardOpen = { cardId, timer };
  },

  startTitleEdit(cardEl, cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    const titleEl = cardEl?.querySelector(".kanban-card-title");
    if (!card || !titleEl || titleEl.querySelector("textarea")) return;

    const ta = document.createElement("textarea");
    ta.rows = 2;
    ta.value = card.title || "";
    ta.dataset.typingRise = "1";
    ta.setAttribute("aria-label", "Título do cartão");
    ta.className = "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500 resize-none";
    const box = document.createElement("div");
    box.className = "kanban-title-edit";
    box.appendChild(ta);
    titleEl.textContent = "";
    titleEl.appendChild(box);

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const title = ta.value.trim();
      if (save && title && title !== card.title) {
        card.title = title;
        card.updatedAt = new Date().toISOString();
        this.scheduleSave();
      }
      // Troca só o título: um redesenho da coluna engoliria o clique que tirou o foco
      titleEl.textContent = card.title;
    };
    ta.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        finish(false);
      }
    });
    ta.addEventListener("blur", () => finish(true));

    if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(box);
    if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  },

  /* -------------------- MODAL DO CARTÃO -------------------- */
  bindModalExtraEvents() {
    if (this._modalPasteBound) return;
    const modal = document.getElementById("kanban-card-modal");
    if (!modal) return;
    this._modalPasteBound = true;

    modal.addEventListener("click", (ev) => {
      if (this.openModalMetaMenu && !ev.target.closest(".kb-card-meta")) {
        this.openModalMetaMenu = null;
        this.renderModalMetaRow();
      }
      if (this.coverDeleteArmedId && !ev.target.closest(".kanban-cover-swatch-wrap")) {
        this.disarmCoverDelete();
      }
    });

    modal.addEventListener("paste", (ev) => {
      if (!this.editingCardId) return;
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.type && it.type.startsWith("image/")) {
          const file = it.getAsFile();
          if (file) {
            ev.preventDefault();
            this.handleCoverImageFile(file);
            return;
          }
        }
      }
    });

    const coverField = document.getElementById("kanban-card-cover-field");
    if (coverField) {
      coverField.addEventListener("dragover", (ev) => {
        if (ev.dataTransfer?.types && Array.from(ev.dataTransfer.types).includes("Files")) {
          ev.preventDefault();
        }
      });
      coverField.addEventListener("drop", (ev) => {
        const file = ev.dataTransfer?.files?.[0];
        if (file && file.type && file.type.startsWith("image/")) {
          ev.preventDefault();
          this.handleCoverImageFile(file);
        }
      });
    }

    const descBody = document.getElementById("kanban-card-desc-body");
    if (descBody) {
      descBody.addEventListener("dragover", (ev) => {
        if (ev.dataTransfer?.types && Array.from(ev.dataTransfer.types).includes("Files")) {
          ev.preventDefault();
        }
      });
      descBody.addEventListener("drop", (ev) => {
        const file = ev.dataTransfer?.files?.[0];
        if (!file) return;
        const isMd = /\.(md|markdown)$/i.test(file.name || "") || file.type === "text/markdown";
        if (isMd) {
          ev.preventDefault();
          this.importDescMdFile(file);
        }
      });
    }
  },

  openCardModal(cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;

    this.closeColorPicker();
    this.editingCardId = card.id;
    this.modalCoverColor = card.coverImage ? "" : (card.coverColor || "");
    this.modalCoverImage = card.coverImage || "";
    this.modalPriority = card.priority || "none";
    this.modalDueDate = card.dueDate || "";
    this.openModalMetaMenu = null;
    this.coverDeleteArmedId = null;
    this.newLabelOpen = false;
    this.modalLabelIds = new Set(Array.isArray(card.labelIds) ? card.labelIds : []);
    this.modalChecklist = Array.isArray(card.checklist)
      ? card.checklist.map(i => ({ id: i.id || this.genId("chk"), text: i.text || "", done: !!i.done }))
      : [];

    document.getElementById("kanban-card-title-input").value = card.title || "";
    document.getElementById("kanban-card-desc-input").value = card.description || "";

    const refField = document.getElementById("kanban-card-ref-field");
    if (refField) refField.classList.toggle("hidden", !this.showPaperRef);

    this.bindModalExtraEvents();
    this.renderModalMetaRow();
    this.populatePaperRefSelect(card.paperRef);
    this.renderModalCoverPicker();
    this.renderModalLabelsPicker();
    this.syncNewLabelComposerUI();
    this.syncNewLabelColorBtn();
    this.renderModalChecklist();
    this.setCardDescEditMode(false);
    this.setCardDescCollapsed(false);
    this.descFullscreenOpen = false;
    document.getElementById("kanban-desc-fullscreen-overlay")?.classList.add("hidden");

    openModal("kanban-card-modal");
    requestAnimationFrame(() => {
      const modal = document.getElementById("kanban-card-modal");
      initTypingRiseMirrors(modal);
      if (typeof syncAllTypingRiseMirrors === "function") syncAllTypingRiseMirrors(modal);
    });
  },

  formatShortDate(ymd) {
    if (!ymd) return "";
    const [, m, d] = ymd.split("-");
    return (m && d) ? `${d}/${m}` : ymd;
  },

  addDaysYmd(offsetDays) {
    const dt = new Date();
    dt.setDate(dt.getDate() + offsetDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  },

  renderModalMetaRow() {
    const host = document.getElementById("kanban-card-meta-row");
    if (!host) return;
    const prio = this.modalPriority && this.modalPriority !== "none" ? this.modalPriority : null;
    const prioClsMap = { high: "kanban-prio-high", medium: "kanban-prio-medium", low: "kanban-prio-low" };
    const dueInfo = this.getDueBadgeInfo(this.modalDueDate);
    const dueClsMap = { overdue: "kanban-due-overdue", soon: "kanban-due-soon", normal: "kanban-due-normal" };

    const prioOptions = [
      { id: "high", label: "Alta", flagCls: "is-high" },
      { id: "medium", label: "Média", flagCls: "is-medium" },
      { id: "low", label: "Baixa", flagCls: "is-low" },
      { id: "none", label: "Sem prioridade", flagCls: "is-all" }
    ];

    const todayYmd = this.addDaysYmd(0);
    const tomorrowYmd = this.addDaysYmd(1);
    const weekYmd = this.addDaysYmd(7);
    const quickDates = [
      { label: "Hoje", ymd: todayYmd },
      { label: "Amanhã", ymd: tomorrowYmd },
      { label: "Em 7 dias", ymd: weekYmd }
    ];

    host.innerHTML = `
      <div class="kb-card-meta${this.openModalMetaMenu === "priority" ? " is-open" : ""}" onclick="event.stopPropagation()">
        <button type="button" onclick="KanbanBoard.toggleModalMetaMenu('priority')"
          aria-haspopup="menu" aria-expanded="${this.openModalMetaMenu === "priority" ? "true" : "false"}"
          title="Prioridade" aria-label="Prioridade"
          class="kanban-filter-btn${prio ? ` is-active ${prioClsMap[prio] || ""}` : ""}">
          ${this.flagSvg()}
          <span class="kanban-filter-value"><span>${prio ? escapeHtml(this.PRIORITY_DEFS[prio]?.label || prio) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Prioridade</div>
          ${prioOptions.map(opt => {
            const sel = (this.modalPriority || "none") === opt.id;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setModalPriority('${opt.id}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              ${this.flagSvg(`kanban-filter-flag ${opt.flagCls}`)}
              <span class="kanban-filter-option-label">${opt.label}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="kb-card-meta is-due${this.openModalMetaMenu === "due" ? " is-open" : ""}" onclick="event.stopPropagation()">
        <button type="button" onclick="KanbanBoard.toggleModalMetaMenu('due')"
          aria-haspopup="menu" aria-expanded="${this.openModalMetaMenu === "due" ? "true" : "false"}"
          title="Prazo" aria-label="Prazo"
          class="kanban-filter-btn${dueInfo ? ` is-active ${dueClsMap[dueInfo.status] || "kanban-due-normal"}` : ""}">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span class="kanban-filter-value"><span>${dueInfo ? escapeHtml(dueInfo.text) : ""}</span></span>
        </button>
        <div class="kanban-filter-menu" role="menu">
          <div class="kanban-filter-menu-head">Prazo</div>
          ${quickDates.map(q => {
            const sel = this.modalDueDate === q.ymd;
            return `<button type="button" role="menuitemradio" aria-checked="${sel ? "true" : "false"}"
              onclick="KanbanBoard.setModalDueDate('${q.ymd}')"
              class="kanban-filter-option${sel ? " is-selected" : ""}">
              <span class="kanban-filter-option-label">${q.label}</span>
              <span class="kb-card-meta-hint">${this.formatShortDate(q.ymd)}</span>
              ${this.checkSvg()}
            </button>`;
          }).join("")}
          <div class="kb-card-meta-divider"></div>
          <div class="kb-card-meta-date">
            <label for="kanban-modal-custom-date">Data específica</label>
            <input id="kanban-modal-custom-date" type="date" value="${escapeHtml(this.modalDueDate)}"
              onchange="KanbanBoard.setModalDueDate(this.value)"
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
          </div>
          <button type="button" role="menuitem"
            onclick="KanbanBoard.setModalDueDate('')"
            class="kanban-filter-option${!this.modalDueDate ? " is-selected" : ""}">
            <span class="kanban-filter-option-label">Sem prazo</span>
            ${this.checkSvg()}
          </button>
        </div>
      </div>
    `;
  },

  toggleModalMetaMenu(kind) {
    this.openModalMetaMenu = this.openModalMetaMenu === kind ? null : kind;
    this.renderModalMetaRow();
  },

  setModalPriority(val) {
    this.modalPriority = val || "none";
    this.openModalMetaMenu = null;
    this.renderModalMetaRow();
  },

  setModalDueDate(ymd) {
    this.modalDueDate = ymd || "";
    this.openModalMetaMenu = null;
    this.renderModalMetaRow();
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
    const palette = this.kanban?.coverPalette || [];
    const hasCustomHex = !this.modalCoverImage && this.isHexColor(this.modalCoverColor);
    const isNone = !this.modalCoverImage && !this.modalCoverColor;
    const safeThumbUrl = this.modalCoverImage ? String(this.modalCoverImage).replace(/"/g, "&quot;") : "";

    host.innerHTML = [
      `<button type="button" onclick="KanbanBoard.setModalCover('')" title="Sem capa" aria-label="Sem capa"
        class="kanban-cover-btn is-none${isNone ? " is-active" : ""}">×</button>`,
      ...palette.map(c => {
        const armed = this.coverDeleteArmedId === c.id;
        const active = !this.modalCoverImage && this.modalCoverColor === c.id;
        return `<div class="kanban-cover-swatch-wrap${armed ? " is-armed" : ""}" data-swatch-id="${escapeHtml(c.id)}">
          <button type="button"
            onclick="KanbanBoard.onCoverSwatchClick('${escapeHtml(c.id)}')"
            onpointerdown="KanbanBoard.onCoverSwatchDown(event, '${escapeHtml(c.id)}')"
            onpointerup="KanbanBoard.cancelCoverPress()"
            onpointercancel="KanbanBoard.cancelCoverPress()"
            onpointerleave="KanbanBoard.cancelCoverPress()"
            oncontextmenu="event.preventDefault()"
            title="${escapeHtml(c.label)} (segure para apagar)"
            aria-label="${escapeHtml(c.label)}"
            style="background-color:${escapeHtml(c.hex)};border-color:${escapeHtml(c.hex)};"
            class="kanban-cover-btn${active ? " is-active" : ""}"></button>
          <button type="button" class="kanban-cover-delete"
            onclick="event.stopPropagation(); KanbanBoard.deleteCoverPaletteColor('${escapeHtml(c.id)}')"
            title="Apagar cor" aria-label="Apagar cor ${escapeHtml(c.label)}">
            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>`;
      }),
      `<button type="button" onclick="KanbanBoard.openCoverCustomColorPicker(event)"
        title="Cor personalizada" aria-label="Cor personalizada"
        ${hasCustomHex ? `style="background:linear-gradient(${escapeHtml(this.modalCoverColor)},${escapeHtml(this.modalCoverColor)}) padding-box, conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box;"` : ""}
        class="kanban-cover-btn is-custom${hasCustomHex ? " is-active" : ""}">
        <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
      </button>`,
      `<input type="file" accept="image/*"
        aria-label="Escolher imagem de capa" title="Imagem de capa (ou cole/arraste uma imagem)"
        onchange="KanbanBoard.onCoverFileChange(this)"
        ${this.modalCoverImage ? `style="background-image:url(&quot;${safeThumbUrl}&quot;)"` : ""}
        class="kanban-cover-file-input${this.modalCoverImage ? " has-image is-active" : ""}" />`,
      this.modalCoverImage
        ? `<button type="button" onclick="KanbanBoard.removeModalCoverImage()" class="kanban-cover-remove">Remover imagem</button>`
        : ""
    ].join("");
  },

  setModalCover(colorVal) {
    this.disarmCoverDelete();
    this.modalCoverColor = colorVal || "";
    this.modalCoverImage = "";
    this.renderModalCoverPicker();
  },

  removeModalCoverImage() {
    this.modalCoverImage = "";
    this.renderModalCoverPicker();
  },

  onCoverSwatchDown(ev, colorId) {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    this.cancelCoverPress();
    this._coverPressTimer = setTimeout(() => {
      this._coverPressTimer = null;
      this._coverSuppressClickUntil = Date.now() + 450;
      this.coverDeleteArmedId = colorId;
      this.renderModalCoverPicker();
    }, 500);
  },

  cancelCoverPress() {
    if (this._coverPressTimer) {
      clearTimeout(this._coverPressTimer);
      this._coverPressTimer = null;
    }
  },

  onCoverSwatchClick(colorId) {
    if (Date.now() < this._coverSuppressClickUntil) return;
    if (this.coverDeleteArmedId) {
      this.disarmCoverDelete();
      return;
    }
    this.setModalCover(colorId);
  },

  disarmCoverDelete() {
    if (!this.coverDeleteArmedId) return;
    this.coverDeleteArmedId = null;
    document.querySelectorAll(".kanban-cover-swatch-wrap.is-armed").forEach(el => {
      el.classList.remove("is-armed");
    });
  },

  deleteCoverPaletteColor(colorId) {
    const wrap = document.querySelector(`.kanban-cover-swatch-wrap[data-swatch-id="${colorId}"]`);
    const finishDelete = () => {
      this.kanban.coverPalette = (this.kanban.coverPalette || []).filter(c => c.id !== colorId);
      if (this.modalCoverColor === colorId) this.modalCoverColor = "";
      (this.kanban.cards || []).forEach(c => {
        if (c.coverColor === colorId) c.coverColor = "";
      });
      this.coverDeleteArmedId = null;
      this.scheduleSave();
      this.renderModalCoverPicker();
      this.renderBoardColumns();
    };
    if (wrap) {
      wrap.classList.add("is-deleting");
      wrap.style.transition = "transform .18s ease, opacity .18s ease, width .18s ease";
      wrap.style.transform = "scale(0.15)";
      wrap.style.opacity = "0";
      setTimeout(finishDelete, 190);
    } else {
      finishDelete();
    }
  },

  onCoverFileChange(input) {
    const file = input?.files?.[0];
    if (file) this.handleCoverImageFile(file);
    if (input) input.value = "";
  },

  handleCoverImageFile(file) {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      if (typeof showToast === "function") showToast("Selecione um arquivo de imagem válido.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      if (typeof showToast === "function") showToast("Não foi possível ler a imagem.", "error");
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        if (typeof showToast === "function") showToast("Formato de imagem não suportado.", "error");
      };
      img.onload = () => {
        const maxSide = 1200;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * maxSide) / w));
            w = maxSide;
          } else {
            w = Math.max(1, Math.round((w * maxSide) / h));
            h = maxSide;
          }
        }
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          this.modalCoverImage = dataUrl;
          this.modalCoverColor = "";
          this.renderModalCoverPicker();
        } catch (_) {
          this.modalCoverImage = String(reader.result || "");
          this.modalCoverColor = "";
          this.renderModalCoverPicker();
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  },

  /* -------------------- SELETOR DE COR COMPARTILHADO (CAPA E ETIQUETA) -------------------- */
  openCoverCustomColorPicker(ev) {
    this.disarmCoverDelete();
    const initial = this.isHexColor(this.modalCoverColor) ? this.modalCoverColor : "#6366f1";
    this.openColorPicker({
      title: "Cor da capa",
      initialHex: initial,
      anchorEl: ev?.currentTarget || null,
      onApply: (hex) => {
        this.modalCoverColor = hex;
        this.modalCoverImage = "";
        this.renderModalCoverPicker();
      }
    });
  },

  openNewLabelColorPicker(ev) {
    this.openColorPicker({
      title: "Cor da etiqueta",
      initialHex: this.newLabelColor || "#6366f1",
      anchorEl: ev?.currentTarget || null,
      onApply: (hex) => {
        this.newLabelColor = hex;
        this.syncNewLabelColorBtn();
      }
    });
  },

  syncNewLabelColorBtn() {
    const btn = document.getElementById("kanban-new-label-color-btn");
    if (!btn) return;
    const hex = this.isHexColor(this.newLabelColor) ? this.newLabelColor : "#6366f1";
    btn.style.background = `linear-gradient(${hex},${hex}) padding-box, conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box`;
    btn.style.color = "#ffffff";
  },

  closeColorPicker() {
    if (!this._colorPicker) return;
    const { el, cleanup } = this._colorPicker;
    if (typeof cleanup === "function") cleanup();
    el?.remove();
    this._colorPicker = null;
  },

  openColorPicker({ title = "Escolher cor", initialHex = "#6366f1", anchorEl = null, onApply = null }) {
    this.closeColorPicker();
    const startHex = this.normalizeHex(initialHex) || "#6366f1";
    const startRgb = this.hexToRgb(startHex);
    let { h, s, v } = this.rgbToHsv(startRgb.r, startRgb.g, startRgb.b);

    const pop = document.createElement("div");
    pop.className = "kb-color-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", title);
    pop.innerHTML = `
      <div class="kb-color-head">
        <span class="kb-color-title">${escapeHtml(title)}</span>
        <button type="button" class="kb-color-close" data-cp-cancel aria-label="Fechar">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="kb-color-sv" data-cp-sv>
        <div class="kb-color-thumb" data-cp-sv-thumb></div>
      </div>
      <div class="kb-color-hue" data-cp-hue>
        <div class="kb-color-thumb" data-cp-hue-thumb></div>
      </div>
      <div class="kb-color-fields">
        <div class="kb-color-hex-row">
          <div class="kb-color-preview" data-cp-preview></div>
          <div class="kb-color-field grow">
            <label>HEX</label>
            <input type="text" data-cp-hex maxlength="7" spellcheck="false" />
          </div>
        </div>
        <div class="kb-color-rgb-row">
          <div class="kb-color-field"><label>R</label><input type="number" min="0" max="255" data-cp-r /></div>
          <div class="kb-color-field"><label>G</label><input type="number" min="0" max="255" data-cp-g /></div>
          <div class="kb-color-field"><label>B</label><input type="number" min="0" max="255" data-cp-b /></div>
        </div>
      </div>
      <div class="kb-color-foot">
        <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition" data-cp-cancel>Cancelar</button>
        <button type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition" data-cp-apply>Aplicar</button>
      </div>
    `;
    document.body.appendChild(pop);

    // Posicionamento clamped à viewport
    const pw = pop.offsetWidth || 272;
    const ph = pop.offsetHeight || 340;
    if (anchorEl && typeof anchorEl.getBoundingClientRect === "function") {
      const r = anchorEl.getBoundingClientRect();
      let left = r.left + r.width / 2 - pw / 2;
      let top = r.bottom + 8;
      if (top + ph > window.innerHeight - 12) top = r.top - ph - 8;
      left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
      top = Math.max(8, Math.min(window.innerHeight - ph - 8, top));
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    } else {
      pop.style.left = `${Math.max(8, Math.round((window.innerWidth - pw) / 2))}px`;
      pop.style.top = `${Math.max(8, Math.round((window.innerHeight - ph) / 2))}px`;
    }

    const svEl = pop.querySelector("[data-cp-sv]");
    const svThumb = pop.querySelector("[data-cp-sv-thumb]");
    const hueEl = pop.querySelector("[data-cp-hue]");
    const hueThumb = pop.querySelector("[data-cp-hue-thumb]");
    const previewEl = pop.querySelector("[data-cp-preview]");
    const hexInp = pop.querySelector("[data-cp-hex]");
    const rInp = pop.querySelector("[data-cp-r]");
    const gInp = pop.querySelector("[data-cp-g]");
    const bInp = pop.querySelector("[data-cp-b]");

    const currentHex = () => {
      const rgb = this.hsvToRgb(h, s, v);
      return this.rgbToHex(rgb.r, rgb.g, rgb.b);
    };

    const syncUI = (skipInput = null) => {
      const pureRgb = this.hsvToRgb(h, 1, 1);
      svEl.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, rgb(${pureRgb.r},${pureRgb.g},${pureRgb.b}))`;
      svThumb.style.left = `${s * 100}%`;
      svThumb.style.top = `${(1 - v) * 100}%`;
      hueThumb.style.left = `${(h / 360) * 100}%`;
      const rgb = this.hsvToRgb(h, s, v);
      const hex = this.rgbToHex(rgb.r, rgb.g, rgb.b);
      previewEl.style.backgroundColor = hex;
      if (skipInput !== "hex") {
        hexInp.value = hex;
        hexInp.classList.remove("is-invalid");
      }
      if (skipInput !== "rgb") {
        rInp.value = String(rgb.r);
        gInp.value = String(rgb.g);
        bInp.value = String(rgb.b);
      }
    };

    const bindDrag = (el, onChange) => {
      const update = (ev) => {
        const rect = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
        const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
        onChange(x, y);
        syncUI();
      };
      el.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        try { el.setPointerCapture(ev.pointerId); } catch (_) {}
        update(ev);
        const onMove = (me) => update(me);
        const onUp = () => {
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", onUp);
          el.removeEventListener("pointercancel", onUp);
        };
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      });
    };

    bindDrag(svEl, (x, y) => { s = x; v = 1 - y; });
    bindDrag(hueEl, (x) => { h = Math.min(359.99, x * 360); });

    hexInp.addEventListener("input", () => {
      const norm = this.normalizeHex(hexInp.value);
      if (!norm) {
        hexInp.classList.add("is-invalid");
        return;
      }
      hexInp.classList.remove("is-invalid");
      const rgb = this.hexToRgb(norm);
      ({ h, s, v } = this.rgbToHsv(rgb.r, rgb.g, rgb.b));
      syncUI("hex");
    });

    const onRgbInput = () => {
      const clamp = (val) => Math.max(0, Math.min(255, parseInt(val, 10) || 0));
      const r = clamp(rInp.value);
      const g = clamp(gInp.value);
      const b = clamp(bInp.value);
      ({ h, s, v } = this.rgbToHsv(r, g, b));
      syncUI("rgb");
    };
    rInp.addEventListener("input", onRgbInput);
    gInp.addEventListener("input", onRgbInput);
    bInp.addEventListener("input", onRgbInput);

    pop.querySelectorAll("[data-cp-cancel]").forEach(btn => {
      btn.addEventListener("click", () => this.closeColorPicker());
    });
    pop.querySelector("[data-cp-apply]").addEventListener("click", () => {
      const hex = currentHex();
      this.closeColorPicker();
      if (typeof onApply === "function") onApply(hex);
    });

    const onDocDown = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== anchorEl) {
        this.closeColorPicker();
      }
    };
    setTimeout(() => document.addEventListener("pointerdown", onDocDown, true), 0);

    this._colorPicker = {
      el: pop,
      cleanup: () => document.removeEventListener("pointerdown", onDocDown, true)
    };
    syncUI();
  },

  toggleNewLabelComposer() {
    this.newLabelOpen = !this.newLabelOpen;
    this.syncNewLabelComposerUI();
    if (this.newLabelOpen) {
      requestAnimationFrame(() => {
        document.getElementById("kanban-new-label-name")?.focus();
      });
    }
  },

  syncNewLabelComposerUI() {
    const wrap = document.getElementById("kanban-new-label-wrap");
    const btn = document.getElementById("kanban-new-label-toggle");
    if (wrap) wrap.classList.toggle("is-collapsed", !this.newLabelOpen);
    if (btn) {
      btn.classList.toggle("is-expanded", this.newLabelOpen);
      btn.setAttribute("aria-expanded", this.newLabelOpen ? "true" : "false");
    }
  },

  renderModalLabelsPicker() {
    const host = document.getElementById("kanban-card-labels-picker");
    if (!host || !this.kanban) return;
    const labels = this.kanban.labels || [];
    if (!labels.length) {
      host.innerHTML = `<span class="text-xs text-slate-400">Nenhuma etiqueta criada ainda.</span>`;
      return;
    }
    host.innerHTML = labels.map(l => {
      const active = this.modalLabelIds.has(l.id);
      const la = this.labelColorAttrs(l.color || "indigo");
      return `
        <div class="inline-flex items-center rounded-xl overflow-hidden border ${active ? "border-brand-500 ring-1 ring-brand-500" : "border-slate-200 dark:border-slate-700"}">
          <button type="button" onclick="KanbanBoard.toggleModalLabel('${escapeHtml(l.id)}')"
            class="px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 ${la.cls}"${la.style ? ` style="${la.style}"` : ""}>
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
    const name = (nameEl?.value || "").trim();
    if (!name) {
      showToast("Digite um nome para a etiqueta.", "error");
      nameEl?.focus();
      return;
    }
    const id = this.genId("lbl");
    const color = this.isHexColor(this.newLabelColor) ? this.newLabelColor : "#6366f1";
    this.kanban.labels.push({ id, name, color });
    this.modalLabelIds.add(id);
    if (nameEl) nameEl.value = "";
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.syncFilterMenusUI();
  },

  deleteBoardLabel(labelId) {
    this.kanban.labels = (this.kanban.labels || []).filter(l => l.id !== labelId);
    this.modalLabelIds.delete(labelId);
    if (this.filterLabelId === labelId) this.filterLabelId = "all";
    for (const c of this.kanban.cards) {
      if (Array.isArray(c.labelIds)) {
        c.labelIds = c.labelIds.filter(id => id !== labelId);
      }
    }
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.syncFilterMenusUI();
    this.renderBoardColumns();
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

  triggerImportDescMd() {
    const input = document.getElementById("kanban-card-desc-md-input");
    if (!input) return;
    input.value = "";
    input.click();
  },

  onCardDescMdFileChange(input) {
    const file = input?.files?.[0];
    if (file) this.importDescMdFile(file);
    if (input) input.value = "";
  },

  async importDescMdFile(file) {
    const isMd = !!file && (/\.(md|markdown)$/i.test(file.name || "") || file.type === "text/markdown");
    if (!isMd) {
      if (typeof showToast === "function") showToast("Selecione um arquivo .md válido.", "error");
      return;
    }
    let text = "";
    try {
      if (typeof file.text === "function") {
        text = await file.text();
      } else {
        text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error || new Error("read error"));
          reader.readAsText(file);
        });
      }
    } catch (_) {
      if (typeof showToast === "function") showToast("Não foi possível ler o arquivo .md.", "error");
      return;
    }
    text = this.unwrapMarkdownSoftBreaks(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"));
    const ta = document.getElementById("kanban-card-desc-input");
    if (!ta) return;
    ta.value = text;
    if (this.cardDescCollapsed) this.setCardDescCollapsed(false);
    this.updateCardDescPreview();
    if (this.isEditingCardDesc && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(ta, true);
    }
    if (this.descFullscreenOpen) {
      const fsTa = document.getElementById("kanban-desc-fs-textarea");
      const fsPv = document.getElementById("kanban-desc-fs-preview");
      if (fsTa) {
        fsTa.value = text;
        if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(fsTa, true);
      }
      if (fsPv && this.descFsMode !== "raw") fsPv.innerHTML = this.renderDescMarkdown(text);
    }
    if (typeof showToast === "function") showToast("Arquivo .md importado para a descrição.", "success");
  },

  // Junta quebras de linha suaves (hard-wrap de 80 cols) ao importar arquivos .md para manter o editor limpo
  unwrapMarkdownSoftBreaks(text) {
    const lines = String(text || "").split("\n");
    const out = [];
    let i = 0;

    // Preserva YAML frontmatter no topo
    if (lines[0] && /^---\s*$/.test(lines[0])) {
      let end = -1;
      for (let j = 1; j < lines.length; j++) {
        if (/^(?:---|\.\.\.)\s*$/.test(lines[j])) { end = j; break; }
      }
      if (end > 0) {
        for (let j = 0; j <= end; j++) out.push(lines[j]);
        i = end + 1;
      }
    }

    const isBlank = (l) => /^\s*$/.test(l);
    const isFence = (l) => l.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    const isHardBreak = (l) => /(?: {2,}|\\)$/.test(l);
    const isSetextUnderline = (l) => /^[ ]{0,3}(?:=+|-+)\s*$/.test(l);
    const isBlockStart = (l) =>
      /^[ ]{0,3}#{1,6}(?:\s|$)/.test(l) ||
      /^[ ]{0,3}>/.test(l) ||
      /^[ ]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(l) ||
      /^[ ]{0,3}(?:[-*+]|\d+[.)])\s+/.test(l) ||
      /^[ ]{0,3}\|/.test(l) ||
      /^[ ]{0,3}<\/?[a-zA-Z!/?]/.test(l) ||
      /^[ ]{0,3}\[[^\]]+\]:\s/.test(l) ||
      /^(?: {4}|\t)/.test(l);
    const isListStart = (l) => /^[ ]{0,3}(?:[-*+]|\d+[.)])\s+/.test(l);

    let inFence = null;
    let inMath = false;
    let curCanJoin = false;
    let curInList = false;

    for (; i < lines.length; i++) {
      const line = lines[i];

      // Bloco de código cercado (``` ou ~~~)
      if (inFence) {
        out.push(line);
        const closeRe = new RegExp(`^[ ]{0,3}${inFence[0]}{${inFence.length},}\\s*$`);
        if (closeRe.test(line)) inFence = null;
        continue;
      }
      const fenceMatch = isFence(line);
      if (fenceMatch && !inMath) {
        inFence = fenceMatch[1];
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Bloco matemático ($$ ... $$)
      if (inMath) {
        out.push(line);
        if (/\$\$\s*$/.test(line)) inMath = false;
        continue;
      }
      if (/^[ ]{0,3}\$\$/.test(line)) {
        out.push(line);
        // Só entra em modo multi-linha se não fechar na mesma linha
        const trimmed = line.trim();
        if (!(trimmed.length > 2 && trimmed.endsWith("$$"))) {
          inMath = true;
        }
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Linha em branco separa blocos
      if (isBlank(line)) {
        out.push("");
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Linha de tabela (contém | e não é texto comum com barra isolada se próxima/atual começar com | ou separador)
      const isTableLine = /^[ ]{0,3}\|/.test(line) || (/^\s*:?-{3,}:?\s*\|/.test(line));
      if (isTableLine) {
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Sublinhado Setext preserva a linha anterior
      if (isSetextUnderline(line)) {
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      const nextLine = lines[i + 1];
      const nextIsSetext = nextLine !== undefined && isSetextUnderline(nextLine);
      const listStart = isListStart(line);

      if (curCanJoin && !isBlockStart(line) && !nextIsSetext) {
        // Continuação suave: em lista aceita indentação de até 4+ espaços se curInList for verdadeiro
        const prevIdx = out.length - 1;
        out[prevIdx] = `${out[prevIdx]} ${line.trim()}`;
        curCanJoin = !isHardBreak(line);
        continue;
      }

      // Em item de lista, uma linha indentada que não abre outro item/bloco continua o item
      if (curInList && curCanJoin && /^(?: {1,4}|\t)\S/.test(line) && !isListStart(line) && !isFence(line) && !/^[ ]{0,3}>/.test(line) && !/^[ ]{0,3}\$\$/.test(line) && !nextIsSetext) {
        const prevIdx = out.length - 1;
        out[prevIdx] = `${out[prevIdx]} ${line.trim()}`;
        curCanJoin = !isHardBreak(line);
        continue;
      }

      out.push(line);
      if (listStart) {
        curInList = true;
        curCanJoin = !isHardBreak(line) && !nextIsSetext;
      } else if (isBlockStart(line) || nextIsSetext) {
        curInList = false;
        curCanJoin = false;
      } else {
        curInList = false;
        curCanJoin = !isHardBreak(line);
      }
    }

    return out.join("\n");
  },

  loadDescFsPrefs() {
    if (this._descFsPrefsLoaded) return;
    this._descFsPrefsLoaded = true;
    try {
      const mode = localStorage.getItem("paperdash-kanban-desc-fs-mode");
      if (mode === "raw" || mode === "split" || mode === "preview") this.descFsMode = mode;
      const orient = localStorage.getItem("paperdash-kanban-desc-fs-orient");
      if (orient === "horizontal" || orient === "vertical") this.descFsOrientation = orient;
      const ratio = Number(localStorage.getItem("paperdash-kanban-desc-fs-ratio"));
      if (Number.isFinite(ratio)) this.descFsRatio = Math.min(80, Math.max(20, ratio));
      const sync = localStorage.getItem("paperdash-kanban-desc-fs-scroll-sync");
      if (sync === "1" || sync === "0") this.descFsScrollSync = sync === "1";
    } catch (_) {}
  },

  renderDescMarkdown(val, emptyText = "Sem descrição ainda...") {
    if (!val || !val.trim()) {
      return `<span class="text-xs text-slate-400 italic">${escapeHtml(emptyText)}</span>`;
    }
    return typeof linkifyHtmlGlossaryTerms === "function"
      ? linkifyHtmlGlossaryTerms(renderMarkdownRichText(val))
      : renderRichText(val);
  },

  openDescFullscreen() {
    this.loadDescFsPrefs();
    this.bindDescFullscreenEvents();
    const overlay = document.getElementById("kanban-desc-fullscreen-overlay");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const srcTa = document.getElementById("kanban-card-desc-input");
    const titleEl = document.getElementById("kanban-desc-fs-title");
    if (!overlay || !fsTa || !srcTa) return;

    if (titleEl) {
      const cardTitle = (document.getElementById("kanban-card-title-input")?.value || "").trim();
      titleEl.textContent = cardTitle || "Descrição do Cartão";
    }
    fsTa.value = srcTa.value || "";
    this.descFullscreenOpen = true;
    overlay.classList.remove("hidden");
    this.syncDescFullscreenUI();

    requestAnimationFrame(() => {
      if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(overlay);
      if (this.descFsMode !== "preview") {
        if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(fsTa, true);
        fsTa.focus();
      }
    });
  },

  closeDescFullscreen() {
    const overlay = document.getElementById("kanban-desc-fullscreen-overlay");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const srcTa = document.getElementById("kanban-card-desc-input");
    clearTimeout(this._descFsPreviewTimer);
    this._descFsPreviewTimer = null;
    if (fsTa && srcTa) {
      srcTa.value = fsTa.value;
      if (this.cardDescCollapsed && srcTa.value.trim()) this.setCardDescCollapsed(false);
    }
    this.descFullscreenOpen = false;
    overlay?.classList.add("hidden");
    this.updateCardDescPreview();
    if (this.isEditingCardDesc && srcTa && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(srcTa, true);
    }
  },

  setDescFsMode(mode) {
    if (mode !== "raw" && mode !== "split" && mode !== "preview") return;
    this.descFsMode = mode;
    try { localStorage.setItem("paperdash-kanban-desc-fs-mode", mode); } catch (_) {}
    this.syncDescFullscreenUI();
    if (mode !== "preview") {
      requestAnimationFrame(() => {
        const fsTa = document.getElementById("kanban-desc-fs-textarea");
        if (!fsTa) return;
        if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
        fsTa.focus();
      });
    }
  },

  toggleDescFsOrientation() {
    this.descFsOrientation = this.descFsOrientation === "vertical" ? "horizontal" : "vertical";
    try { localStorage.setItem("paperdash-kanban-desc-fs-orient", this.descFsOrientation); } catch (_) {}
    this.syncDescFullscreenUI();
    requestAnimationFrame(() => {
      const fsTa = document.getElementById("kanban-desc-fs-textarea");
      if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
    });
  },

  toggleDescFsScrollSync() {
    this.descFsScrollSync = !this.descFsScrollSync;
    try { localStorage.setItem("paperdash-kanban-desc-fs-scroll-sync", this.descFsScrollSync ? "1" : "0"); } catch (_) {}
    this.syncDescFullscreenUI();
  },

  onDescFullscreenInput(val) {
    const srcTa = document.getElementById("kanban-card-desc-input");
    if (srcTa) srcTa.value = val;
    if (this.descFsMode !== "split") return;
    clearTimeout(this._descFsPreviewTimer);
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._descFsPreviewTimer = setTimeout(() => {
      const pv = document.getElementById("kanban-desc-fs-preview");
      if (pv) pv.innerHTML = this.renderDescMarkdown(val);
    }, delay);
  },

  onDescFullscreenKeyDown(e) {
    if (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) {
      e.preventDefault();
      e.stopPropagation();
      this.closeDescFullscreen();
    }
  },

  syncDescFullscreenUI() {
    const grid = document.getElementById("kanban-desc-fs-grid");
    const editorPane = document.getElementById("kanban-desc-fs-editor-pane");
    const resizer = document.getElementById("kanban-desc-fs-resizer");
    const previewWrap = document.getElementById("kanban-desc-fs-preview-wrap");
    const previewEl = document.getElementById("kanban-desc-fs-preview");
    const orientBtn = document.getElementById("kanban-desc-fs-orient-btn");
    const scrollSyncBtn = document.getElementById("kanban-desc-fs-scroll-sync-btn");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const mode = this.descFsMode;
    const isSplit = mode === "split";
    const isPreviewOnly = mode === "preview";
    const isVertical = this.descFsOrientation === "vertical";
    const ratio = Math.min(80, Math.max(20, Number(this.descFsRatio) || 50));

    if (grid) {
      grid.className = `flex-1 min-h-0 p-3 sm:p-4 flex ${isSplit && !isVertical ? "flex-row" : "flex-col"} overflow-hidden`;
    }
    if (editorPane) {
      if (isPreviewOnly) {
        editorPane.style.display = "none";
        editorPane.style.width = "";
        editorPane.style.height = "";
      } else if (!isSplit) {
        editorPane.style.display = "flex";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.flex = "1 1 0%";
      } else {
        editorPane.style.display = "flex";
        editorPane.style.flex = "0 0 auto";
        if (isVertical) {
          editorPane.style.width = "100%";
          editorPane.style.height = `${ratio}%`;
        } else {
          editorPane.style.height = "100%";
          editorPane.style.width = `${ratio}%`;
        }
      }
    }
    if (resizer) {
      if (!isSplit) {
        resizer.style.display = "none";
        resizer.className = "hidden board-split-resizer shrink-0 items-center justify-center relative z-20 select-none";
      } else {
        resizer.style.display = "flex";
        resizer.className = `board-split-resizer shrink-0 flex items-center justify-center relative z-20 select-none ${isVertical ? "w-full h-2 cursor-row-resize my-1" : "h-full w-2 cursor-col-resize mx-1"}`;
      }
    }
    if (previewWrap) {
      previewWrap.classList.toggle("hidden", mode === "raw");
      previewWrap.style.flex = "1 1 0%";
    }
    for (const m of ["raw", "split", "preview"]) {
      const btn = document.getElementById(`kanban-desc-fs-mode-${m}`);
      if (!btn) continue;
      btn.dataset.active = mode === m ? "true" : "false";
      btn.setAttribute("aria-pressed", mode === m ? "true" : "false");
    }
    if (orientBtn) {
      orientBtn.classList.toggle("hidden", !isSplit);
      orientBtn.title = isVertical ? "Split View: Lado a lado" : "Split View: Cima e baixo";
      orientBtn.innerHTML = isVertical
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`;
    }
    if (scrollSyncBtn) {
      scrollSyncBtn.classList.toggle("hidden", !isSplit);
      scrollSyncBtn.dataset.active = this.descFsScrollSync ? "true" : "false";
      scrollSyncBtn.title = this.descFsScrollSync ? "Rolagem sincronizada: Ligada" : "Sincronizar rolagem no Split View";
      scrollSyncBtn.setAttribute("aria-pressed", this.descFsScrollSync ? "true" : "false");
    }
    if (mode !== "raw" && previewEl && fsTa) {
      previewEl.innerHTML = this.renderDescMarkdown(fsTa.value);
    }
  },

  bindDescFullscreenEvents() {
    if (this._descFsBound) return;
    this._descFsBound = true;
    const resizer = document.getElementById("kanban-desc-fs-resizer");
    const grid = document.getElementById("kanban-desc-fs-grid");
    const fsTa = document.getElementById("kanban-desc-fs-textarea");
    const previewWrap = document.getElementById("kanban-desc-fs-preview-wrap");

    if (resizer && grid) {
      let dragging = false;
      resizer.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 && ev.pointerType === "mouse") return;
        ev.preventDefault();
        dragging = true;
        try { resizer.setPointerCapture(ev.pointerId); } catch (_) {}
      });
      resizer.addEventListener("pointermove", (ev) => {
        if (!dragging || this.descFsMode !== "split") return;
        const rect = grid.getBoundingClientRect();
        const isVertical = this.descFsOrientation === "vertical";
        const pct = isVertical
          ? ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100
          : ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        this.descFsRatio = Math.min(80, Math.max(20, Math.round(pct)));
        this.syncDescFullscreenUI();
        if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
      });
      const stopDrag = () => {
        if (!dragging) return;
        dragging = false;
        try { localStorage.setItem("paperdash-kanban-desc-fs-ratio", String(this.descFsRatio)); } catch (_) {}
      };
      resizer.addEventListener("pointerup", stopDrag);
      resizer.addEventListener("pointercancel", stopDrag);
      resizer.addEventListener("dblclick", () => {
        this.descFsRatio = 50;
        try { localStorage.setItem("paperdash-kanban-desc-fs-ratio", "50"); } catch (_) {}
        this.syncDescFullscreenUI();
        if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa, true);
      });
    }

    const syncScroll = (src, dst) => {
      if (!this.descFsScrollSync || this.descFsMode !== "split" || this._descFsSyncingScroll || !src || !dst) return;
      const maxSrc = src.scrollHeight - src.clientHeight;
      const maxDst = dst.scrollHeight - dst.clientHeight;
      if (maxSrc <= 0 || maxDst <= 0) return;
      this._descFsSyncingScroll = true;
      dst.scrollTop = (src.scrollTop / maxSrc) * maxDst;
      requestAnimationFrame(() => { this._descFsSyncingScroll = false; });
    };
    fsTa?.addEventListener("scroll", () => syncScroll(fsTa, previewWrap));
    previewWrap?.addEventListener("scroll", () => syncScroll(previewWrap, fsTa));

    document.addEventListener("keydown", (e) => {
      if (this.descFullscreenOpen && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.closeDescFullscreen();
      }
    }, true);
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

    const description = (document.getElementById("kanban-card-desc-input")?.value || "").trim();

    card.title = title;
    card.description = description;
    card.priority = this.modalPriority || "none";
    card.dueDate = this.modalDueDate || "";
    if (this.modalCoverImage) {
      card.coverImage = this.modalCoverImage;
      card.coverColor = "";
    } else {
      card.coverImage = "";
      card.coverColor = this.modalCoverColor || "";
    }
    const validLabels = new Set((this.kanban.labels || []).map(l => l.id));
    card.labelIds = Array.from(this.modalLabelIds).filter(id => validLabels.has(id));
    card.checklist = this.modalChecklist
      .map(i => ({ id: i.id || this.genId("chk"), text: (i.text || "").trim(), done: !!i.done }))
      .filter(i => i.text);

    // Só altera paperRef se a opção "Vínculo com o artigo" estiver ligada
    if (this.showPaperRef) {
      const refRaw = document.getElementById("kanban-card-ref-select")?.value || "";
      if (refRaw && refRaw.includes(":")) {
        const [kind, ...rest] = refRaw.split(":");
        card.paperRef = { kind, id: rest.join(":") };
      } else {
        card.paperRef = null;
      }
    }

    card.updatedAt = new Date().toISOString();

    this.closeColorPicker();
    this.scheduleSave();
    closeModal("kanban-card-modal");
    this.editingCardId = null;
    this.renderBoardColumns();
    showToast("Cartão atualizado.", "success");
  },

  duplicateEditingCard() {
    const src = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!src) return;
    const siblings = this.getListCards(src.listId, false);
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = this.genId("card");
    copy.parentId = null;
    copy.groupCollapsed = false;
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
    this.renderBoardColumns();
    showToast("Cartão duplicado.", "success");
  },

  /* -------------------- MENU DE BOTÃO DIREITO DO CARTÃO -------------------- */
  closeCardMenu() {
    document.getElementById("kanban-card-context-menu")?.remove();
  },

  openCardMenu(cardId, x, y) {
    this.closeCardMenu();
    const menu = document.createElement("div");
    menu.id = "kanban-card-context-menu";
    menu.setAttribute("role", "menu");
    menu.className = "kanban-title-edit fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
    menu.style.zIndex = "60";
    menu.style.minWidth = "150px";
    menu.innerHTML = `<button type="button" role="menuitem" class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40">Excluir cartão</button>`;
    menu.firstElementChild.addEventListener("click", () => {
      this.closeCardMenu();
      this.promptDeleteEditingCard(cardId);
    });
    menu.addEventListener("contextmenu", (e) => e.preventDefault());
    document.body.appendChild(menu);
    menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, x)))}px`;
    menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, y)))}px`;
  },

  promptDeleteEditingCard(cardId = this.editingCardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;
    const children = this.getGroupChildren(card.id);
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = children.length
        ? `Excluir o cartão "${card.title}"? Os ${children.length} cartão(ões) agrupado(s) virarão cartões normais.`
        : `Tem certeza que deseja excluir o cartão "${card.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        const listId = card.listId;
        const oldParentId = card.parentId;
        if (children.length) {
          const topCards = this.getListCards(listId, false);
          const idx = topCards.findIndex(c => c.id === card.id);
          children.forEach(ch => {
            ch.parentId = null;
            ch.groupCollapsed = false;
            ch.listId = listId;
          });
          const remaining = topCards.filter(c => c.id !== card.id);
          remaining.splice(Math.max(0, idx), 0, ...children);
          remaining.forEach((c, i) => { c.order = i; });
        }
        this.kanban.cards = this.kanban.cards.filter(c => c.id !== card.id);
        if (oldParentId) {
          this.reindexChildren(oldParentId);
        } else if (!children.length) {
          this.reindexList(listId);
        }
        this.scheduleSave();
        closeModal("kanban-card-modal");
        this.editingCardId = null;
        this.renderBoardColumns();
        showToast("Cartão excluído.", "info");
      };
      openModal("confirm-modal");
    }
  },

  reindexList(listId) {
    const listCards = this.kanban.cards
      .filter(c => c.listId === listId && !c.parentId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    listCards.forEach((c, idx) => { c.order = idx; });
  },

  reindexChildren(parentId) {
    const children = this.getGroupChildren(parentId);
    children.forEach((c, idx) => { c.order = idx; });
    if (!children.length) {
      const parent = this.kanban.cards.find(c => c.id === parentId);
      if (parent) parent.groupCollapsed = false;
    }
  },

  moveCardToPosition(cardId, targetListId, targetIndex, prevListId = null) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card) return;
    const sourceListId = prevListId || card.listId;
    const oldParentId = card.parentId;
    if (oldParentId) {
      card.parentId = null;
      card.groupCollapsed = false;
    }
    card.listId = targetListId;

    const targetCards = this.kanban.cards
      .filter(c => c.listId === targetListId && !c.parentId && c.id !== cardId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const clamped = Math.max(0, Math.min(targetIndex, targetCards.length));
    targetCards.splice(clamped, 0, card);
    targetCards.forEach((c, idx) => { c.order = idx; });

    // Se era pai, sincroniza listId de todos os filhos
    const ownChildren = this.getGroupChildren(card.id);
    ownChildren.forEach(ch => { ch.listId = targetListId; });

    if (oldParentId) this.reindexChildren(oldParentId);
    if (sourceListId !== targetListId) this.reindexList(sourceListId);
  },

  groupCards(draggedId, targetId) {
    if (!this.kanban || draggedId === targetId) return;
    const dragged = this.kanban.cards.find(c => c.id === draggedId);
    const target = this.kanban.cards.find(c => c.id === targetId);
    if (!dragged || !target) return;

    // Bloqueia agrupar cartões que já pertencem ao mesmo grupo
    const draggedRoot = dragged.parentId || dragged.id;
    const targetRoot = target.parentId || target.id;
    if (draggedRoot === targetRoot) return;

    const draggedChildren = this.getGroupChildren(dragged.id);
    const targetChildren = this.getGroupChildren(target.id);
    const oldDraggedParentId = dragged.parentId;
    const oldTargetParentId = target.parentId;
    const oldDraggedListId = dragged.listId;
    const targetListId = target.listId;

    // Caso A: soltou cartão comum sobre um pai → entra no grupo do pai-alvo
    if (targetChildren.length > 0 && draggedChildren.length === 0) {
      if (oldDraggedParentId) dragged.parentId = null;
      dragged.parentId = target.id;
      dragged.groupCollapsed = false;
      dragged.listId = targetListId;
      target.groupCollapsed = true;
      const newChildren = this.getGroupChildren(target.id);
      newChildren.forEach((ch, idx) => { ch.order = idx; });
      if (oldDraggedParentId) this.reindexChildren(oldDraggedParentId);
      if (oldDraggedListId !== targetListId) this.reindexList(oldDraggedListId);
      this._justFormedGroupId = target.id;
      this.scheduleSave();
      this.renderBoardColumns();
      return;
    }

    // Caso B e C: o arrastado vira pai (achata se qualquer lado já tinha filhos)
    const targetTopRef = oldTargetParentId
      ? this.kanban.cards.find(c => c.id === oldTargetParentId)
      : target;
    const topBefore = this.getListCards(targetListId, false);
    let insertIdx = targetTopRef ? topBefore.findIndex(c => c.id === targetTopRef.id) : topBefore.length;
    if (insertIdx < 0) insertIdx = topBefore.length;
    if (oldTargetParentId) insertIdx += 1; // fica logo após o antigo pai do alvo

    dragged.parentId = null;
    dragged.listId = targetListId;
    dragged.groupCollapsed = true;

    const adopted = [target, ...targetChildren];
    adopted.forEach(ch => {
      ch.parentId = dragged.id;
      ch.groupCollapsed = false;
      ch.listId = targetListId;
    });
    draggedChildren.forEach(ch => { ch.listId = targetListId; });

    const allChildren = [...draggedChildren, ...adopted];
    allChildren.forEach((ch, idx) => { ch.order = idx; });

    // Posiciona o novo pai no local do alvo
    const finalTop = this.kanban.cards
      .filter(c => c.listId === targetListId && !c.parentId && c.id !== dragged.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const clamped = Math.max(0, Math.min(insertIdx, finalTop.length));
    finalTop.splice(clamped, 0, dragged);
    finalTop.forEach((c, idx) => { c.order = idx; });

    if (oldDraggedParentId) this.reindexChildren(oldDraggedParentId);
    if (oldTargetParentId) this.reindexChildren(oldTargetParentId);
    if (oldDraggedListId !== targetListId) this.reindexList(oldDraggedListId);

    this._justFormedGroupId = dragged.id;
    this.scheduleSave();
    this.renderBoardColumns();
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

    document.addEventListener("contextmenu", (e) => {
      const cardEl = e.target.closest?.("#kanban-board-scroll [data-kanban-card-id]");
      // No toque, segurar o cartão continua sendo arrastar
      if (!cardEl || e.pointerType === "touch" || e.target.closest("textarea")) return;
      e.preventDefault();
      if (this._pendingCardOpen) {
        clearTimeout(this._pendingCardOpen.timer);
        this._pendingCardOpen = null;
      }
      this.openCardMenu(cardEl.dataset.kanbanCardId, e.clientX, e.clientY);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest?.("#kanban-card-context-menu")) this.closeCardMenu();
    }, true);
    window.addEventListener("wheel", () => this.closeCardMenu(), { passive: true });
    window.addEventListener("blur", () => this.closeCardMenu());

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (document.getElementById("kanban-card-context-menu")) {
        this.closeCardMenu();
        return;
      }
      if (this._colorPicker) {
        e.stopPropagation();
        this.closeColorPicker();
        return;
      }
      if (this.openModalMetaMenu) {
        e.stopPropagation();
        this.openModalMetaMenu = null;
        this.renderModalMetaRow();
        return;
      }
      if (this.coverDeleteArmedId) {
        e.stopPropagation();
        this.disarmCoverDelete();
        return;
      }
      if (APP.activeTab === "kanban") {
        if (this.openFilterMenu) {
          this.openFilterMenu = null;
          this.syncFilterMenusUI();
          return;
        }
        if (this.settingsOpen) {
          this.closeSettingsPopover();
        }
      }
    });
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
      targetIndex: 0,
      groupTargetId: null,
      groupTargetEl: null,
      dragEl: kind === "card" ? (sourceEl.closest(".kanban-group[data-kanban-group-id='" + id + "']") || sourceEl) : sourceEl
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

    const visualEl = st.dragEl || st.sourceEl;
    visualEl.classList.add("is-dragging");
    visualEl.parentNode.insertBefore(placeholder, visualEl.nextSibling);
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
    const clearGroupTarget = () => {
      if (st.groupTargetEl) {
        st.groupTargetEl.classList.remove("is-group-target");
        st.groupTargetEl = null;
      }
      st.groupTargetId = null;
      st.ghostEl?.classList.remove("is-grouping");
      st.placeholderEl?.classList.remove("is-drop-hidden");
    };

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
    if (!targetCol) {
      clearGroupTarget();
      return;
    }

    const host = targetCol.querySelector("[data-kanban-cards-host]");
    if (!host) {
      clearGroupTarget();
      return;
    }

    // 1. Verifica faixa central (25%–75%) sobre qualquer cartão visível para agrupar
    const draggedCard = this.kanban.cards.find(c => c.id === st.id);
    const draggedRoot = draggedCard ? (draggedCard.parentId || draggedCard.id) : st.id;
    const allCardEls = Array.from(host.querySelectorAll("[data-kanban-card-id]"));
    let groupHit = null;
    for (const el of allCardEls) {
      if (el === st.sourceEl || (st.dragEl && st.dragEl.contains(el))) continue;
      // Ignora filhos dentro de grupos recolhidos
      const collapsedAncestor = el.closest(".kanban-group.is-collapsed");
      if (collapsedAncestor && !el.classList.contains("is-group-parent")) continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) continue;
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top + r.height * 0.25 && clientY <= r.top + r.height * 0.75) {
        const candId = el.dataset.kanbanCardId;
        const candCard = this.kanban.cards.find(c => c.id === candId);
        const candRoot = candCard ? (candCard.parentId || candCard.id) : candId;
        if (candCard && candRoot !== draggedRoot) {
          groupHit = { el, id: candId };
        }
        break;
      }
    }

    if (groupHit) {
      if (st.groupTargetEl && st.groupTargetEl !== groupHit.el) {
        st.groupTargetEl.classList.remove("is-group-target");
      }
      groupHit.el.classList.add("is-group-target");
      st.groupTargetEl = groupHit.el;
      st.groupTargetId = groupHit.id;
      st.ghostEl?.classList.add("is-grouping");
      st.placeholderEl?.classList.add("is-drop-hidden");
      st.targetListId = targetCol.dataset.kanbanListId;
      return;
    }

    // 2. Caso contrário, comportamento de reordenar/desagrupar nas bordas
    clearGroupTarget();
    const topItems = Array.from(host.children).filter(el =>
      (el.matches(".kanban-group") || el.matches(".kanban-card")) &&
      el !== st.dragEl &&
      el !== st.sourceEl &&
      el !== st.placeholderEl
    );

    let insertBeforeEl = null;
    let index = topItems.length;
    for (let i = 0; i < topItems.length; i++) {
      const r = topItems[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        insertBeforeEl = topItems[i];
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
      const tail = scroll.querySelector(".kanban-new-list-box");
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
    st.groupTargetEl?.classList.remove("is-group-target");
    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.dragEl?.classList.remove("is-dragging");
    st.sourceEl?.classList.remove("is-dragging");

    if (st.kind === "card" && st.groupTargetId) {
      this.groupCards(st.id, st.groupTargetId);
    } else if (st.kind === "card" && st.targetListId) {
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

KanbanBoard.loadPrefs();
