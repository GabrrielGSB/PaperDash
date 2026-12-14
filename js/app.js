/* =========================================================================
   2. CAMADA DE PERSISTÊNCIA OFFLINE (IndexedDB — PaperDashDB v2)
========================================================================= */
const DB = {
  db: null,
  available: true,
  open() {
    return new Promise((resolve, reject) => {
      if (this.db) return resolve(this.db);
      const req = indexedDB.open("PaperDashDB", 7);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("papers")) {
          db.createObjectStore("papers", { keyPath: "paper_id" });
        }
        if (!db.objectStoreNames.contains("user_states")) {
          db.createObjectStore("user_states", { keyPath: "paper_id" });
        }
        if (!db.objectStoreNames.contains("pdfs")) {
          db.createObjectStore("pdfs", { keyPath: "slot_id" });
        }
        if (!db.objectStoreNames.contains("pdf_annotations")) {
          db.createObjectStore("pdf_annotations", { keyPath: "pdf_key" });
        }
        if (!db.objectStoreNames.contains("boards")) {
          db.createObjectStore("boards", { keyPath: "board_id" });
        }
        if (!db.objectStoreNames.contains("board_assets")) {
          db.createObjectStore("board_assets", { keyPath: "asset_id" });
        }
        if (!db.objectStoreNames.contains("kanbans")) {
          db.createObjectStore("kanbans", { keyPath: "kanban_id" });
        }
        if (!db.objectStoreNames.contains("audio_tracks")) {
          db.createObjectStore("audio_tracks", { keyPath: "track_id" });
        }
      };
      req.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
      req.onerror = (e) => reject(e.target.error);
    });
  },
  async _tx(storeName, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  getAllPapers() { return this._tx("papers", "readonly", s => s.getAll()); },
  getPaper(id) { return this._tx("papers", "readonly", s => s.get(id)); },
  savePaper(paper) { return this._tx("papers", "readwrite", s => s.put(paper)); },
  deletePaper(id) { return this._tx("papers", "readwrite", s => s.delete(id)); },
  getUserState(id) { return this._tx("user_states", "readonly", s => s.get(id)); },
  saveUserState(state) { return this._tx("user_states", "readwrite", s => s.put(state)); },
  deleteUserState(id) { return this._tx("user_states", "readwrite", s => s.delete(id)); },
  getActivePdf() { return this._tx("pdfs", "readonly", s => s.get("active")); },
  async saveActivePdf(record) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("pdfs", "readwrite");
      const store = tx.objectStore("pdfs");
      store.clear();
      store.put({ ...record, slot_id: "active" });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  clearActivePdf() { return this._tx("pdfs", "readwrite", s => s.clear()); },
  getPdfAnnotations(pdfKey) { return this._tx("pdf_annotations", "readonly", s => s.get(pdfKey)); },
  savePdfAnnotations(record) { return this._tx("pdf_annotations", "readwrite", s => s.put(record)); },
  getBoard(boardId) { return this._tx("boards", "readonly", s => s.get(boardId)); },
  saveBoard(record) { return this._tx("boards", "readwrite", s => s.put(record)); },
  getBoardAsset(assetId) { return this._tx("board_assets", "readonly", s => s.get(assetId)); },
  saveBoardAsset(record) { return this._tx("board_assets", "readwrite", s => s.put(record)); },
  getKanban(kanbanId) { return this._tx("kanbans", "readonly", s => s.get(kanbanId)); },
  saveKanban(record) { return this._tx("kanbans", "readwrite", s => s.put(record)); },
  deleteKanban(kanbanId) { return this._tx("kanbans", "readwrite", s => s.delete(kanbanId)); },
  getAllAudioTracks() { return this._tx("audio_tracks", "readonly", s => s.getAll()); },
  getAudioTrack(id) { return this._tx("audio_tracks", "readonly", s => s.get(id)); },
  saveAudioTrack(record) { return this._tx("audio_tracks", "readwrite", s => s.put(record)); },
  deleteAudioTrack(id) { return this._tx("audio_tracks", "readwrite", s => s.delete(id)); }
};

/* =========================================================================
   3. ESTADO DA APLICAÇÃO
========================================================================= */
const APP = {
  currentPaper: null,
  currentUserState: null,
  activeTab: "overview",
  overviewLayer: "all",
  showMermaidCode: false,
  glossarySearch: "",
  glossaryKind: "all",
  glossaryHideDetails: false,
  glossaryShowArchived: false,
  glossaryGroup: "all",
  glossaryGroupModalEditId: null,
  glossaryGroupModalSelectedIds: new Set(),
  vaultKind: "all",
  vaultSection: "all",
  vaultModes: {},
  vaultHideDetails: false,
  resultsSearch: "",
  activeStudySubtab: "flashcards",
  fcLevel: "all",
  fcStatus: "all",
  fcShowArchived: false,
  fcRevealed: {},
  qaSearch: "",
  qaSection: "all",
  openSections: {},
  openDeepDives: {},
  editingSectionId: null,
  editingGlossaryId: null,
  glossaryEditSelectedGroupIds: new Set(),
  editingVaultId: null,
  vaultEditActiveField: "vault-edit-intuition",
  vaultEditSelectedGlossaryIds: new Set(),
  vaultEditProofSteps: [],
  editingFlashcardId: null,
  flashcardEditActiveField: "flashcard-edit-question",
  sectionEditActiveField: "section-edit-summary",
  highlightVaultId: null,
  noteSaveTimers: {},
  sidebarCollapsed: false,
  headerCollapsed: false,
  pdfSplitOpen: false,
  splitOrientation: "horizontal",
  splitRatio: 50,
  lastStudyTab: "overview",
  currentPdfRecord: null,
  pdfZoom: 1.0,
  pdfFitWidth: true,
  pdfViewMode: "scroll",
  pdfAnnotsSidebarOpen: false,
  pdfAnnotsSidebarCollapsed: false,
  pdfSearchQuery: "",
  pdfMarkMode: false,
  pdfMarkTool: "text",
  pdfDrawStyle: "highlighter",
  pdfHighlighterWidth: 14,
  pdfPenWidth: 2.4,
  pdfLaserWidth: 3.5,
  pdfHighlightColor: "yellow",
  currentPdfAnnotations: [],
  pendingPdfSelection: null,
  editingHighlightId: null,
  editingHighlightColor: "yellow",
  boardMemory: {},
  kanbanMemory: {},
  progressAnim: {
    rafId: null,
    paperId: null,
    currentPct: 0,
    leadPct: 0,
    targetPct: 0,
    understood: 0,
    total: 0
  }
};

const MODULES = [
  {
    id: "overview",
    label: "Visão Geral",
    short: "Visão",
    icon: `<path stroke="none" d="M5 10.5L12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19v-8.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5H12V4.5z" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v9a1 1 0 001 1h3m10-10l2 2m-2-2v9a1 1 0 01-1 1h-3"/><path d="M9.5 20v-4.5a1.5 1.5 0 011.5-1.5h2a1.5 1.5 0 011.5 1.5V20" fill="currentColor" fill-opacity="0.28" stroke-linecap="round" stroke-linejoin="round"/>`
  },
  {
    id: "sections",
    label: "Trilha de Seções",
    short: "Seções",
    icon: `<rect stroke="none" x="6" y="4.5" width="13" height="16" rx="2" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><rect stroke="none" x="9" y="3" width="6" height="3.5" rx="1.2" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 14l2.2 2.2 4.8-4.8"/>`
  },
  {
    id: "glossary",
    label: "Glossário",
    short: "Glossário",
    icon: `<path stroke="none" d="M3 6.5C5.2 5.2 9 5 12 6.5v12.5c-3-1.4-6.8-1.2-9 0V6.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M21 6.5C18.8 5.2 15 5 12 6.5v12.5c3-1.4 6.8-1.2 9 0V6.5z" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.3v12.7m0-12.7C10.8 5.5 9.2 5 7.5 5S4.2 5.5 3 6.3v12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.4 4.5 1.2m0-12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.5 4.5 1.3v12.7c-1.2-.8-2.8-1.3-4.5-1.3s-3.3.5-4.5 1.3"/>`
  },
  {
    id: "vault",
    label: "Cofre Técnico",
    short: "Cofre",
    icon: `<rect stroke="none" x="5" y="3" width="14" height="18" rx="2.5" fill="currentColor" fill-opacity="0.16"/><rect stroke="none" x="8" y="6" width="8" height="3.5" rx="1" fill="currentColor" fill-opacity="0.34"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01"/>`
  },
  {
    id: "results",
    label: "Críticas",
    short: "Críticas",
    icon: `<rect stroke="none" x="3.5" y="13" width="4" height="7" rx="1" fill="currentColor" fill-opacity="0.22"/><rect stroke="none" x="10" y="9" width="4" height="11" rx="1" fill="currentColor" fill-opacity="0.32"/><rect stroke="none" x="16.5" y="5" width="4" height="15" rx="1" fill="currentColor" fill-opacity="0.45"/><path stroke-linecap="round" stroke-linejoin="round" d="M3.5 20V14a1 1 0 011-1h2a1 1 0 011 1v6m2.5 0V10a1 1 0 011-1h2a1 1 0 011 1v10m2.5 0V6a1 1 0 011-1h2a1 1 0 011 1v14"/>`
  },
  {
    id: "study",
    label: "Estudo Ativo",
    short: "Estudo",
    icon: `<circle stroke="none" cx="12" cy="11" r="4.5" fill="currentColor" fill-opacity="0.24"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.7 17h4.6M12 3v1m6.4 1.6l-.7.7M21 12h-1M4 12H3m3.3-5.7l-.7-.7m2.8 9.9a5 5 0 117.1 0l-.5.5a3.4 3.4 0 00-1 2.4V19a2 2 0 11-4 0v-.5c0-.9-.4-1.8-1-2.4l-.5-.5z"/>`
  },
  {
    id: "board",
    label: "Lousa",
    short: "Lousa",
    icon: `<rect stroke="none" x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" fill-opacity="0.26"/><rect stroke="none" x="14" y="13" width="6" height="7" rx="1.5" fill="currentColor" fill-opacity="0.4"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 13a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6zM11 7h4a2 2 0 012 2v3"/>`
  },
  {
    id: "kanban",
    label: "Quadro",
    short: "Quadro",
    icon: `<rect stroke="none" x="3.5" y="4" width="4.5" height="14" rx="1.2" fill="currentColor" fill-opacity="0.24"/><rect stroke="none" x="9.75" y="4" width="4.5" height="9.5" rx="1.2" fill="currentColor" fill-opacity="0.34"/><rect stroke="none" x="16" y="4" width="4.5" height="12" rx="1.2" fill="currentColor" fill-opacity="0.44"/><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4h2.5a1 1 0 011 1v12a1 1 0 01-1 1H4.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v7.5a1 1 0 01-1 1h-2.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v10a1 1 0 01-1 1H17a1 1 0 01-1-1V5a1 1 0 011-1z"/>`
  },
  {
    id: "pdf",
    label: "Leitor de PDF",
    short: "PDF",
    icon: `<path stroke="none" d="M5 4.5A1.5 1.5 0 016.5 3H13l5 5v11.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 015 19.5v-15z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M13 3v4a1 1 0 001 1h4l-5-5z" fill="currentColor" fill-opacity="0.38"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.4a1 1 0 00-.3-.7l-5.4-5.4a1 1 0 00-.7-.3H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h6M9 17h4"/>`
  }
];

function defaultUserState(paperId) {
  return {
    paper_id: paperId,
    section_status: {},
    section_notes: {},
    flashcard_progress: {},
    archived_flashcards: {},
    archived_glossary: {},
    glossary_groups: [],
    glossary_item_groups: {},
    section_highlights: [],
    stopwatch_seconds: 0
  };
}

const STOPWATCH_STATE = {
  running: false,
  elapsedMs: 0,
  lastTickAt: 0,
  intervalId: null,
  lastPersistAt: 0
};

function isStopwatchEnabled() {
  try {
    return localStorage.getItem("paperdash-show-stopwatch") !== "0";
  } catch (e) {
    return true;
  }
}

function applyStopwatchVisibility() {
  const wrap = document.getElementById("header-stopwatch-wrap");
  if (!wrap) return;
  wrap.classList.toggle("hidden", !isStopwatchEnabled());
}

function isHeaderActionEnabled(key) {
  try {
    return localStorage.getItem(`paperdash-show-header-${key}`) !== "0";
  } catch (e) {
    return true;
  }
}

function applyHeaderActionsVisibility() {
  const musicWrap = document.getElementById("header-music-wrap");
  if (musicWrap) {
    const showMusic = isHeaderActionEnabled("music");
    musicWrap.classList.toggle("hidden", !showMusic);
    musicWrap.style.display = showMusic ? "" : "none";
    if (!showMusic) {
      document.getElementById("music-player-popover")?.classList.add("hidden");
    }
  }
  const pdfBtn = document.getElementById("header-pdf-btn");
  if (pdfBtn) {
    const showPdf = isHeaderActionEnabled("pdf");
    pdfBtn.classList.toggle("hidden", !showPdf);
    pdfBtn.style.display = showPdf ? "" : "none";
  }
}

function toggleHeaderActionVisibility(key) {
  const next = !isHeaderActionEnabled(key);
  try {
    localStorage.setItem(`paperdash-show-header-${key}`, next ? "1" : "0");
  } catch (e) { }
  applyHeaderActionsVisibility();
  renderAppSettingsOptions();
}

function getStopwatchTotalSeconds() {
  let ms = STOPWATCH_STATE.elapsedMs;
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    ms += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
  }
  return Math.max(0, Math.floor(ms / 1000));
}

function formatStopwatchTime(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function renderStopwatchDisplay() {
  const btn = document.getElementById("header-stopwatch-btn");
  const disp = document.getElementById("header-stopwatch-display");
  if (btn) btn.setAttribute("data-active", STOPWATCH_STATE.running ? "true" : "false");
  if (disp) {
    disp.textContent = formatStopwatchTime(getStopwatchTotalSeconds());
    disp.classList.toggle("text-brand-600", STOPWATCH_STATE.running);
    disp.classList.toggle("dark:text-brand-400", STOPWATCH_STATE.running);
    disp.classList.toggle("text-slate-500", !STOPWATCH_STATE.running);
    disp.classList.toggle("dark:text-slate-400", !STOPWATCH_STATE.running);
  }
}

function syncStopwatchToUserState(persistNow = true) {
  const sec = getStopwatchTotalSeconds();
  if (APP.currentUserState) {
    APP.currentUserState.stopwatch_seconds = sec;
    if (persistNow) persistUserState(APP.currentUserState);
  }
  return sec;
}

function pauseStopwatch(persistNow = true) {
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    STOPWATCH_STATE.elapsedMs += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.lastTickAt = 0;
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  renderStopwatchDisplay();
  syncStopwatchToUserState(persistNow);
}

function toggleStopwatch() {
  if (STOPWATCH_STATE.running) {
    pauseStopwatch(true);
    return;
  }
  STOPWATCH_STATE.running = true;
  STOPWATCH_STATE.lastTickAt = Date.now();
  STOPWATCH_STATE.lastPersistAt = Date.now();
  if (STOPWATCH_STATE.intervalId) clearInterval(STOPWATCH_STATE.intervalId);
  STOPWATCH_STATE.intervalId = setInterval(() => {
    renderStopwatchDisplay();
    const now = Date.now();
    if (now - STOPWATCH_STATE.lastPersistAt >= 5000) {
      STOPWATCH_STATE.lastPersistAt = now;
      syncStopwatchToUserState(true);
    }
  }, 500);
  renderStopwatchDisplay();
}

function resetStopwatch() {
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.elapsedMs = 0;
  STOPWATCH_STATE.lastTickAt = 0;
  renderStopwatchDisplay();
  syncStopwatchToUserState(true);
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
  showToast("Cronômetro zerado.", "info");
}

function subtractStopwatchTime(amount, unit = "min") {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) {
    showToast("Informe um valor maior que zero para retirar.", "info");
    return;
  }
  const deltaMs = Math.round((unit === "sec" ? n : n * 60) * 1000);
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    STOPWATCH_STATE.elapsedMs += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
    STOPWATCH_STATE.lastTickAt = Date.now();
  }
  STOPWATCH_STATE.elapsedMs = Math.max(0, STOPWATCH_STATE.elapsedMs - deltaMs);
  renderStopwatchDisplay();
  syncStopwatchToUserState(true);
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
  showToast(`Retirado ${n} ${unit === "sec" ? "s" : "min"} do cronômetro.`, "info");
}

function subtractStopwatchTimeFromSettings() {
  const valEl = document.getElementById("app-stopwatch-subtract-val");
  const unitEl = document.getElementById("app-stopwatch-subtract-unit");
  subtractStopwatchTime(valEl?.value, unitEl?.value || "min");
}

function loadStopwatchFromCurrentContext() {
  if (STOPWATCH_STATE.intervalId) {
    clearInterval(STOPWATCH_STATE.intervalId);
    STOPWATCH_STATE.intervalId = null;
  }
  STOPWATCH_STATE.running = false;
  STOPWATCH_STATE.lastTickAt = 0;
  const savedSec = Number(APP.currentUserState?.stopwatch_seconds || 0);
  STOPWATCH_STATE.elapsedMs = Math.max(0, Math.floor(savedSec)) * 1000;
  renderStopwatchDisplay();
}

function toggleStopwatchVisibility() {
  const next = !isStopwatchEnabled();
  try {
    localStorage.setItem("paperdash-show-stopwatch", next ? "1" : "0");
  } catch (e) { }
  if (!next && STOPWATCH_STATE.running) {
    pauseStopwatch(true);
  }
  applyStopwatchVisibility();
  applyHeaderActionsVisibility();
  renderAppSettingsOptions();
}

async function persistUserState(state) {
  if (!DB.available) return;
  try { await DB.saveUserState(state); } catch (e) { console.warn(e); }
}

/* =========================================================================
   4. UTILITÁRIOS DE RENDERIZAÇÃO (LaTeX, Mermaid, Glossário Inline)
========================================================================= */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderLatexExpr(latex, displayMode = false) {
  if (!latex) return "";
  if (window.katex && typeof window.katex.renderToString === "function") {
    try {
      return window.katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false
      });
    } catch (e) { }
  }
  const cls = displayMode ? "latex-fallback latex-fallback-block" : "latex-fallback";
  return `<span class="${cls}">${escapeHtml(latex)}</span>`;
}

function renderRichText(text, enableGlossaryLinks = true) {
  if (!text) return "";
  const mathTokens = [];
  let processed = String(text).replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
    const idx = mathTokens.length;
    mathTokens.push({ expr: expr.trim(), display: true });
    return `@@MATH_${idx}@@`;
  });
  processed = processed.replace(/\$([^$\n]+?)\$/g, (_, expr) => {
    const idx = mathTokens.length;
    mathTokens.push({ expr: expr.trim(), display: false });
    return `@@MATH_${idx}@@`;
  });

  processed = escapeHtml(processed);

  if (enableGlossaryLinks && APP.currentPaper && Array.isArray(APP.currentPaper.glossary)) {
    const candidates = APP.currentPaper.glossary
      .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2)
      .sort((a, b) => b.term.length - a.term.length);

    const termTokens = [];
    candidates.forEach(item => {
      const escapedTerm = item.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(?<![\\wÀ-ÿ])(${escapedTerm})(?![\\wÀ-ÿ])`, "g");
      processed = processed.replace(regex, (match) => {
        const tIdx = termTokens.length;
        termTokens.push(`<span class="glossary-term-inline" onclick="showGlossaryPopover(event, '${escapeHtml(item.id)}')">${match}</span>`);
        return `@@TERM_${tIdx}@@`;
      });
    });
    termTokens.forEach((html, i) => {
      processed = processed.replace(`@@TERM_${i}@@`, html);
    });
  }

  mathTokens.forEach((tok, i) => {
    processed = processed.replace(`@@MATH_${i}@@`, renderLatexExpr(tok.expr, tok.display));
  });

  return processed.replace(/\n/g, "<br>");
}

let _boardMarkedInstance = null;
let _currentMdSlugCounts = null;

function slugifyMarkdownHeading(rawText) {
  const plain = String(rawText || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return plain
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function getBoardMarkedInstance() {
  if (_boardMarkedInstance) return _boardMarkedInstance;
  if (!window.marked || typeof window.marked.Marked !== "function") return null;

  const renderer = new window.marked.Renderer();
  renderer.html = (html) => {
    const raw = String(html || "");
    if (/^\s*<div\s+class="dd-img-(?:wrap|row)\b/i.test(raw)) {
      return raw;
    }
    return escapeHtml(raw);
  };
  renderer.heading = (text, level, raw) => {
    const base = slugifyMarkdownHeading(text || raw) || `secao-${level}`;
    let slug = base;
    if (_currentMdSlugCounts) {
      const count = _currentMdSlugCounts.get(base) || 0;
      if (count > 0) slug = `${base}-${count}`;
      _currentMdSlugCounts.set(base, count + 1);
    }
    return `<h${level} data-md-slug="${escapeHtml(slug)}">${text}</h${level}>\n`;
  };
  renderer.link = (href, title, text) => {
    const rawHref = String(href || "").trim();
    if (!/^(https?:|mailto:|#|\/)/i.test(rawHref)) {
      return text || escapeHtml(rawHref);
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    if (rawHref.startsWith("#")) {
      return `<a href="${escapeHtml(rawHref)}"${titleAttr}>${text}</a>`;
    }
    return `<a href="${escapeHtml(rawHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
  };
  renderer.image = (href, title, text) => {
    const rawHref = String(href || "").trim();
    if (!/^(https?:|\/|pd-asset:\/\/)/i.test(rawHref)) {
      return escapeHtml(text || rawHref);
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<img src="${escapeHtml(rawHref)}" alt="${escapeHtml(text || "")}"${titleAttr} loading="lazy" />`;
  };

  _boardMarkedInstance = new window.marked.Marked({
    gfm: true,
    breaks: true,
    renderer
  });
  return _boardMarkedInstance;
}

const _mdRenderCache = new Map();
const MD_RENDER_CACHE_MAX = 120;

function renderMarkdownRichText(text) {
  if (!text) return "";
  const str = String(text);
  const parser = getBoardMarkedInstance();
  if (!parser || !window.DOMPurify || typeof window.DOMPurify.sanitize !== "function") {
    return renderRichText(str, false);
  }

  if (_mdRenderCache.has(str)) {
    const cached = _mdRenderCache.get(str);
    _mdRenderCache.delete(str);
    _mdRenderCache.set(str, cached);
    return cached;
  }

  const mathTokens = [];
  const salt = Math.random().toString(36).slice(2, 8);
  const normalized = str.replace(/\r\n?/g, "\n");
  const protectedInput = normalized.replace(
    /(```[\s\S]*?```|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g,
    (full, codeSpan, displayExpr, inlineExpr) => {
      if (codeSpan !== undefined) return codeSpan;
      const expr = (displayExpr !== undefined ? displayExpr : inlineExpr || "").trim();
      if (!expr) return full;
      const idx = mathTokens.length;
      mathTokens.push({ expr, display: displayExpr !== undefined });
      return `PDMATH${salt}Q${idx}END`;
    }
  );

  let html = "";
  _currentMdSlugCounts = new Map();
  try {
    html = parser.parse(protectedInput);
  } finally {
    _currentMdSlugCounts = null;
  }

  html = window.DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ["target", "rel", "data-md-slug", "style"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|ftp|tel|pd-asset|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_TAGS: ["form", "button", "textarea", "select"]
  });

  html = html.replace(/<img([^>]*?)\ssrc="pd-asset:\/\/([a-zA-Z0-9_-]+)"([^>]*)>/gi, (_, before, assetId, after) => {
    const cached = (typeof BoardEditor !== "undefined") ? BoardEditor.assetCache.get(assetId) : null;
    const srcAttr = cached ? ` src="${cached}"` : "";
    return `<img${before} data-pd-asset="${assetId}"${srcAttr}${after}>`;
  });

  for (let i = 0; i < mathTokens.length; i++) {
    const tok = mathTokens[i];
    const rendered = renderLatexExpr(tok.expr, tok.display);
    html = html.replace(`PDMATH${salt}Q${i}END`, () => rendered);
  }

  if (_mdRenderCache.size >= MD_RENDER_CACHE_MAX) {
    const oldestKey = _mdRenderCache.keys().next().value;
    _mdRenderCache.delete(oldestKey);
  }
  _mdRenderCache.set(str, html);

  return html;
}

async function hydrateMarkdownAssets(rootEl) {
  const host = rootEl || document;
  const imgs = Array.from(host.querySelectorAll("img[data-pd-asset]"));
  if (!imgs.length) return;
  for (const img of imgs) {
    const assetId = img.dataset.pdAsset;
    if (!assetId) continue;
    let url = (typeof BoardEditor !== "undefined") ? BoardEditor.assetCache.get(assetId) : null;
    if (!url && DB.available) {
      try {
        const rec = await DB.getBoardAsset(assetId);
        if (rec?.data_url) {
          url = rec.data_url;
          if (typeof BoardEditor !== "undefined") BoardEditor.assetCache.set(assetId, url);
        }
      } catch (e) { }
    }
    if (url && img.getAttribute("src") !== url) {
      img.setAttribute("src", url);
    }
  }
}

function linkifyHtmlGlossaryTerms(html) {
  if (!html || !APP.currentPaper || !Array.isArray(APP.currentPaper.glossary)) return html;
  const candidates = APP.currentPaper.glossary
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2)
    .sort((a, b) => b.term.length - a.term.length);
  if (!candidates.length) return html;

  const termToItem = new Map();
  candidates.forEach(item => {
    if (!termToItem.has(item.term)) termToItem.set(item.term, item);
  });
  const pattern = candidates
    .map(g => g.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  if (!pattern) return html;
  const regex = new RegExp(`(?<![\\wÀ-ÿ])(${pattern})(?![\\wÀ-ÿ])`, "g");

  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const skipSelector = "code, pre, a, script, style, .katex, .katex-display, .glossary-term-inline";
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) {
    const tn = walker.currentNode;
    if (!tn.data || !tn.parentElement || tn.parentElement.closest(skipSelector)) continue;
    textNodes.push(tn);
  }

  for (let i = 0; i < textNodes.length; i++) {
    const tn = textNodes[i];
    const str = tn.data;
    regex.lastIndex = 0;
    let m = regex.exec(str);
    if (!m) continue;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    while (m) {
      if (m.index > lastIdx) {
        frag.appendChild(document.createTextNode(str.slice(lastIdx, m.index)));
      }
      const matched = m[1];
      const item = termToItem.get(matched);
      if (item) {
        const sp = document.createElement("span");
        sp.className = "glossary-term-inline";
        sp.textContent = matched;
        sp.setAttribute("onclick", `showGlossaryPopover(event, '${escapeHtml(item.id)}')`);
        frag.appendChild(sp);
      } else {
        frag.appendChild(document.createTextNode(matched));
      }
      lastIdx = m.index + matched.length;
      m = regex.exec(str);
    }
    if (lastIdx < str.length) {
      frag.appendChild(document.createTextNode(str.slice(lastIdx)));
    }
    tn.replaceWith(frag);
  }
  return tpl.innerHTML;
}

function renderDeepDiveContent(text) {
  if (!text) return "";
  if (typeof getBoardMarkedInstance === "function" && getBoardMarkedInstance() && window.DOMPurify) {
    return linkifyHtmlGlossaryTerms(renderMarkdownRichText(text));
  }
  return renderRichText(text, true);
}

async function renderMermaidDiagram(containerId, code) {
  const el = document.getElementById(containerId);
  if (!el || !code) return;

  if (window.mermaid) {
    try {
      const isDark = document.documentElement.classList.contains("dark");
      window.mermaid.initialize({
        startOnLoad: false,
        theme: isDark ? "dark" : "default",
        securityLevel: "loose",
        fontFamily: "Inter, sans-serif"
      });
      const uniqueId = "mmd_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
      const { svg } = await window.mermaid.render(uniqueId, code);
      el.innerHTML = `<div class="overflow-x-auto flex justify-center py-2">${svg}</div>`;
      return;
    } catch (err) {
      console.warn("Mermaid fallback:", err);
    }
  }

  const lines = code.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("flowchart") && !l.startsWith("graph"));
  el.innerHTML = `
    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-xs font-semibold text-slate-500 dark:text-slate-400">Modo Offline — Estrutura do Fluxograma:</div>
      <div class="space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
        ${lines.map(l => `<div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">${escapeHtml(l)}</div>`).join("")}
      </div>
    </div>
  `;
}

/* =========================================================================
   5. TUTORIAL, IMPORTAÇÃO & MERGE IDEMPOTENTE
========================================================================= */
async function loadTutorial() {
  const tutorialClone = JSON.parse(JSON.stringify(TUTORIAL_PAPER));
  APP.activeTab = "overview";
  APP.overviewLayer = "all";

  if (DB.available) {
    try {
      await DB.savePaper(tutorialClone);
      const existingState = await DB.getUserState(tutorialClone.paper_id);
      if (!existingState) {
        await DB.saveUserState(defaultUserState(tutorialClone.paper_id));
      }
      await loadPaperById(tutorialClone.paper_id);
    } catch (err) {
      console.warn("Fallback em memória para tutorial:", err);
      APP.currentPaper = tutorialClone;
      APP.currentUserState = defaultUserState(tutorialClone.paper_id);
      renderHeader();
      renderNavigation();
      renderActiveModule();
    }
  } else {
    APP.currentPaper = tutorialClone;
    APP.currentUserState = defaultUserState(tutorialClone.paper_id);
    renderHeader();
    renderNavigation();
    renderActiveModule();
  }

  showToastSequence([
    "Tutorial interativo carregado",
    `+${tutorialClone.sections.length} seções explicativas`,
    `+${tutorialClone.glossary.length} termos clicáveis no Glossário`,
    `+${tutorialClone.technical_vault.length} exemplos no Cofre Técnico`,
    `+${tutorialClone.flashcards.length} flashcards de demonstração`
  ], "success");
}

function autoEscapeLatexInJson(raw) {
  return raw.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
}

function applyAutoEscapeLatex() {
  const ta = document.getElementById("import-textarea");
  ta.value = autoEscapeLatexInJson(ta.value);
  clearImportError();
  showToast("Barras invertidas de LaTeX escapadas automaticamente. Clique em Importar/Mesclar.", "info");
}

function applyPatchToPaper(paper, patchObj) {
  const ops = patchObj.operations || {};
  const stats = [];
  const clone = JSON.parse(JSON.stringify(paper));

  if (Array.isArray(ops.glossary_upsert) && ops.glossary_upsert.length) {
    clone.glossary = clone.glossary || [];
    let added = 0, updated = 0;
    ops.glossary_upsert.forEach(item => {
      const idx = clone.glossary.findIndex(g => g.id === item.id);
      if (idx >= 0) { clone.glossary[idx] = { ...clone.glossary[idx], ...item }; updated++; }
      else { clone.glossary.push(item); added++; }
    });
    if (added) stats.push(`+${added} termo(s) no Glossário`);
    if (updated) stats.push(`${updated} termo(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_upsert) && ops.sections_upsert.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_upsert.forEach(item => {
      const targetId = item?.id || item?.section_id;
      if (!targetId) return;
      const idx = clone.sections.findIndex(s => s.id === targetId);
      if (idx >= 0) {
        const prev = clone.sections[idx];
        const next = { ...prev, ...item, id: targetId };
        delete next.section_id;
        if (!Array.isArray(item.deep_dive)) next.deep_dive = prev.deep_dive || [];
        if (!Array.isArray(item.key_points)) next.key_points = prev.key_points || [];
        if (JSON.stringify(prev) !== JSON.stringify(next)) {
          clone.sections[idx] = next;
          updated++;
        }
      } else {
        const next = {
          ...item,
          id: targetId,
          order: typeof item.order === "number" ? item.order : clone.sections.length + 1,
          key_points: Array.isArray(item.key_points) ? item.key_points : [],
          deep_dive: Array.isArray(item.deep_dive) ? item.deep_dive : []
        };
        delete next.section_id;
        clone.sections.push(next);
        added++;
      }
    });
    if (added) stats.push(`+${added} seção(ões) adicionada(s)`);
    if (updated) stats.push(`${updated} seção(ões) atualizada(s)`);
  }

  const applyDeepDiveUpsertOp = (op) => {
    const rawEntry = op?.entry ? { ...op.entry } : { ...op };
    delete rawEntry.section_id;
    const targetId = rawEntry.id || rawEntry.deep_dive_id;
    delete rawEntry.deep_dive_id;
    if (!targetId) return { added: 0, updated: 0 };
    rawEntry.id = targetId;

    let sec = op?.section_id ? clone.sections.find(s => s.id === op.section_id) : null;
    if (!sec) {
      sec = clone.sections.find(s => Array.isArray(s.deep_dive) && s.deep_dive.some(d => d.id === targetId));
    }
    if (!sec) return { added: 0, updated: 0 };

    sec.deep_dive = sec.deep_dive || [];
    const idx = sec.deep_dive.findIndex(d => d.id === targetId);
    if (idx >= 0) {
      const prev = sec.deep_dive[idx];
      const next = { ...prev, ...rawEntry, id: targetId };
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        sec.deep_dive[idx] = next;
        return { added: 0, updated: 1 };
      }
      return { added: 0, updated: 0 };
    }
    sec.deep_dive.push({
      id: targetId,
      title: rawEntry.title || "Tópico",
      content: rawEntry.content || ""
    });
    return { added: 1, updated: 0 };
  };

  if (Array.isArray(ops.sections_deep_dive_append) && ops.sections_deep_dive_append.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_deep_dive_append.forEach(op => {
      const res = applyDeepDiveUpsertOp(op);
      added += res.added;
      updated += res.updated;
    });
    if (added) stats.push(`+${added} aprofundamento(s) em Seções`);
    if (updated) stats.push(`${updated} aprofundamento(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_deep_dive_upsert) && ops.sections_deep_dive_upsert.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_deep_dive_upsert.forEach(op => {
      const res = applyDeepDiveUpsertOp(op);
      added += res.added;
      updated += res.updated;
    });
    if (added) stats.push(`+${added} aprofundamento(s) adicionado(s)`);
    if (updated) stats.push(`${updated} aprofundamento(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_deep_dive_delete) && ops.sections_deep_dive_delete.length) {
    clone.sections = clone.sections || [];
    let removed = 0;
    ops.sections_deep_dive_delete.forEach(op => {
      const targetId = typeof op === "string" ? op : (op?.id || op?.deep_dive_id);
      if (!targetId) return;
      const targetSecs = op?.section_id
        ? clone.sections.filter(s => s.id === op.section_id)
        : clone.sections;
      targetSecs.forEach(sec => {
        if (!Array.isArray(sec.deep_dive)) return;
        const before = sec.deep_dive.length;
        sec.deep_dive = sec.deep_dive.filter(d => d.id !== targetId);
        removed += (before - sec.deep_dive.length);
      });
    });
    if (removed) stats.push(`-${removed} aprofundamento(s) removido(s)`);
  }

  if (Array.isArray(ops.technical_vault_upsert) && ops.technical_vault_upsert.length) {
    clone.technical_vault = clone.technical_vault || [];
    let added = 0, updated = 0;
    ops.technical_vault_upsert.forEach(item => {
      const idx = clone.technical_vault.findIndex(v => v.id === item.id);
      if (idx >= 0) { clone.technical_vault[idx] = { ...clone.technical_vault[idx], ...item }; updated++; }
      else { clone.technical_vault.push(item); added++; }
    });
    if (added) stats.push(`+${added} item(ns) no Cofre Técnico`);
    if (updated) stats.push(`${updated} item(ns) técnico(s) atualizado(s)`);
  }

  if (Array.isArray(ops.technical_vault_proof_upsert) && ops.technical_vault_proof_upsert.length) {
    clone.technical_vault = clone.technical_vault || [];
    let added = 0, updated = 0;
    ops.technical_vault_proof_upsert.forEach(entry => {
      const targetId = entry?.vault_id || entry?.id;
      const proofPayload = entry?.proof ?? (entry?.steps ? entry : null);
      if (!targetId || !proofPayload) return;
      const idx = clone.technical_vault.findIndex(v => v.id === targetId);
      if (idx < 0) return;
      const existing = clone.technical_vault[idx].proof;
      if (!existing) {
        clone.technical_vault[idx].proof = proofPayload;
        added++;
      } else if (JSON.stringify(existing) !== JSON.stringify(proofPayload)) {
        clone.technical_vault[idx].proof = proofPayload;
        updated++;
      }
    });
    if (added) stats.push(`+${added} prova(s) no Cofre Técnico`);
    if (updated) stats.push(`${updated} prova(s) atualizada(s)`);
  }

  if (Array.isArray(ops.qa_log_add) && ops.qa_log_add.length) {
    clone.qa_log = clone.qa_log || [];
    let added = 0;
    ops.qa_log_add.forEach(item => {
      if (!clone.qa_log.some(q => q.id === item.id)) {
        clone.qa_log.push(item);
        added++;
      }
    });
    if (added) stats.push(`+${added} dúvida(s) no Q&A`);
  }

  if (Array.isArray(ops.flashcards_upsert) && ops.flashcards_upsert.length) {
    clone.flashcards = clone.flashcards || [];
    let added = 0, updated = 0;
    ops.flashcards_upsert.forEach(item => {
      const idx = clone.flashcards.findIndex(f => f.id === item.id);
      if (idx >= 0) { clone.flashcards[idx] = { ...clone.flashcards[idx], ...item }; updated++; }
      else { clone.flashcards.push(item); added++; }
    });
    if (added) stats.push(`+${added} flashcard(s)`);
    if (updated) stats.push(`${updated} flashcard(s) atualizado(s)`);
  }

  if (ops.overview_append && typeof ops.overview_append === "object") {
    clone.overview = clone.overview || {};
    ["contributions", "assumptions", "limitations"].forEach(field => {
      const incoming = ops.overview_append[field];
      if (Array.isArray(incoming) && incoming.length) {
        clone.overview[field] = clone.overview[field] || [];
        let added = 0;
        incoming.forEach(str => {
          if (str && !clone.overview[field].includes(str)) {
            clone.overview[field].push(str);
            added++;
          }
        });
        if (added) {
          const labelMap = { contributions: "contribuição(ões)", assumptions: "premissa(s)", limitations: "limitação(ões)" };
          stats.push(`+${added} ${labelMap[field]}`);
        }
      }
    });
  }

  if (ops.overview_upsert && typeof ops.overview_upsert === "object") {
    clone.overview = clone.overview || {};
    if (typeof ops.overview_upsert.prerequisites_map_mermaid === "string" && ops.overview_upsert.prerequisites_map_mermaid.trim()) {
      const had = !!clone.overview.prerequisites_map_mermaid;
      clone.overview.prerequisites_map_mermaid = ops.overview_upsert.prerequisites_map_mermaid.trim();
      stats.push(had ? "Mapa de Pré-Requisitos atualizado" : "+Mapa de Pré-Requisitos adicionado");
    }
    if (typeof ops.overview_upsert.argument_map_mermaid === "string" && ops.overview_upsert.argument_map_mermaid.trim()) {
      const had = !!clone.overview.argument_map_mermaid;
      clone.overview.argument_map_mermaid = ops.overview_upsert.argument_map_mermaid.trim();
      stats.push(had ? "Mapa do Argumento atualizado" : "+Mapa do Argumento adicionado");
    }
  }

  if (typeof ops.prerequisites_map_mermaid === "string" && ops.prerequisites_map_mermaid.trim()) {
    clone.overview = clone.overview || {};
    const had = !!clone.overview.prerequisites_map_mermaid;
    clone.overview.prerequisites_map_mermaid = ops.prerequisites_map_mermaid.trim();
    stats.push(had ? "Mapa de Pré-Requisitos atualizado" : "+Mapa de Pré-Requisitos adicionado");
  }

  return { updatedPaper: clone, stats };
}

async function processImport() {
  const raw = document.getElementById("import-textarea").value.trim();
  clearImportError();
  if (!raw) {
    showImportError("Campo vazio", "Cole um JSON válido ou carregue um arquivo .json.", false);
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const maybeLatex = /\\[^"\\/bfnrtu]/.test(raw);
    showImportError(
      "Erro de sintaxe JSON",
      `${err.message}. ${maybeLatex ? "Detectamos barras invertidas simples (comum em LaTeX como \\Delta em vez de \\\\Delta). Use o botão abaixo para corrigir automaticamente." : "Verifique vírgulas, aspas ou chaves faltando."}`,
      maybeLatex
    );
    return;
  }

  if (!parsed || typeof parsed !== "object" || !parsed.type) {
    showImportError("Formato não reconhecido", 'O JSON precisa conter o campo "type" com valor "init", "patch" ou "backup".', false);
    return;
  }

  try {
    if (parsed.type === "init") {
      if (!parsed.paper_id) throw new Error('Campo "paper_id" é obrigatório em type: "init".');
      if (APP.activeTab === "pdf") APP.activeTab = "overview";
      const blankId = (APP.currentPaper?._isBlankProject && APP.currentPaper.paper_id !== parsed.paper_id)
        ? APP.currentPaper.paper_id
        : null;
      if (DB.available) {
        if (blankId) {
          try {
            const oldBoardId = `paper:${blankId}`;
            const newBoardId = `paper:${parsed.paper_id}`;
            const oldBoard = APP.boardMemory[oldBoardId] || await DB.getBoard(oldBoardId);
            if (oldBoard && ((oldBoard.nodes?.length) || (oldBoard.arrows?.length) || (oldBoard.strokes?.length))) {
              const migratedBoard = { ...oldBoard, board_id: newBoardId };
              APP.boardMemory[newBoardId] = migratedBoard;
              await DB.saveBoard(migratedBoard);
            }
            const oldKanban = APP.kanbanMemory[oldBoardId] || await DB.getKanban(oldBoardId);
            if (oldKanban && oldKanban.cards?.length) {
              const migratedKanban = { ...oldKanban, kanban_id: newBoardId };
              APP.kanbanMemory[newBoardId] = migratedKanban;
              await DB.saveKanban(migratedKanban);
            }
            await DB.deletePaper(blankId);
            await DB.deleteUserState(blankId);
          } catch (migErr) {
            console.warn("Aviso ao substituir projeto em branco:", migErr);
          }
        }
        await DB.savePaper(parsed);
        const existingState = await DB.getUserState(parsed.paper_id);
        if (!existingState) {
          await DB.saveUserState(defaultUserState(parsed.paper_id));
        }
        await loadPaperById(parsed.paper_id);
      } else {
        APP.currentPaper = parsed;
        APP.currentUserState = defaultUserState(parsed.paper_id);
        renderHeader();
        renderNavigation();
        renderActiveModule();
      }
      closeModal("import-modal");

      const initItems = [`"${parsed.meta?.title || parsed.paper_id}" importado`];
      if ((parsed.sections || []).length) initItems.push(`+${parsed.sections.length} seção(ões) estruturada(s)`);
      if ((parsed.glossary || []).length) initItems.push(`+${parsed.glossary.length} termo(s) no Glossário`);
      if ((parsed.technical_vault || []).length) initItems.push(`+${parsed.technical_vault.length} item(ns) no Cofre Técnico`);
      if ((parsed.flashcards || []).length) initItems.push(`+${parsed.flashcards.length} flashcard(s) de revisão`);
      showToastSequence(initItems, "success");
    }
    else if (parsed.type === "patch") {
      if (!parsed.paper_id) throw new Error('Campo "paper_id" é obrigatório em type: "patch".');
      let target = DB.available ? await DB.getPaper(parsed.paper_id) : (APP.currentPaper?.paper_id === parsed.paper_id ? APP.currentPaper : null);
      if (!target) {
        throw new Error(`Documento com paper_id "${parsed.paper_id}" não encontrado na biblioteca local. Carregue o documento inicial (ou o Tutorial) primeiro.`);
      }
      const { updatedPaper, stats } = applyPatchToPaper(target, parsed);
      if (DB.available) {
        await DB.savePaper(updatedPaper);
        await loadPaperById(updatedPaper.paper_id);
      } else {
        APP.currentPaper = updatedPaper;
        renderHeader();
        renderNavigation();
        renderActiveModule();
      }
      closeModal("import-modal");

      if (stats.length) {
        showToastSequence([...stats, "Notas pessoais preservadas"], "success");
      } else {
        showToast("Patch processado: todos os itens já estavam presentes (merge idempotente).", "info");
      }
    }
    else if (parsed.type === "backup") {
      const restoredItems = await restoreBackupPayload(parsed, { closeImportModal: true });
      showToastSequence(restoredItems, "success");
    }
    else {
      throw new Error(`Tipo "${parsed.type}" não suportado. Use "init", "patch" ou "backup".`);
    }
  } catch (e) {
    showImportError("Falha ao importar", e.message, false);
  }
}

function showImportError(title, msg, showEscapeBtn) {
  document.getElementById("import-error-title").textContent = title;
  document.getElementById("import-error-msg").textContent = msg;
  document.getElementById("import-error-box").classList.remove("hidden");
  document.getElementById("import-escape-action").classList.toggle("hidden", !showEscapeBtn);
}

function clearImportError() {
  document.getElementById("import-error-box").classList.add("hidden");
}

function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    document.getElementById("import-textarea").value = ev.target.result;
    clearImportError();
  };
  reader.readAsText(file);
  e.target.value = "";
}

function fillTutorialPatch() {
  document.getElementById("import-textarea").value = JSON.stringify(TUTORIAL_PATCH, null, 2);
  clearImportError();
}

/* =========================================================================
   6. EXPORTAR BACKUP & BIBLIOTECA
========================================================================= */
async function restoreBackupPayload(parsed, options = {}) {
  const { closeImportModal = false } = options;
  if (!parsed || parsed.type !== "backup" || !parsed.paper_data || !parsed.paper_data.paper_id) {
    throw new Error('Backup inválido: faltando "paper_data.paper_id".');
  }
  const paperId = parsed.paper_data.paper_id;
  const boardId = `paper:${paperId}`;
  const restoredItems = [
    `Backup "${parsed.paper_data.meta?.title || paperId}" restaurado`,
    "Conteúdo do documento carregado",
    "Progresso e anotações locais restaurados"
  ];

  if (Array.isArray(parsed.board_assets) && parsed.board_assets.length) {
    for (const asset of parsed.board_assets) {
      if (!asset?.asset_id || !asset?.data_url) continue;
      BoardEditor.assetCache.set(asset.asset_id, asset.data_url);
      if (DB.available) {
        await DB.saveBoardAsset({
          asset_id: asset.asset_id,
          data_url: asset.data_url,
          mime: asset.mime || "image/png",
          created_at: asset.created_at || new Date().toISOString()
        });
      }
    }
  }

  if (parsed.board && typeof parsed.board === "object") {
    const boardRecord = {
      board_id: boardId,
      updated_at: parsed.board.updated_at || new Date().toISOString(),
      viewport: { panX: 120, panY: 80, zoom: 1, ...(parsed.board.viewport || {}) },
      nodes: Array.isArray(parsed.board.nodes) ? parsed.board.nodes : [],
      arrows: Array.isArray(parsed.board.arrows) ? parsed.board.arrows : [],
      strokes: Array.isArray(parsed.board.strokes) ? parsed.board.strokes : []
    };
    APP.boardMemory[boardId] = boardRecord;
    if (DB.available) {
      await DB.saveBoard(boardRecord);
    }
    if (boardRecord.nodes.length || boardRecord.arrows.length || boardRecord.strokes.length) {
      restoredItems.push("Lousa do documento restaurada");
    }
  }

  if (parsed.kanban && typeof parsed.kanban === "object") {
    const kanbanRecord = {
      kanban_id: boardId,
      updated_at: parsed.kanban.updated_at || new Date().toISOString(),
      labels: Array.isArray(parsed.kanban.labels) ? parsed.kanban.labels : [],
      lists: Array.isArray(parsed.kanban.lists) ? parsed.kanban.lists : [],
      cards: Array.isArray(parsed.kanban.cards) ? parsed.kanban.cards : []
    };
    APP.kanbanMemory[boardId] = kanbanRecord;
    if (DB.available) {
      await DB.saveKanban(kanbanRecord);
    }
    if (kanbanRecord.cards.length) {
      restoredItems.push("Quadro do documento restaurado");
    }
  }

  const pdfAnnList = Array.isArray(parsed.pdf_annotations)
    ? parsed.pdf_annotations
    : (parsed.pdf_annotations && typeof parsed.pdf_annotations === "object" ? [parsed.pdf_annotations] : []);
  let restoredPdfAnnCount = 0;
  const activePdfKey = PDFViewer.getPdfKey();
  for (const rec of pdfAnnList) {
    if (!rec?.pdf_key || !Array.isArray(rec.items)) continue;
    const normalizedRec = {
      pdf_key: rec.pdf_key,
      updatedAt: rec.updatedAt || new Date().toISOString(),
      items: rec.items
    };
    if (DB.available) {
      await DB.savePdfAnnotations(normalizedRec);
    }
    if (activePdfKey && rec.pdf_key === activePdfKey) {
      APP.currentPdfAnnotations = JSON.parse(JSON.stringify(rec.items));
      PDFViewer.refreshAllAnnotations();
    }
    if (rec.items.length) restoredPdfAnnCount += rec.items.length;
  }
  if (restoredPdfAnnCount > 0) {
    restoredItems.push(`${restoredPdfAnnCount} marcação(ões) do PDF restaurada(s)`);
  }

  if (APP.activeTab === "pdf") APP.activeTab = "overview";
  if (DB.available) {
    await DB.savePaper(parsed.paper_data);
    await DB.saveUserState(parsed.user_state || defaultUserState(paperId));
    await loadPaperById(paperId);
  } else {
    APP.currentPaper = parsed.paper_data;
    APP.currentUserState = parsed.user_state || defaultUserState(paperId);
    loadStopwatchFromCurrentContext();
    await BoardEditor.loadForCurrentContext();
    if (typeof KanbanBoard !== "undefined") await KanbanBoard.loadForCurrentContext();
    renderHeader();
    renderNavigation();
    renderActiveModule();
  }
  if (closeImportModal) closeModal("import-modal");
  return restoredItems;
}

async function buildPaperBackupPayload(targetPaper = null) {
  const paper = targetPaper || APP.currentPaper;
  if (!paper) return null;
  const paperId = paper.paper_id;
  const boardId = `paper:${paperId}`;
  const isCurrent = APP.currentPaper?.paper_id === paperId;
  if (isCurrent) syncStopwatchToUserState(false);

  let userState = isCurrent ? APP.currentUserState : null;
  if (!userState && DB.available) {
    try {
      userState = await DB.getUserState(paperId);
    } catch (err) {
      console.warn("Aviso ao ler user_state para backup:", err);
    }
  }

  const payload = {
    type: "backup",
    schema_version: "1.0",
    exported_at: new Date().toISOString(),
    paper_data: paper,
    user_state: userState || defaultUserState(paperId)
  };

  let boardRec = BoardEditor.board?.board_id === boardId
    ? BoardEditor.board
    : (APP.boardMemory[boardId] || null);
  if (!boardRec && DB.available) {
    try {
      boardRec = await DB.getBoard(boardId);
    } catch (err) {
      console.warn("Aviso ao ler lousa para backup:", err);
    }
  }

  const hasBoardContent = !!(boardRec && (
    (boardRec.nodes && boardRec.nodes.length) ||
    (boardRec.arrows && boardRec.arrows.length) ||
    (boardRec.strokes && boardRec.strokes.length)
  ));

  if (hasBoardContent) {
    payload.board = JSON.parse(JSON.stringify(boardRec));
  }

  const assetIdSet = new Set(
    (boardRec?.nodes || [])
      .filter(n => n.type === "image" && n.assetId)
      .map(n => n.assetId)
  );
  for (const sec of (paper.sections || [])) {
    for (const dd of (sec.deep_dive || [])) {
      const matches = String(dd.content || "").matchAll(/pd-asset:\/\/([a-zA-Z0-9_-]+)/g);
      for (const m of matches) {
        if (m[1]) assetIdSet.add(m[1]);
      }
    }
  }
  const assetIds = [...assetIdSet];
  if (assetIds.length) {
    const boardAssets = [];
    for (const assetId of assetIds) {
      let assetRec = null;
      if (DB.available) {
        try {
          assetRec = await DB.getBoardAsset(assetId);
        } catch (err) {
          console.warn("Aviso ao ler imagem para backup:", err);
        }
      }
      const cachedUrl = BoardEditor.assetCache.get(assetId);
      if (assetRec?.data_url) {
        boardAssets.push(assetRec);
      } else if (cachedUrl) {
        boardAssets.push({
          asset_id: assetId,
          data_url: cachedUrl,
          mime: "image/png",
          created_at: new Date().toISOString()
        });
      }
    }
    if (boardAssets.length) payload.board_assets = boardAssets;
  }

  if (isCurrent) {
    const activePdfKey = PDFViewer.getPdfKey();
    if (activePdfKey && Array.isArray(APP.currentPdfAnnotations) && APP.currentPdfAnnotations.length) {
      payload.pdf_annotations = [
        {
          pdf_key: activePdfKey,
          updatedAt: new Date().toISOString(),
          items: JSON.parse(JSON.stringify(APP.currentPdfAnnotations))
        }
      ];
    }
  }

  let kanbanRec = (typeof KanbanBoard !== "undefined" && KanbanBoard.kanban?.kanban_id === boardId)
    ? KanbanBoard.kanban
    : (APP.kanbanMemory[boardId] || null);
  if (!kanbanRec && DB.available) {
    try {
      kanbanRec = await DB.getKanban(boardId);
    } catch (err) {
      console.warn("Aviso ao ler quadro para backup:", err);
    }
  }
  const hasKanbanContent = !!(kanbanRec && (
    (kanbanRec.cards && kanbanRec.cards.length) ||
    (kanbanRec.lists && kanbanRec.lists.length && (
      kanbanRec.lists.length !== 4 ||
      kanbanRec.lists.some((l, idx) => l.title !== ["A Fazer", "Estudando", "Revisar", "Concluído"][idx])
    ))
  ));
  if (hasKanbanContent) {
    payload.kanban = JSON.parse(JSON.stringify(kanbanRec));
  }

  const extras = ["documento", "seu progresso"];
  if (hasBoardContent) extras.push("lousa");
  if (hasKanbanContent) extras.push("quadro");
  if (payload.pdf_annotations?.length) extras.push("marcações do PDF");
  return { payload, extras };
}

function buildPaperJsonFilename(paper) {
  const rawTitle = (paper?.meta?.title || paper?.paper_id || "paperdash-backup").trim();
  const safe = rawTitle
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " - ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 120)
    .trim();
  const base = safe || (paper?.paper_id || "paperdash-backup");
  return /\.json$/i.test(base) ? base : `${base}.json`;
}

async function exportCurrentBackup() {
  if (!APP.currentPaper) {
    showToast("Nenhum documento aberto para exportar backup.", "info");
    return;
  }
  const result = await buildPaperBackupPayload(APP.currentPaper);
  if (!result) return;
  const { payload, extras } = result;

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = buildPaperJsonFilename(APP.currentPaper);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  showToast(`Backup .json exportado (${extras.join(", ")}).`, "success");
}

async function createBlankProject() {
  const paperId = `projeto-${Date.now().toString(36)}`;
  const blankPaper = {
    schema_version: "1.0",
    type: "init",
    _isBlankProject: true,
    paper_id: paperId,
    meta: {
      title: "Novo Projeto",
      authors: [],
      year: new Date().getFullYear(),
      venue: "Projeto em branco",
      tags: [],
      has_code: false,
      has_dataset: false,
      reproducibility: { notes: "" }
    },
    overview: {
      tldr: "",
      problem: "",
      core_idea: "",
      contributions: [],
      assumptions: [],
      limitations: []
    },
    glossary: [],
    sections: [],
    technical_vault: [],
    results: {
      setup: "",
      comparisons: [],
      critical_takeaway: ""
    },
    flashcards: [],
    qa_log: []
  };

  const userState = defaultUserState(paperId);
  if (DB.available) {
    try {
      await DB.savePaper(blankPaper);
      await DB.saveUserState(userState);
    } catch (err) {
      console.warn("Erro ao salvar projeto em branco:", err);
    }
  }

  APP.pdfSplitOpen = false;
  if (APP.activeTab === "pdf") {
    APP.activeTab = APP.lastStudyTab || "overview";
  }
  await loadPaperById(paperId);
  showToast("Novo projeto em branco criado. Dê duplo clique no título para renomear.", "success");
}

async function openLibraryModal() {
  const papers = DB.available ? await DB.getAllPapers() : (APP.currentPaper ? [APP.currentPaper] : []);
  const container = document.getElementById("library-list");

  if (!papers.length) {
    container.innerHTML = `
      <div class="text-center py-10 space-y-2">
        <div class="text-sm font-semibold text-slate-700 dark:text-slate-200">Sua biblioteca está vazia</div>
        <p class="text-xs text-slate-500 dark:text-slate-400">Importe um JSON gerado pela sua IA ou abra o Tutorial para conhecer a interface.</p>
      </div>
    `;
  } else {
    const itemsHtml = await Promise.all(papers.map(async p => {
      const st = DB.available ? await DB.getUserState(p.paper_id) : APP.currentUserState;
      const totalSec = (p.sections || []).length;
      const doneSec = totalSec ? (p.sections || []).filter(s => st?.section_status?.[s.id] === "understood").length : 0;
      const pct = totalSec ? Math.round((doneSec / totalSec) * 100) : 0;
      const isCurrent = APP.currentPaper && APP.currentPaper.paper_id === p.paper_id;

      return `
        <div class="p-4 rounded-xl border ${isCurrent ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/20' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2">
              ${isCurrent ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-600 text-white">ABERTO</span>' : ''}
              <h3 class="text-sm font-bold text-slate-900 dark:text-white truncate">${escapeHtml(p.meta?.title || p.paper_id)}</h3>
            </div>
            <div class="text-xs text-slate-500 dark:text-slate-400">
              ${escapeHtml((p.meta?.authors || []).join(", "))} • ${escapeHtml(p.meta?.year || "")} • Progresso: <strong class="text-slate-700 dark:text-slate-200">${pct}%</strong>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${!isCurrent ? `<button onclick="selectPaperFromLibrary('${escapeHtml(p.paper_id)}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Abrir</button>` : ''}
            <button onclick="confirmDeletePaper('${escapeHtml(p.paper_id)}', '${escapeHtml((p.meta?.title || p.paper_id).replace(/'/g, ""))}')" class="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition" title="Excluir documento">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        </div>
      `;
    }));
    container.innerHTML = itemsHtml.join("");
  }

  openModal("library-modal");
}

async function selectPaperFromLibrary(paperId) {
  if (APP.activeTab === "pdf") APP.activeTab = "overview";
  await loadPaperById(paperId);
  closeModal("library-modal");
}

function setEmptyWorkspace() {
  APP.currentPaper = null;
  APP.currentUserState = null;
  localStorage.removeItem("paperdash-last-paper");
  BoardEditor.loadForCurrentContext();
  if (typeof KanbanBoard !== "undefined") KanbanBoard.loadForCurrentContext();
  renderHeader();
  renderNavigation();
  renderActiveModule();
}

function confirmDeletePaper(paperId, title) {
  document.getElementById("confirm-modal-text").textContent = `Tem certeza que deseja excluir "${title}" e todas as suas anotações locais deste dispositivo?`;
  const btn = document.getElementById("confirm-modal-btn");
  btn.onclick = async () => {
    delete APP.kanbanMemory[`paper:${paperId}`];
    if (DB.available) {
      await DB.deletePaper(paperId);
      await DB.deleteUserState(paperId);
      try { await DB.deleteKanban(`paper:${paperId}`); } catch (e) { console.warn(e); }
      closeModal("confirm-modal");
      const remaining = await DB.getAllPapers();
      if (remaining.length) {
        await loadPaperById(remaining[0].paper_id);
      } else {
        setEmptyWorkspace();
        showToast("Biblioteca vazia. Importe um JSON ou clique em Tutorial.", "info");
      }
    } else {
      closeModal("confirm-modal");
      setEmptyWorkspace();
    }
    openLibraryModal();
  };
  openModal("confirm-modal");
}

/* =========================================================================
   7. RENDERIZAÇÃO DA INTERFACE (CABEÇALHO, NAVEGAÇÃO, ESTADO VAZIO & 6 MÓDULOS)
========================================================================= */
function getNavTabOrder() {
  const defaultIds = MODULES.map(m => m.id);
  const validIds = new Set(defaultIds);
  try {
    const raw = localStorage.getItem("paperdash-nav-tab-order");
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return defaultIds;
    const seen = new Set();
    const clean = [];
    for (const id of parsed) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        clean.push(id);
      }
    }
    for (const id of defaultIds) {
      if (!seen.has(id)) clean.push(id);
    }
    return clean;
  } catch (e) {
    return defaultIds;
  }
}

function saveNavTabOrder(orderIds) {
  try {
    localStorage.setItem("paperdash-nav-tab-order", JSON.stringify(orderIds));
  } catch (e) { }
}

function getOrderedModules() {
  const order = getNavTabOrder();
  const byId = new Map(MODULES.map(m => [m.id, m]));
  return order.map(id => byId.get(id)).filter(Boolean);
}

function getHiddenNavTabs() {
  try {
    const raw = localStorage.getItem("paperdash-hidden-nav-tabs");
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set(MODULES.map(m => m.id));
    return parsed.filter(id => validIds.has(id));
  } catch (e) {
    return [];
  }
}

function isNavTabHidden(tabId) {
  return getHiddenNavTabs().includes(tabId);
}

function focusOnlyNavTab(targetId) {
  if (!MODULES.some(m => m.id === targetId)) return;
  const hidden = MODULES.filter(m => m.id !== targetId).map(m => m.id);
  try {
    localStorage.setItem("paperdash-hidden-nav-tabs", JSON.stringify(hidden));
  } catch (e) { }
  if (targetId !== "pdf") APP.lastStudyTab = targetId;
  if (APP.activeTab !== targetId) {
    switchTab(targetId);
  } else {
    renderNavigation();
  }
  renderAppSettingsOptions();
  const label = MODULES.find(m => m.id === targetId)?.label || targetId;
  showToast(`Exibindo apenas: ${label}.`, "info");
}

function showAllNavTabs() {
  try {
    localStorage.setItem("paperdash-hidden-nav-tabs", "[]");
  } catch (e) { }
  renderNavigation();
  renderAppSettingsOptions();
  showToast("Todos os menus laterais ativados.", "info");
}

function toggleHiddenNavTab(tabId) {
  const hidden = new Set(getHiddenNavTabs());
  if (hidden.has(tabId)) {
    hidden.delete(tabId);
  } else {
    const remainingVisible = MODULES.filter(m => m.id !== tabId && !hidden.has(m.id));
    if (!remainingVisible.length) {
      showToast("Mantenha pelo menos um ícone visível na barra lateral.", "info");
      return;
    }
    hidden.add(tabId);
  }
  try {
    localStorage.setItem("paperdash-hidden-nav-tabs", JSON.stringify(Array.from(hidden)));
  } catch (e) { }

  const orderedModules = getOrderedModules();
  const visibleModules = orderedModules.filter(m => !hidden.has(m.id));
  if (hidden.has(APP.lastStudyTab)) {
    const fallbackStudy = visibleModules.find(m => m.id !== "pdf") || visibleModules[0];
    if (fallbackStudy) APP.lastStudyTab = fallbackStudy.id;
  }
  if (hidden.has(APP.activeTab) && visibleModules.length) {
    switchTab(visibleModules[0].id);
  } else {
    renderNavigation();
  }
  renderAppSettingsOptions();
}

function renderNavigation() {
  const desktop = document.getElementById("desktop-nav");
  const mobile = document.getElementById("mobile-nav");
  const hasPaper = !!APP.currentPaper;
  const visibleModules = getOrderedModules().filter(m => !isNavTabHidden(m.id));

  desktop.innerHTML = visibleModules.map(m => {
    const enabled = hasPaper || m.id === "pdf" || m.id === "board" || m.id === "kanban";
    const active = enabled && APP.activeTab === m.id;
    return `
      <button data-nav-tab-id="${m.id}" onclick="switchTab('${m.id}')" title="${m.label} (arraste para reordenar)" aria-label="${m.label}" style="touch-action:none;" class="relative w-full flex items-center py-2 rounded-xl text-sm font-medium transition-colors duration-200 select-none ${active ? 'text-violet-700 dark:text-violet-300 font-semibold' : enabled ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60' : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/60 dark:hover:bg-slate-800/40'}">
        <span class="nav-icon-3d" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="sidebar-label truncate">${m.label}</span>
      </button>
    `;
  }).join("");

  if (mobile) {
    mobile.style.gridTemplateColumns = `repeat(${Math.max(1, visibleModules.length)}, minmax(0, 1fr))`;
  }

  mobile.innerHTML = visibleModules.map(m => {
    const enabled = hasPaper || m.id === "pdf" || m.id === "board" || m.id === "kanban";
    const active = enabled && APP.activeTab === m.id;
    return `
      <button onclick="switchTab('${m.id}')" class="flex flex-col items-center justify-center py-1 rounded-lg transition-all duration-200 ${active ? 'text-brand-600 dark:text-brand-400 font-semibold' : enabled ? 'text-slate-500 dark:text-slate-400' : 'text-slate-400 dark:text-slate-600'}">
        <span class="nav-icon-3d mb-0.5 !w-7 !h-7" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="text-[10px] leading-tight truncate max-w-full">${m.short}</span>
      </button>
    `;
  }).join("");
}

function setProgressVisuals(leadPct, darkPct, displayPct, understood, total) {
  const leadEl = document.getElementById("reading-progress-lead");
  const barEl = document.getElementById("reading-progress-bar");
  const textEl = document.getElementById("reading-progress-text");
  if (leadEl) leadEl.style.width = `${leadPct.toFixed(2)}%`;
  if (barEl) barEl.style.width = `${darkPct.toFixed(2)}%`;
  if (textEl) textEl.textContent = `${Math.round(displayPct)}% (${understood}/${total})`;

  const secLead = document.getElementById("sections-progress-lead");
  const secBar = document.getElementById("sections-progress-bar");
  const secText = document.getElementById("sections-progress-text");
  if (secLead) secLead.style.width = `${leadPct.toFixed(2)}%`;
  if (secBar) secBar.style.width = `${darkPct.toFixed(2)}%`;
  if (secText) secText.textContent = `${Math.round(displayPct)}% (${understood}/${total})`;
}

function animateReadingProgress(paperId, targetPct, understood, total) {
  const anim = APP.progressAnim;
  const isNewPaper = anim.paperId !== paperId;
  anim.understood = understood;
  anim.total = total;

  if (isNewPaper) {
    if (anim.rafId) cancelAnimationFrame(anim.rafId);
    anim.rafId = null;
    anim.paperId = paperId;
    anim.currentPct = 0;
    anim.leadPct = 0;
    anim.targetPct = 0;
    setProgressVisuals(0, 0, 0, anim.understood, anim.total);
  }

  if (!isNewPaper && anim.targetPct === targetPct) {
    if (!anim.rafId) {
      setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    }
    return;
  }

  if (anim.rafId) cancelAnimationFrame(anim.rafId);
  anim.targetPct = targetPct;

  const startDark = anim.currentPct;
  const startLead = anim.leadPct;
  const startText = anim.currentPct;

  if (startDark === targetPct && startLead === targetPct) {
    anim.rafId = null;
    setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    return;
  }

  const durationMs = 1000;
  const startTime = performance.now();
  const increasing = targetPct >= startDark;
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOutCubic = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  const step = (now) => {
    const elapsed = now - startTime;
    const t = Math.min(1, Math.max(0, elapsed / durationMs));

    const fastProgress = easeOutCubic(Math.min(1, t / 0.55));
    const delayedT = Math.max(0, Math.min(1, (t - 0.14) / 0.86));
    const followProgress = easeInOutCubic(delayedT);
    const textProgress = easeInOutCubic(t);

    const nextLead = increasing
      ? startLead + (targetPct - startLead) * fastProgress
      : startLead + (targetPct - startLead) * followProgress;

    const nextDark = increasing
      ? startDark + (targetPct - startDark) * followProgress
      : startDark + (targetPct - startDark) * fastProgress;

    const nextText = startText + (targetPct - startText) * textProgress;

    anim.leadPct = nextLead;
    anim.currentPct = nextDark;
    setProgressVisuals(nextLead, nextDark, nextText, anim.understood, anim.total);

    if (t < 1) {
      anim.rafId = requestAnimationFrame(step);
    } else {
      anim.rafId = null;
      anim.leadPct = targetPct;
      anim.currentPct = targetPct;
      setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    }
  };

  anim.rafId = requestAnimationFrame(step);
}

function getHeaderMetaDisplayText(p) {
  if (!p) return "Espaço vazio — importe um JSON ou clique em Tutorial";
  if (typeof p.meta?.subtitle === "string" && p.meta.subtitle.trim()) {
    return p.meta.subtitle.trim();
  }
  const authors = (p.meta?.authors || []).join(", ");
  const venueYear = [p.meta?.venue, p.meta?.year].filter(Boolean).join(" • ");
  return [authors, venueYear].filter(Boolean).join(" — ");
}

function renderHeader() {
  const p = APP.currentPaper;
  const backupBtn = document.getElementById("backup-btn");
  const titleEl = document.getElementById("header-paper-title");
  const titleInput = document.getElementById("header-paper-title-input");
  const metaEl = document.getElementById("header-paper-meta");
  const metaInput = document.getElementById("header-paper-meta-input");
  if (titleInput && !titleInput.classList.contains("hidden")) {
    titleInput.classList.add("hidden");
  }
  if (titleEl) titleEl.classList.remove("hidden");
  if (metaInput && !metaInput.classList.contains("hidden")) {
    metaInput.classList.add("hidden");
  }
  if (metaEl) metaEl.classList.remove("hidden");

  if (!p) {
    if (titleEl) {
      titleEl.textContent = "PaperDash";
      titleEl.removeAttribute("title");
      titleEl.style.cursor = "";
    }
    if (metaEl) {
      metaEl.textContent = "Espaço vazio — importe um JSON ou clique em Tutorial";
      metaEl.removeAttribute("title");
      metaEl.style.cursor = "";
    }
    if (APP.progressAnim.rafId) cancelAnimationFrame(APP.progressAnim.rafId);
    APP.progressAnim = { rafId: null, paperId: null, currentPct: 0, leadPct: 0, targetPct: 0, understood: 0, total: 0 };
    setProgressVisuals(0, 0, 0, 0, 0);
    if (backupBtn) backupBtn.classList.add("opacity-50");
    return;
  }

  if (backupBtn) backupBtn.classList.remove("opacity-50");
  if (titleEl) {
    titleEl.textContent = p.meta?.title || p.paper_id;
    titleEl.title = "Duplo clique para editar o título";
    titleEl.style.cursor = "text";
  }
  if (metaEl) {
    metaEl.textContent = getHeaderMetaDisplayText(p);
    metaEl.title = "Duplo clique para editar o subtítulo";
    metaEl.style.cursor = "text";
  }

  const sections = p.sections || [];
  const st = APP.currentUserState?.section_status || {};
  const understood = sections.filter(s => st[s.id] === "understood").length;
  const pct = sections.length ? Math.round((understood / sections.length) * 100) : 0;
  animateReadingProgress(p.paper_id, pct, understood, sections.length);
}

let _headerTitleEditGuard = false;

function beginHeaderTitleEdit() {
  if (!APP.currentPaper) return;
  const titleEl = document.getElementById("header-paper-title");
  const inputEl = document.getElementById("header-paper-title-input");
  if (!titleEl || !inputEl) return;
  _headerTitleEditGuard = false;
  inputEl.value = APP.currentPaper.meta?.title || APP.currentPaper.paper_id || "";
  titleEl.classList.add("hidden");
  inputEl.classList.remove("hidden");
  inputEl.focus();
  inputEl.select();
}

function finishHeaderTitleEdit(restoreOnly = false) {
  const titleEl = document.getElementById("header-paper-title");
  const inputEl = document.getElementById("header-paper-title-input");
  if (!titleEl || !inputEl) return;
  inputEl.classList.add("hidden");
  titleEl.classList.remove("hidden");
  if (restoreOnly && APP.currentPaper) {
    titleEl.textContent = APP.currentPaper.meta?.title || APP.currentPaper.paper_id;
  }
}

function onHeaderTitleKeyDown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    _headerTitleEditGuard = true;
    commitHeaderTitleEdit();
  } else if (e.key === "Escape") {
    e.preventDefault();
    _headerTitleEditGuard = true;
    finishHeaderTitleEdit(true);
  }
}

function onHeaderTitleBlur() {
  if (_headerTitleEditGuard) {
    _headerTitleEditGuard = false;
    return;
  }
  commitHeaderTitleEdit();
}

async function commitHeaderTitleEdit() {
  const p = APP.currentPaper;
  const inputEl = document.getElementById("header-paper-title-input");
  if (!p || !inputEl || inputEl.classList.contains("hidden")) {
    finishHeaderTitleEdit(true);
    return;
  }
  const newTitle = inputEl.value.trim();
  const prevTitle = p.meta?.title || p.paper_id;
  if (!newTitle) {
    finishHeaderTitleEdit(true);
    showToast("O título não pode ficar vazio.", "error");
    return;
  }
  if (newTitle === prevTitle) {
    finishHeaderTitleEdit(true);
    return;
  }
  if (!p.meta || typeof p.meta !== "object") p.meta = {};
  p.meta.title = newTitle;
  finishHeaderTitleEdit(false);
  document.getElementById("header-paper-title").textContent = newTitle;
  if (DB.available) {
    try {
      await DB.savePaper(p);
    } catch (err) {
      console.warn("Erro ao salvar título no IndexedDB:", err);
      showToast("Título atualizado em memória (erro ao gravar no IndexedDB).", "info");
      return;
    }
  }
  showToast("Título atualizado.", "success");
}

let _headerMetaEditGuard = false;

function beginHeaderMetaEdit() {
  if (!APP.currentPaper) return;
  const metaEl = document.getElementById("header-paper-meta");
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!metaEl || !inputEl) return;
  _headerMetaEditGuard = false;
  inputEl.value = getHeaderMetaDisplayText(APP.currentPaper);
  metaEl.classList.add("hidden");
  inputEl.classList.remove("hidden");
  inputEl.focus();
  inputEl.select();
}

function finishHeaderMetaEdit(restoreOnly = false) {
  const metaEl = document.getElementById("header-paper-meta");
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!metaEl || !inputEl) return;
  inputEl.classList.add("hidden");
  metaEl.classList.remove("hidden");
  if (restoreOnly && APP.currentPaper) {
    metaEl.textContent = getHeaderMetaDisplayText(APP.currentPaper);
  }
}

function onHeaderMetaKeyDown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    _headerMetaEditGuard = true;
    commitHeaderMetaEdit();
  } else if (e.key === "Escape") {
    e.preventDefault();
    _headerMetaEditGuard = true;
    finishHeaderMetaEdit(true);
  }
}

function onHeaderMetaBlur() {
  if (_headerMetaEditGuard) {
    _headerMetaEditGuard = false;
    return;
  }
  commitHeaderMetaEdit();
}

async function commitHeaderMetaEdit() {
  const p = APP.currentPaper;
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!p || !inputEl || inputEl.classList.contains("hidden")) {
    finishHeaderMetaEdit(true);
    return;
  }
  const newSubtitle = inputEl.value.trim();
  const prevSubtitle = getHeaderMetaDisplayText(p);
  if (!newSubtitle) {
    finishHeaderMetaEdit(true);
    showToast("O subtítulo não pode ficar vazio.", "error");
    return;
  }
  if (newSubtitle === prevSubtitle) {
    finishHeaderMetaEdit(true);
    return;
  }
  if (!p.meta || typeof p.meta !== "object") p.meta = {};
  p.meta.subtitle = newSubtitle;
  finishHeaderMetaEdit(false);
  document.getElementById("header-paper-meta").textContent = newSubtitle;
  if (DB.available) {
    try {
      await DB.savePaper(p);
    } catch (err) {
      console.warn("Erro ao salvar subtítulo no IndexedDB:", err);
      showToast("Subtítulo atualizado em memória (erro ao gravar no IndexedDB).", "info");
      return;
    }
  }
  showToast("Subtítulo atualizado.", "success");
}

function triggerTabEnterAnim(el) {
  if (!el) return;
  el.classList.remove("tab-panel-leave", "tab-panel-enter");
  void el.offsetWidth;
  el.classList.add("tab-panel-enter");
  clearTimeout(el._tabEnterTimer);
  el._tabEnterTimer = setTimeout(() => el.classList.remove("tab-panel-enter"), 380);
}

let _navDragState = null;
let _navPressTimer = null;
let _navDragSuppressClickUntil = 0;

function cancelNavPendingPress() {
  if (_navPressTimer) {
    clearTimeout(_navPressTimer);
    _navPressTimer = null;
  }
}

function setNavGhostPos(st, clientX, clientY) {
  if (!st?.ghostEl) return;
  const x = clientX - st.offsetX;
  const y = clientY - st.offsetY;
  st.ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function activateNavDrag(st, clientX, clientY) {
  cancelNavPendingPress();
  if (!st || st.active) return;
  st.active = true;

  const ghost = st.sourceEl.cloneNode(true);
  ghost.removeAttribute("onclick");
  ghost.classList.add("nav-drag-ghost");
  const sidebar = document.getElementById("desktop-sidebar");
  if (sidebar?.dataset.collapsed === "true") {
    ghost.dataset.collapsed = "true";
  }
  ghost.style.width = `${st.width}px`;
  ghost.style.height = `${st.height}px`;
  document.body.appendChild(ghost);
  st.ghostEl = ghost;
  setNavGhostPos(st, clientX, clientY);

  const placeholder = document.createElement("div");
  placeholder.className = "nav-drop-placeholder";
  placeholder.style.height = `${Math.max(32, st.height)}px`;
  st.placeholderEl = placeholder;

  st.sourceEl.classList.add("is-nav-dragging");
  st.sourceEl.parentNode.insertBefore(placeholder, st.sourceEl.nextSibling);
  document.body.classList.add("nav-dragging-active");

  const nav = document.getElementById("desktop-nav");
  try { nav?.setPointerCapture(st.pointerId); } catch (_) { }
}

function closeNavTabContextMenu() {
  document.getElementById("nav-tab-context-menu")?.remove();
}

function openNavTabContextMenu(tabId, clientX, clientY) {
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  menu.className = "fixed z-[70] min-w-[120px] p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left";
  btn.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/></svg><span>Ocultar</span>`;
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    toggleHiddenNavTab(tabId);
  });

  menu.appendChild(btn);
  document.body.appendChild(menu);

  const r = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - r.width - 8, clientX));
  const top = Math.max(8, Math.min(window.innerHeight - r.height - 8, clientY));
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function applyHeaderActionsOrder() {
  const bar = document.getElementById("header-actions-bar");
  if (!bar) return;
  let order = [];
  try {
    order = JSON.parse(localStorage.getItem("paperdash-header-actions-order") || "[]");
  } catch (e) { order = []; }
  if (!Array.isArray(order) || !order.length) return;
  const items = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]"));
  const map = new Map(items.map(el => [el.dataset.headerActionId, el]));
  order.forEach(id => {
    const el = map.get(id);
    if (el) {
      bar.appendChild(el);
      map.delete(id);
    }
  });
  map.forEach(el => bar.appendChild(el));
}

function initHeaderActionsDrag() {
  if (window._headerActionsDragBound) return;
  window._headerActionsDragBound = true;
  let state = null;
  let suppressClickUntil = 0;

  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest("#header-actions-bar")) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest("#music-player-popover")) return;
    const item = e.target.closest("#header-actions-bar > [data-header-action-id]");
    if (!item) return;
    const rect = item.getBoundingClientRect();
    state = {
      item,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      dragging: false,
      ghost: null,
      placeholder: null
    };
  });

  document.addEventListener("pointermove", (e) => {
    if (!state || e.pointerId !== state.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.dragging) {
      if (Math.hypot(dx, dy) < 6) return;
      state.dragging = true;
      const bar = document.getElementById("header-actions-bar");
      if (!bar) { state = null; return; }

      const ghost = state.item.cloneNode(true);
      ghost.removeAttribute("id");
      ghost.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      ghost.style.cssText = `position:fixed; left:${e.clientX - state.offsetX}px; top:${e.clientY - state.offsetY}px; width:${state.width}px; height:${state.height}px; z-index:90; pointer-events:none; opacity:0.9; transform:scale(1.06);`;
      document.body.appendChild(ghost);
      state.ghost = ghost;

      const ph = document.createElement("div");
      ph.className = "rounded-xl border-2 border-dashed border-brand-400/70 bg-brand-50/40 dark:bg-brand-950/30 shrink-0";
      ph.style.width = `${state.width}px`;
      ph.style.height = `${state.height}px`;
      state.placeholder = ph;

      state.item.style.display = "none";
      bar.insertBefore(ph, state.item.nextSibling);
    }

    if (state.ghost) {
      state.ghost.style.left = `${e.clientX - state.offsetX}px`;
      state.ghost.style.top = `${e.clientY - state.offsetY}px`;
    }

    const bar = document.getElementById("header-actions-bar");
    if (!bar || !state.placeholder) return;
    const siblings = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]")).filter(el => el !== state.item);
    let target = null;
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) {
        target = sib;
        break;
      }
    }
    if (target) bar.insertBefore(state.placeholder, target);
    else bar.appendChild(state.placeholder);
  });

  const finish = (e) => {
    if (!state || e.pointerId !== state.pointerId) return;
    const st = state;
    state = null;
    if (!st.dragging) return;
    suppressClickUntil = Date.now() + 300;
    const bar = document.getElementById("header-actions-bar");
    if (bar && st.placeholder && st.placeholder.isConnected) {
      bar.insertBefore(st.item, st.placeholder);
      st.placeholder.remove();
    }
    st.item.style.display = "";
    st.ghost?.remove();
    if (bar) {
      const order = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]")).map(el => el.dataset.headerActionId);
      try {
        localStorage.setItem("paperdash-header-actions-order", JSON.stringify(order));
      } catch (err) { }
    }
  };

  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
}

function initDesktopNavDrag() {
  if (window._desktopNavDragBound) return;
  window._desktopNavDragBound = true;

  document.addEventListener("contextmenu", (e) => {
    const btn = e.target.closest("#desktop-nav button[data-nav-tab-id]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    cancelNavPendingPress();
    openNavTabContextMenu(btn.dataset.navTabId, e.clientX, e.clientY);
  });

  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#nav-tab-context-menu")) {
      closeNavTabContextMenu();
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const btn = e.target.closest("#desktop-nav button[data-nav-tab-id]");
    if (!btn) return;
    cancelNavPendingPress();
    const rect = btn.getBoundingClientRect();
    const candidate = {
      id: btn.dataset.navTabId,
      sourceEl: btn,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      ghostEl: null,
      placeholderEl: null
    };
    _navDragState = candidate;
    _navPressTimer = setTimeout(() => {
      if (_navDragState && _navDragState.pointerId === e.pointerId && !_navDragState.active) {
        activateNavDrag(_navDragState, _navDragState.lastX, _navDragState.lastY);
      }
    }, 210);
  });

  document.addEventListener("pointermove", (e) => {
    const st = _navDragState;
    if (!st || e.pointerId !== st.pointerId) return;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (!st.active) {
      if (st.pointerType === "mouse") {
        if (dist < 6) return;
        activateNavDrag(st, e.clientX, e.clientY);
      } else if (dist > 12) {
        cancelNavPendingPress();
        _navDragState = null;
        return;
      } else {
        return;
      }
    }

    setNavGhostPos(st, e.clientX, e.clientY);

    const nav = document.getElementById("desktop-nav");
    if (!nav || !st.placeholderEl) return;
    const siblings = Array.from(nav.querySelectorAll("button[data-nav-tab-id]")).filter(el => el !== st.sourceEl);
    let insertBeforeEl = null;
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) {
        insertBeforeEl = sib;
        break;
      }
    }
    if (insertBeforeEl) {
      if (st.placeholderEl.nextSibling !== insertBeforeEl) {
        nav.insertBefore(st.placeholderEl, insertBeforeEl);
      }
    } else if (nav.lastElementChild !== st.placeholderEl) {
      nav.appendChild(st.placeholderEl);
    }
  });

  const finishNavDrag = (e, commit) => {
    cancelNavPendingPress();
    const st = _navDragState;
    if (!st || (e && e.pointerId !== st.pointerId)) return;
    _navDragState = null;
    if (!st.active) return;

    _navDragSuppressClickUntil = Date.now() + 260;
    const nav = document.getElementById("desktop-nav");
    let visibleOrder = null;
    if (commit && nav && st.placeholderEl && st.placeholderEl.parentNode === nav) {
      visibleOrder = [];
      for (const child of Array.from(nav.children)) {
        if (child === st.placeholderEl) {
          visibleOrder.push(st.id);
        } else if (child !== st.sourceEl && child.dataset?.navTabId) {
          visibleOrder.push(child.dataset.navTabId);
        }
      }
    }

    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.sourceEl?.classList.remove("is-nav-dragging");
    document.body.classList.remove("nav-dragging-active");
    try { nav?.releasePointerCapture(st.pointerId); } catch (_) { }

    if (visibleOrder && visibleOrder.length) {
      const fullOrder = getNavTabOrder();
      const visibleSet = new Set(visibleOrder);
      let vIdx = 0;
      const nextOrder = fullOrder.map(id => (visibleSet.has(id) ? visibleOrder[vIdx++] : id));
      saveNavTabOrder(nextOrder);
      renderNavigation();
      const settingsModal = document.getElementById("app-settings-modal");
      if (settingsModal && !settingsModal.classList.contains("hidden")) {
        renderAppSettingsOptions();
      }
    }
  };

  document.addEventListener("pointerup", (e) => finishNavDrag(e, true));
  document.addEventListener("pointercancel", (e) => finishNavDrag(e, false));
}

function switchTab(tabId) {
  if (Date.now() < _navDragSuppressClickUntil) return;
  if (isNavTabHidden(tabId)) {
    showToast("Esta aba está oculta nas Configurações.", "info");
    return;
  }
  if (tabId === APP.activeTab) return;
  const prevTab = APP.activeTab;
  if (!APP.tabScrollPositions) APP.tabScrollPositions = {};
  if (prevTab) APP.tabScrollPositions[prevTab] = window.scrollY || window.pageYOffset || 0;
  if (tabId !== "pdf") APP.lastStudyTab = tabId;
  APP.activeTab = tabId;
  hideGlossaryPopover();
  if (typeof clearSectionPendingSelection === "function") clearSectionPendingSelection();
  renderNavigation();

  const main = document.getElementById("main-content");
  const panel = document.getElementById("pdf-panel");
  const outgoing = prevTab === "pdf" ? panel : main;

  clearTimeout(APP._tabSwitchTimer);
  if (main) main.classList.remove("tab-panel-enter");
  if (panel) panel.classList.remove("tab-panel-enter");

  if (outgoing && !outgoing.classList.contains("hidden")) {
    outgoing.classList.add("tab-panel-leave");
  }

  APP._tabSwitchTimer = setTimeout(() => {
    if (main) main.classList.remove("tab-panel-leave");
    if (panel) panel.classList.remove("tab-panel-leave");
    renderActiveModule();
    const incoming = APP.activeTab === "pdf" ? panel : main;
    triggerTabEnterAnim(incoming);
    const savedY = (APP.tabScrollPositions && APP.tabScrollPositions[APP.activeTab]) || 0;
    if (savedY > 0) {
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: "auto" }));
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, 140);
}

function buildEmptyStateHTML() {
  return `
    <div class="min-h-[62vh] flex items-center justify-center">
      <div class="max-w-md w-full text-center p-8 rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 shadow-sm space-y-5">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center">
          <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
        </div>
        <div class="space-y-1.5">
          <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Nenhum documento carregado</h2>
          <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            A interface está vazia e pronta para uso. Importe um arquivo JSON, carregue um PDF ou abra o tutorial interativo para conhecer todos os módulos.
          </p>
        </div>
        <div class="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2.5 pt-1">
          <button onclick="openImportModal()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Importar JSON
          </button>
          <button onclick="loadTutorial()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
            Abrir Tutorial
          </button>
          <button onclick="switchTab('pdf')" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            Carregar PDF
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderActiveModule() {
  const main = document.getElementById("main-content");
  if (APP.activeTab === "pdf") {
    syncPdfLayout();
    return;
  }

  if (APP.activeTab === "board") {
    syncPdfLayout();
    BoardEditor.renderWorkspace();
    return;
  }

  if (APP.activeTab === "kanban") {
    syncPdfLayout();
    if (typeof KanbanBoard !== "undefined") KanbanBoard.renderWorkspace();
    return;
  }

  if (!APP.currentPaper) {
    main.innerHTML = buildEmptyStateHTML();
    syncPdfLayout();
    return;
  }

  switch (APP.activeTab) {
    case "overview": main.innerHTML = buildOverviewHTML(); postRenderOverview(); break;
    case "glossary": main.innerHTML = buildGlossaryHTML(); break;
    case "sections": main.innerHTML = buildSectionsHTML(); initTypingRiseMirrors(main); hydrateMarkdownAssets(main); applySectionHighlightsToDOM(main); break;
    case "vault": main.innerHTML = buildVaultHTML(); break;
    case "results": main.innerHTML = buildResultsHTML(); break;
    case "study": main.innerHTML = buildStudyHTML(); break;
  }
  initCustomSelects(main);
  syncPdfLayout();
}

function syncTypingRiseGeometry(el, force = false) {
  const st = el?._typingRiseState;
  if (!st || !el.isConnected) return;
  const { mirror, isSingle } = st;
  const w = el.clientWidth;
  const h = el.clientHeight;
  const l = el.clientLeft;
  const t = el.clientTop;
  const isDark = document.documentElement.classList.contains("dark") ? 1 : 0;
  const geomKey = `${w}:${h}:${l}:${t}:${isDark}:${mirror.style.fontSize ? 1 : 0}`;
  if (!force && st._lastGeomKey === geomKey) {
    if (mirror.scrollTop !== el.scrollTop) mirror.scrollTop = el.scrollTop;
    if (mirror.scrollLeft !== el.scrollLeft) mirror.scrollLeft = el.scrollLeft;
    return;
  }
  st._lastGeomKey = geomKey;
  const cs = window.getComputedStyle(el);
  mirror.style.left = `${l}px`;
  mirror.style.top = `${t}px`;
  mirror.style.width = `${w}px`;
  mirror.style.height = `${h}px`;
  mirror.style.paddingTop = cs.paddingTop;
  mirror.style.paddingRight = cs.paddingRight;
  mirror.style.paddingBottom = cs.paddingBottom;
  mirror.style.paddingLeft = cs.paddingLeft;
  mirror.style.fontFamily = cs.fontFamily;
  mirror.style.fontSize = cs.fontSize;
  mirror.style.fontWeight = cs.fontWeight;
  mirror.style.fontStyle = cs.fontStyle;
  mirror.style.letterSpacing = cs.letterSpacing;
  mirror.style.wordSpacing = cs.wordSpacing;
  mirror.style.textIndent = cs.textIndent;
  mirror.style.textTransform = cs.textTransform;
  mirror.style.fontVariantNumeric = cs.fontVariantNumeric;
  mirror.style.textAlign = cs.textAlign;
  mirror.style.tabSize = cs.tabSize;
  if (isSingle) {
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBot = parseFloat(cs.paddingBottom) || 0;
    const contentH = Math.max(1, h - padTop - padBot);
    mirror.style.display = "block";
    mirror.style.lineHeight = `${contentH}px`;
  } else {
    mirror.style.lineHeight = cs.lineHeight;
  }
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

const MD_MASK = {
  DOLLAR: 1 << 0,
  MATH: 1 << 1,
  H_HASH: 1 << 2,
  H_LINE: 1 << 3,
  Q_MARK: 1 << 4,
  Q_LINE: 1 << 5,
  LIST: 1 << 6,
  CODE: 1 << 7,
  DELIM: 1 << 8,
  BOLD: 1 << 9,
  ITALIC: 1 << 10,
  STRIKE: 1 << 11,
  LINK_TEXT: 1 << 12,
  LINK_URL: 1 << 13
};

function markPairedInlineSyntax(val, start, end, mask, token, bitFlag) {
  const tLen = token.length;
  let i = start;
  while (i < end) {
    if (mask[i] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) {
      i++;
      continue;
    }
    if (val.startsWith(token, i)) {
      if (tLen === 1 && val[i + 1] === token) {
        i += 2;
        continue;
      }
      if (val[i + tLen] === " " || val[i + tLen] === "\t" || i + tLen >= end) {
        i += tLen;
        continue;
      }
      let closeIdx = -1;
      for (let j = i + tLen; j <= end - tLen; j++) {
        if (mask[j] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) continue;
        if (val.startsWith(token, j)) {
          if (tLen === 1 && (val[j + 1] === token || val[j - 1] === token)) continue;
          if (val[j - 1] !== " " && val[j - 1] !== "\t") {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx !== -1) {
        for (let k = i; k < i + tLen; k++) mask[k] |= MD_MASK.DELIM;
        for (let k = i + tLen; k < closeIdx; k++) mask[k] |= bitFlag;
        for (let k = closeIdx; k < closeIdx + tLen; k++) mask[k] |= MD_MASK.DELIM;
        i = closeIdx + tLen;
        continue;
      }
    }
    i++;
  }
}

function computeBoardSyntaxMask(val, enableMarkdown = false) {
  const len = val.length;
  const mask = new Uint16Array(len);
  if (!len) return mask;

  // 1. Blocos de código cercados (``` ou ~~~) quando Markdown estiver ativo
  if (enableMarkdown) {
    let lineStart = 0;
    let openFence = null;
    while (lineStart < len) {
      let lineEnd = val.indexOf("\n", lineStart);
      if (lineEnd === -1) lineEnd = len;
      const line = val.slice(lineStart, lineEnd);

      if (!openFence) {
        const fm = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fm && !(fm[1][0] === "`" && line.slice(fm[0].length).includes("`"))) {
          openFence = { char: fm[1][0], len: fm[1].length };
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
        }
      } else {
        const closeRe = new RegExp(`^ {0,3}${openFence.char}{${openFence.len},}\\s*$`);
        if (closeRe.test(line)) {
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          openFence = null;
        } else {
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.CODE;
        }
      }
      lineStart = lineEnd + 1;
    }

    // 2. Código inline (`...`) fora de blocos cercados
    let i = 0;
    while (i < len) {
      if (mask[i] & MD_MASK.CODE) { i++; continue; }
      if (val[i] === "`") {
        let tickLen = 1;
        while (val[i + tickLen] === "`") tickLen++;
        let closeIdx = -1;
        for (let j = i + tickLen; j <= len - tickLen; j++) {
          if (val[j] === "\n") break;
          if (mask[j] & MD_MASK.CODE) break;
          if (val[j] === "`") {
            let cLen = 1;
            while (val[j + cLen] === "`") cLen++;
            if (cLen === tickLen) { closeIdx = j; break; }
            j += cLen - 1;
          }
        }
        if (closeIdx !== -1) {
          for (let k = i; k < i + tickLen; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          for (let k = i + tickLen; k < closeIdx; k++) mask[k] |= MD_MASK.CODE;
          for (let k = closeIdx; k < closeIdx + tickLen; k++) mask[k] |= MD_MASK.CODE | MD_MASK.DELIM;
          i = closeIdx + tickLen;
          continue;
        }
        i += tickLen;
        continue;
      }
      i++;
    }
  }

  // 3. LaTeX ($...$ e $$...$$) ignorando código
  for (let i = 0; i < len; i++) {
    if (mask[i] & MD_MASK.CODE) continue;
    if (val[i] === "\\" && val[i + 1] === "$") { i++; continue; }
    if (val[i] !== "$") continue;

    if (val[i + 1] === "$") {
      let closeIdx = -1;
      for (let j = i + 2; j < len - 1; j++) {
        if (mask[j] & MD_MASK.CODE) break;
        if (val[j] === "\\" && val[j + 1] === "$") { j++; continue; }
        if (val[j] === "$" && val[j + 1] === "$") { closeIdx = j; break; }
      }
      if (closeIdx !== -1 && closeIdx > i + 2) {
        mask[i] |= MD_MASK.DOLLAR;
        mask[i + 1] |= MD_MASK.DOLLAR;
        for (let k = i + 2; k < closeIdx; k++) mask[k] |= MD_MASK.MATH;
        mask[closeIdx] |= MD_MASK.DOLLAR;
        mask[closeIdx + 1] |= MD_MASK.DOLLAR;
        i = closeIdx + 1;
      } else {
        mask[i] |= MD_MASK.DOLLAR;
        mask[i + 1] |= MD_MASK.DOLLAR;
        i++;
      }
    } else {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (val[j] === "\n" || (mask[j] & MD_MASK.CODE)) break;
        if (val[j] === "\\" && val[j + 1] === "$") { j++; continue; }
        if (val[j] === "$") {
          if (val[j + 1] === "$") break;
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1 && closeIdx > i + 1) {
        mask[i] |= MD_MASK.DOLLAR;
        for (let k = i + 1; k < closeIdx; k++) mask[k] |= MD_MASK.MATH;
        mask[closeIdx] |= MD_MASK.DOLLAR;
        i = closeIdx;
      } else {
        mask[i] |= MD_MASK.DOLLAR;
      }
    }
  }

  if (!enableMarkdown) return mask;

  // 4. Blocos por linha (#, >, listas/checklists, ---) e inline (** * ~~ [texto](url))
  let lineStart = 0;
  let inBlockquote = false;
  while (lineStart < len) {
    let lineEnd = val.indexOf("\n", lineStart);
    if (lineEnd === -1) lineEnd = len;

    if (mask[lineStart] & MD_MASK.CODE) {
      inBlockquote = false;
    } else {
      const line = val.slice(lineStart, lineEnd);

      const hm = line.match(/^( {0,3})(#{1,6})([ \t]+)(\S.*)$/);
      if (hm) {
        inBlockquote = false;
        const hStart = lineStart + hm[1].length;
        const hEnd = hStart + hm[2].length;
        for (let k = hStart; k < hEnd; k++) mask[k] |= MD_MASK.H_HASH;
        for (let k = hEnd; k < lineEnd; k++) mask[k] |= MD_MASK.H_LINE;
      } else {
        const qm = line.match(/^( {0,3}(?:>[ \t]*)+)(.*)$/);
        if (qm) {
          inBlockquote = true;
          const qEnd = lineStart + qm[1].length;
          for (let k = lineStart + line.indexOf(">"); k < qEnd; k++) {
            if (val[k] === ">") mask[k] |= MD_MASK.Q_MARK;
            else mask[k] |= MD_MASK.Q_LINE;
          }
          for (let k = qEnd; k < lineEnd; k++) mask[k] |= MD_MASK.Q_LINE;
        } else if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
          inBlockquote = false;
          for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.DELIM;
        } else {
          const lm = line.match(/^( {0,3}(?:[-*+]|\d{1,9}[.)])(?: +\[[ xX]\])?)( +)/);
          if (lm) {
            inBlockquote = false;
            const mStart = lineStart + line.search(/\S/);
            const mEnd = lineStart + lm[1].length;
            for (let k = mStart; k < mEnd; k++) mask[k] |= MD_MASK.LIST;
          } else if (/^\s*$/.test(line)) {
            inBlockquote = false;
          } else if (inBlockquote) {
            for (let k = lineStart; k < lineEnd; k++) mask[k] |= MD_MASK.Q_LINE;
          }
        }
      }

      // Links e imagens [texto](url) / ![alt](url)
      let li = lineStart;
      while (li < lineEnd) {
        if (mask[li] & (MD_MASK.CODE | MD_MASK.DOLLAR | MD_MASK.MATH)) { li++; continue; }
        const isImg = val[li] === "!" && val[li + 1] === "[";
        if (val[li] === "[" || isImg) {
          const openBr = isImg ? li + 1 : li;
          const closeBr = val.indexOf("]", openBr + 1);
          if (closeBr !== -1 && closeBr < lineEnd && val[closeBr + 1] === "(") {
            const closePar = val.indexOf(")", closeBr + 2);
            if (closePar !== -1 && closePar < lineEnd) {
              if (isImg) mask[li] |= MD_MASK.DELIM;
              mask[openBr] |= MD_MASK.DELIM;
              for (let k = openBr + 1; k < closeBr; k++) mask[k] |= MD_MASK.LINK_TEXT;
              mask[closeBr] |= MD_MASK.DELIM;
              mask[closeBr + 1] |= MD_MASK.DELIM;
              for (let k = closeBr + 2; k < closePar; k++) mask[k] |= MD_MASK.LINK_URL;
              mask[closePar] |= MD_MASK.DELIM;
              li = closePar + 1;
              continue;
            }
          }
        }
        li++;
      }

      // Negrito, Itálico e Tachado na linha
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "**", MD_MASK.BOLD);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "__", MD_MASK.BOLD);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "~~", MD_MASK.STRIKE);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "*", MD_MASK.ITALIC);
      markPairedInlineSyntax(val, lineStart, lineEnd, mask, "_", MD_MASK.ITALIC);
    }

    lineStart = lineEnd + 1;
  }

  return mask;
}

function spawnCharExitGhosts(shell, mirror, startIdx, removeCount, tailNode = null, chunks = null) {
  if (!shell || !mirror || removeCount <= 0) return;
  const shellRect = shell.getBoundingClientRect();
  if (!shellRect.width || !shellRect.height) return;

  const scaleX = shell.offsetWidth > 0 ? (shellRect.width / shell.offsetWidth) : 1;
  const scaleY = shell.offsetHeight > 0 ? (shellRect.height / shell.offsetHeight) : 1;
  const mirrorCs = window.getComputedStyle(mirror);
  const range = document.createRange();
  const maxGhosts = 120;
  const items = [];
  let lastColorEl = null;
  let lastColorVal = mirrorCs.color;

  const collectFromRoot = (rootEl, localStart, countWanted) => {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let acc = 0;
    let curTextNode = null;
    while (walker.nextNode()) {
      const tn = walker.currentNode;
      if (tailNode && (tn === tailNode || tailNode.contains(tn))) break;
      if (tn.parentElement?.dataset?.typingTail === "1") continue;
      const len = tn.data.length;
      if (acc + len > localStart) {
        curTextNode = tn;
        break;
      }
      acc += len;
    }

    let localPos = localStart - acc;
    let done = 0;
    while (done < countWanted && items.length < maxGhosts && curTextNode) {
      const str = curTextNode.data;
      if (localPos >= str.length) {
        curTextNode = null;
        while (walker.nextNode()) {
          const tn = walker.currentNode;
          if (tailNode && (tn === tailNode || tailNode.contains(tn))) break;
          if (tn.parentElement?.dataset?.typingTail === "1") continue;
          curTextNode = tn;
          break;
        }
        localPos = 0;
        continue;
      }

      const ch = str[localPos];
      if (ch && ch !== "\n") {
        try {
          range.setStart(curTextNode, localPos);
          range.setEnd(curTextNode, localPos + 1);
          const cRect = range.getBoundingClientRect();
          if (
            cRect.width > 0 && cRect.height > 0 &&
            cRect.right >= shellRect.left && cRect.left <= shellRect.right &&
            cRect.bottom >= shellRect.top && cRect.top <= shellRect.bottom
          ) {
            const parentEl = curTextNode.parentElement;
            if (parentEl && parentEl !== lastColorEl) {
              lastColorEl = parentEl;
              lastColorVal = (parentEl === mirror || parentEl === rootEl)
                ? mirrorCs.color
                : (window.getComputedStyle(parentEl).color || mirrorCs.color);
            }
            items.push({
              ch,
              left: (cRect.left - shellRect.left) / scaleX,
              top: (cRect.top - shellRect.top) / scaleY,
              color: lastColorVal
            });
          }
        } catch (_) { }
      }

      localPos++;
      done++;
    }
  };

  if (Array.isArray(chunks) && chunks.length > 0) {
    let cIdx = 0;
    while (cIdx < chunks.length - 1 && chunks[cIdx].end <= startIdx) cIdx++;
    let remaining = removeCount;
    let curGlobal = startIdx;
    while (remaining > 0 && items.length < maxGhosts && cIdx < chunks.length) {
      const c = chunks[cIdx];
      const cLocalStart = Math.max(0, curGlobal - c.start);
      const cLen = Math.max(0, c.end - c.start);
      const takeCount = Math.min(remaining, Math.max(0, cLen - cLocalStart));
      if (takeCount > 0 && c.el) {
        collectFromRoot(c.el, cLocalStart, takeCount);
      }
      remaining -= takeCount;
      curGlobal += takeCount;
      cIdx++;
    }
  } else {
    collectFromRoot(mirror, startIdx, removeCount);
  }

  const frag = document.createDocumentFragment();
  const useStagger = items.length > 1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const ghost = document.createElement("span");
    ghost.className = "typing-char-exit";
    ghost.textContent = it.ch;
    ghost.style.left = `${it.left}px`;
    ghost.style.top = `${it.top}px`;
    ghost.style.fontFamily = mirrorCs.fontFamily;
    ghost.style.fontSize = mirrorCs.fontSize;
    ghost.style.fontWeight = mirrorCs.fontWeight;
    ghost.style.lineHeight = mirrorCs.lineHeight;
    ghost.style.color = it.color;
    const delayMs = useStagger ? Math.min(i * 3, 45) : 0;
    if (delayMs > 0) ghost.style.animationDelay = `${delayMs}ms`;
    ghost.addEventListener("animationend", () => ghost.remove(), { once: true });
    setTimeout(() => ghost.remove(), 240 + delayMs);
    frag.appendChild(ghost);
  }
  shell.appendChild(frag);
}

const TYPING_MIRROR_GROUP_THRESHOLD = 0;
const TYPING_MIRROR_CHUNK_TARGET = 900;
const TYPING_MIRROR_CHUNK_MAX = 1800;
const MD_MASK_CLASSES = [
  [MD_MASK.DOLLAR, "typing-sym-purple"],
  [MD_MASK.MATH, "typing-sym-math"],
  [MD_MASK.H_HASH, "typing-md-heading-hash"],
  [MD_MASK.H_LINE, "typing-md-heading-line"],
  [MD_MASK.Q_MARK, "typing-md-quote-mark"],
  [MD_MASK.Q_LINE, "typing-md-quote-line"],
  [MD_MASK.LIST, "typing-md-list-mark"],
  [MD_MASK.CODE, "typing-md-code"],
  [MD_MASK.DELIM, "typing-md-delim"],
  [MD_MASK.BOLD, "typing-md-bold"],
  [MD_MASK.ITALIC, "typing-md-italic"],
  [MD_MASK.STRIKE, "typing-md-strike"],
  [MD_MASK.LINK_TEXT, "typing-md-link-text"],
  [MD_MASK.LINK_URL, "typing-md-link-url"]
];

function computeSyntaxChunkRanges(text, baseOffset = 0) {
  const ranges = [];
  const len = text.length;
  let pos = 0;
  while (pos < len) {
    if (len - pos <= TYPING_MIRROR_CHUNK_MAX) {
      ranges.push({ start: baseOffset + pos, end: baseOffset + len });
      break;
    }
    const minCut = pos + TYPING_MIRROR_CHUNK_TARGET;
    const maxCut = Math.min(len, pos + TYPING_MIRROR_CHUNK_MAX);
    let cut = text.indexOf("\n\n", minCut);
    if (cut !== -1 && cut + 2 <= maxCut) {
      cut += 2;
    } else {
      const nl = text.indexOf("\n", minCut);
      if (nl !== -1 && nl + 1 <= maxCut) {
        cut = nl + 1;
      } else {
        cut = maxCut;
      }
    }
    ranges.push({ start: baseOffset + pos, end: baseOffset + cut });
    pos = cut;
  }
  return ranges;
}

function populateChunkSpan(chunkSpan, val, start, end, mask, maskOffset, enterMap, now, highlight = true) {
  if (end <= start) {
    chunkSpan.replaceChildren();
    return;
  }
  if (!highlight || !mask) {
    // Bloco fora da janela visível: 1 único TextNode (0 spans filhos, alinhamento idêntico)
    if (!enterMap) {
      chunkSpan.textContent = val.slice(start, end);
      return;
    }
  }

  const frag = document.createDocumentFragment();
  const makeSpanClass = (m, baseCls) => {
    if (!m) return baseCls;
    let cls = baseCls;
    for (let k = 0; k < MD_MASK_CLASSES.length; k++) {
      if (m & MD_MASK_CLASSES[k][0]) cls += " " + MD_MASK_CLASSES[k][1];
    }
    return cls;
  };
  const emitPlainSlice = (sIdx, eIdx, m) => {
    if (eIdx <= sIdx) return;
    const slice = val.slice(sIdx, eIdx);
    if (!m) {
      frag.appendChild(document.createTextNode(slice));
      return;
    }
    const sp = document.createElement("span");
    sp.className = makeSpanClass(m, "typing-rise-char");
    sp.textContent = slice;
    frag.appendChild(sp);
  };
  const emitRun = (sIdx, eIdx, m) => {
    if (eIdx <= sIdx) return;
    if (!enterMap) {
      emitPlainSlice(sIdx, eIdx, m);
      return;
    }
    let segStart = sIdx;
    for (let idx = sIdx; idx < eIdx; idx++) {
      const startAt = enterMap.get(idx);
      if (startAt !== undefined && val[idx] !== "\n") {
        if (idx > segStart) emitPlainSlice(segStart, idx, m);
        const sp = document.createElement("span");
        sp.className = makeSpanClass(m, "typing-rise-char-enter");
        const elapsed = Math.max(0, Math.round(now - startAt));
        if (elapsed > 0) sp.style.animationDelay = `-${elapsed}ms`;
        sp.textContent = val[idx];
        frag.appendChild(sp);
        segStart = idx + 1;
      }
    }
    if (eIdx > segStart) emitPlainSlice(segStart, eIdx, m);
  };

  if (!highlight || !mask) {
    emitRun(start, end, 0);
  } else {
    let runStart = start;
    let curMask = mask[start - maskOffset];
    for (let i = start + 1; i < end; i++) {
      const m = mask[i - maskOffset];
      if (m !== curMask) {
        emitRun(runStart, i, curMask);
        runStart = i;
        curMask = m;
      }
    }
    emitRun(runStart, end, curMask);
  }
  chunkSpan.replaceChildren(frag);
}

function buildMirrorChunkSpan(val, start, end, mask, maskOffset, enterMap, now, highlight = true) {
  const chunkSpan = document.createElement("span");
  chunkSpan.className = "typing-mirror-chunk";
  populateChunkSpan(chunkSpan, val, start, end, mask, maskOffset, enterMap, now, highlight);
  return chunkSpan;
}

function getVisibleCharWindow(el, totalLen) {
  if (!totalLen) return { minChar: 0, maxChar: 0 };
  const sh = el.scrollHeight || 1;
  const ch = el.clientHeight || 400;
  const st = el.scrollTop || 0;
  const startRatio = Math.max(0, (st - ch * 1.5) / sh);
  const endRatio = Math.min(1, (st + ch * 2.5) / sh);
  return {
    minChar: Math.floor(startRatio * totalLen),
    maxChar: Math.ceil(endRatio * totalLen)
  };
}

function syncVisibleMirrorChunks(el) {
  const st = el?._typingRiseState;
  if (!st || !st._groupedMode || !st.syntaxHighlight || !Array.isArray(st.chunks) || !st.chunks.length) return;
  const val = st.prevVal || "";
  if (!val) return;
  const { minChar, maxChar } = getVisibleCharWindow(el, val.length);
  const chunks = st.chunks;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (c.highlighted || c.end < minChar || c.start > maxChar) continue;
    const seg = val.slice(c.start, c.end);
    const segMask = computeBoardSyntaxMask(seg, st.markdownHighlight);
    populateChunkSpan(c.el, val, c.start, c.end, segMask, c.start, null, 0, true);
    c.highlighted = true;
  }
}

function updateGroupedSyntaxMirror(el, mirror, tailNode, val, prev, st, skipAnim) {
  const now = performance.now();
  let p = 0;
  const minLen = Math.min(prev.length, val.length);
  while (p < minLen && prev[p] === val[p]) p++;

  let s = 0;
  while (s < (minLen - p) && prev[prev.length - 1 - s] === val[val.length - 1 - s]) s++;

  const removeCount = prev.length - p - s;
  const insertCount = val.length - p - s;

  if (!skipAnim && !st.composing && removeCount > 0) {
    spawnCharExitGhosts(st.shell, mirror, p, removeCount, tailNode, st._groupedMode ? st.chunks : null);
  }

  // Atualiza índices de caracteres ainda em animação de entrada (~190ms)
  const nextEnters = [];
  const prevEnters = Array.isArray(st.activeEnters) ? st.activeEnters : [];
  for (let i = 0; i < prevEnters.length; i++) {
    const ent = prevEnters[i];
    if (now - ent.startAt >= 190) continue;
    if (ent.index < p) {
      nextEnters.push(ent);
    } else if (ent.index >= p + removeCount) {
      nextEnters.push({ index: ent.index + (insertCount - removeCount), startAt: ent.startAt });
    }
  }
  if (!skipAnim && !st.composing && insertCount > 0 && insertCount <= 8) {
    for (let i = 0; i < insertCount; i++) {
      if (val[p + i] !== "\n") {
        nextEnters.push({ index: p + i, startAt: now });
      }
    }
  }
  st.activeEnters = nextEnters;
  st._hasEnterNodes = nextEnters.length > 0;
  clearTimeout(st._settleTimer);
  if (st._hasEnterNodes) {
    st._settleTimer = setTimeout(() => {
      st._settleTimer = 0;
      if (el.isConnected) syncTypingRiseMirror(el, true);
    }, 220);
  }
  const enterMap = nextEnters.length > 0 ? new Map(nextEnters.map(e => [e.index, e.startAt])) : null;

  // Atualização incremental apenas no(s) chunk(s) inline atingido(s) (~900 chars, preservando fluxo contínuo com textarea)
  if (st._groupedMode && Array.isArray(st.chunks) && st.chunks.length > 0) {
    const chunks = st.chunks;
    let dirtyStart = p;
    let dirtyEnd = p + removeCount;
    for (let i = 0; i < prevEnters.length; i++) {
      const idx = prevEnters[i].index;
      if (idx < dirtyStart) dirtyStart = idx;
      if (idx + 1 > dirtyEnd) dirtyEnd = idx + 1;
    }
    let firstIdx = 0;
    while (firstIdx < chunks.length - 1 && chunks[firstIdx].end <= dirtyStart) firstIdx++;
    if (firstIdx > 0 && dirtyStart <= chunks[firstIdx].start + 1) firstIdx--;

    let lastIdx = firstIdx;
    while (lastIdx < chunks.length - 1 && chunks[lastIdx].end < dirtyEnd) lastIdx++;
    if (lastIdx < chunks.length - 1 && dirtyEnd >= chunks[lastIdx].end - 1) lastIdx++;

    let crossBoundary = false;
    for (let c = firstIdx; c <= lastIdx; c++) {
      if (chunks[c].crossBoundary) { crossBoundary = true; break; }
    }

    const oldStart = chunks[firstIdx].start;
    const oldEnd = chunks[lastIdx].end;
    const delta = insertCount - removeCount;
    const newEnd = oldEnd + delta;
    const oldSeg = prev.slice(oldStart, oldEnd);
    const newSeg = val.slice(oldStart, newEnd);
    const touchesCrossSyntax = st.syntaxHighlight && (
      oldSeg.includes("```") || oldSeg.includes("~~~") || oldSeg.includes("$$") ||
      newSeg.includes("```") || newSeg.includes("~~~") || newSeg.includes("$$")
    );

    if (!crossBoundary && !touchesCrossSyntax) {
      const segMask = st.syntaxHighlight ? computeBoardSyntaxMask(newSeg, st.markdownHighlight) : null;
      const subRanges = computeSyntaxChunkRanges(newSeg, oldStart);
      const nextChunkObjs = [];
      const frag = document.createDocumentFragment();
      for (let r = 0; r < subRanges.length; r++) {
        const rg = subRanges[r];
        const spanEl = buildMirrorChunkSpan(val, rg.start, rg.end, segMask, oldStart, enterMap, now, true);
        nextChunkObjs.push({
          start: rg.start,
          end: rg.end,
          el: spanEl,
          highlighted: true,
          crossBoundary: segMask ? !!((rg.start > oldStart && (segMask[rg.start - 1 - oldStart] & (MD_MASK.CODE | MD_MASK.MATH))) || (rg.end < newEnd && (segMask[rg.end - 1 - oldStart] & (MD_MASK.CODE | MD_MASK.MATH)))) : false
        });
        frag.appendChild(spanEl);
      }

      const refNode = (lastIdx + 1 < chunks.length) ? chunks[lastIdx + 1].el : tailNode;
      for (let c = firstIdx; c <= lastIdx; c++) {
        if (chunks[c].el && chunks[c].el.parentNode === mirror) {
          mirror.removeChild(chunks[c].el);
        }
      }
      mirror.insertBefore(frag, refNode);

      if (delta !== 0) {
        for (let c = lastIdx + 1; c < chunks.length; c++) {
          chunks[c].start += delta;
          chunks[c].end += delta;
        }
      }
      chunks.splice(firstIdx, lastIdx - firstIdx + 1, ...nextChunkObjs);
      st.prevVal = val;
      mirror.scrollTop = el.scrollTop;
      mirror.scrollLeft = el.scrollLeft;
      return;
    }
  }

  // Reconstrução por chunks inline: apenas janela visível recebe <span>s de cor; blocos distantes ficam em TextNode único
  const fullMask = st.syntaxHighlight && val.length > 0 ? computeBoardSyntaxMask(val, st.markdownHighlight) : null;
  const ranges = computeSyntaxChunkRanges(val, 0);
  const { minChar, maxChar } = getVisibleCharWindow(el, val.length);
  const newChunks = [];
  const frag = document.createDocumentFragment();
  for (let r = 0; r < ranges.length; r++) {
    const rg = ranges[r];
    const prevCross = !!(fullMask && rg.start > 0 && (fullMask[rg.start - 1] & (MD_MASK.CODE | MD_MASK.MATH)));
    const nextCross = !!(fullMask && rg.end < val.length && (fullMask[rg.end - 1] & (MD_MASK.CODE | MD_MASK.MATH)));
    const cross = prevCross || nextCross;
    const isNearView = (rg.end >= minChar && rg.start <= maxChar) ||
      (enterMap && ranges[r].start <= p + insertCount && ranges[r].end >= p);
    const shouldHighlight = !!(isNearView || cross);
    const spanEl = buildMirrorChunkSpan(val, rg.start, rg.end, fullMask, 0, enterMap, now, shouldHighlight);
    newChunks.push({
      start: rg.start,
      end: rg.end,
      el: spanEl,
      highlighted: shouldHighlight,
      crossBoundary: cross
    });
    frag.appendChild(spanEl);
  }
  frag.appendChild(tailNode);
  mirror.replaceChildren(frag);
  st.chunks = newChunks;
  st._groupedMode = true;
  st.prevVal = val;
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

function syncTypingRiseMirror(el, skipAnim = false) {
  const st = el?._typingRiseState;
  if (!st) return;
  syncTypingRiseGeometry(el);

  const { mirror, tailNode } = st;
  const val = el.value || "";
  const prev = st.prevVal || "";
  if (val === prev && !st._hasEnterNodes && (st._groupedMode || (mirror.childNodes.length - 1) === val.length)) {
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    return;
  }

  if (!st.isSingle) {
    updateGroupedSyntaxMirror(el, mirror, tailNode, val, prev, st, skipAnim);
    return;
  }

  let p = 0;
  const minLen = Math.min(prev.length, val.length);
  while (p < minLen && prev[p] === val[p]) p++;

  let s = 0;
  while (s < (minLen - p) && prev[prev.length - 1 - s] === val[val.length - 1 - s]) s++;

  const removeCount = prev.length - p - s;
  if (!skipAnim && !st.composing && removeCount > 0) {
    spawnCharExitGhosts(st.shell, mirror, p, removeCount, tailNode, st._groupedMode ? st.chunks : null);
  }

  const insertCount = val.length - p - s;
  const animateChars = !skipAnim && !st.composing && insertCount > 0 && insertCount <= 8;

  if (st._groupedMode) {
    mirror.replaceChildren(tailNode);
    st._groupedMode = false;
    st.chunks = null;
    st.activeEnters = [];
    const fragAll = document.createDocumentFragment();
    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      const sp = document.createElement("span");
      const isNew = animateChars && i >= p && i < p + insertCount && ch !== "\n";
      sp.className = isNew ? "typing-rise-char-enter" : "typing-rise-char";
      sp.textContent = ch;
      fragAll.appendChild(sp);
    }
    mirror.insertBefore(fragAll, tailNode);
  } else {
    for (let i = 0; i < removeCount; i++) {
      const node = mirror.childNodes[p];
      if (node && node !== tailNode) mirror.removeChild(node);
    }

    const refNode = mirror.childNodes[p] || tailNode;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < insertCount; i++) {
      const ch = val[p + i];
      const sp = document.createElement("span");
      sp.className = (animateChars && ch !== "\n") ? "typing-rise-char-enter" : "typing-rise-char";
      sp.textContent = ch;
      frag.appendChild(sp);
    }
    mirror.insertBefore(frag, refNode);
  }

  if (st.syntaxHighlight) {
    const mask = computeBoardSyntaxMask(val, st.markdownHighlight);
    for (let i = 0; i < val.length; i++) {
      const node = mirror.childNodes[i];
      if (!node || node === tailNode) break;
      const m = mask[i];
      node.classList.toggle("typing-sym-purple", !!(m & MD_MASK.DOLLAR));
      node.classList.toggle("typing-sym-math", !!(m & MD_MASK.MATH));
      node.classList.toggle("typing-md-heading-hash", !!(m & MD_MASK.H_HASH));
      node.classList.toggle("typing-md-heading-line", !!(m & MD_MASK.H_LINE));
      node.classList.toggle("typing-md-quote-mark", !!(m & MD_MASK.Q_MARK));
      node.classList.toggle("typing-md-quote-line", !!(m & MD_MASK.Q_LINE));
      node.classList.toggle("typing-md-list-mark", !!(m & MD_MASK.LIST));
      node.classList.toggle("typing-md-code", !!(m & MD_MASK.CODE));
      node.classList.toggle("typing-md-delim", !!(m & MD_MASK.DELIM));
      node.classList.toggle("typing-md-bold", !!(m & MD_MASK.BOLD));
      node.classList.toggle("typing-md-italic", !!(m & MD_MASK.ITALIC));
      node.classList.toggle("typing-md-strike", !!(m & MD_MASK.STRIKE));
      node.classList.toggle("typing-md-link-text", !!(m & MD_MASK.LINK_TEXT));
      node.classList.toggle("typing-md-link-url", !!(m & MD_MASK.LINK_URL));
    }
  }

  st.prevVal = val;
  mirror.scrollTop = el.scrollTop;
  mirror.scrollLeft = el.scrollLeft;
}

const TYPING_WRAP_PAIRS = {
  "*": "*",
  "_": "_",
  "`": "`",
  "~": "~",
  "$": "$",
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'"
};

function wrapTextareaSelection(el, key) {
  const closeCh = TYPING_WRAP_PAIRS[key];
  if (!closeCh || !el) return false;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (typeof start !== "number" || typeof end !== "number" || start >= end) return false;

  const val = el.value;
  const selected = val.slice(start, end);
  el.value = val.slice(0, start) + key + selected + closeCh + val.slice(end);
  el.setSelectionRange(start + 1, end + 1);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function attachTypingRiseMirror(el) {
  if (!el || el._typingRiseState) return;
  const isSingle = el.tagName === "INPUT";
  const isFlexFill = el.classList.contains("flex-1");
  const isBoardStyle = el.classList.contains("rounded-lg");
  const isBoardDarkDeep = isBoardStyle && el.classList.contains("dark:bg-slate-950");
  const shell = document.createElement("div");
  shell.className = `typing-rise-shell ${isBoardStyle ? (isBoardDarkDeep ? "rounded-lg bg-white/85 dark:bg-slate-950 board-split-deep" : "rounded-lg bg-white/85 dark:bg-slate-900/85") : "rounded-xl bg-slate-50 dark:bg-slate-950"} ${isFlexFill ? "flex-1 min-h-0 flex flex-col" : ""}`;
  el.parentNode.insertBefore(shell, el);

  const mirror = document.createElement("div");
  mirror.setAttribute("aria-hidden", "true");
  mirror.className = `typing-rise-mirror ${isSingle ? "is-single-line text-slate-900 dark:text-white font-semibold" : "text-slate-800 dark:text-slate-200"}`;

  const tailNode = document.createElement("span");
  tailNode.setAttribute("data-typing-tail", "1");
  tailNode.textContent = "\u200b";
  mirror.appendChild(tailNode);

  shell.appendChild(mirror);
  shell.appendChild(el);
  el.classList.add("typing-rise-input");
  if (isFlexFill) el.classList.add("h-full");

  el._typingRiseState = {
    shell,
    mirror,
    tailNode,
    isSingle,
    syntaxHighlight: el.dataset.typingSyntax === "1",
    markdownHighlight: el.dataset.typingMd === "1",
    prevVal: "",
    composing: false,
    chunks: null,
    activeEnters: [],
    _lastGeomKey: ""
  };

  el.addEventListener("compositionstart", () => {
    if (el._typingRiseState) el._typingRiseState.composing = true;
  });
  el.addEventListener("compositionend", () => {
    if (el._typingRiseState) {
      el._typingRiseState.composing = false;
      syncTypingRiseMirror(el, false);
    }
  });
  if (el.dataset.typingSyntax === "1") {
    el.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (TYPING_WRAP_PAIRS[e.key] && el.selectionStart < el.selectionEnd) {
        e.preventDefault();
        wrapTextareaSelection(el, e.key);
      }
    });
    el.addEventListener("beforeinput", (e) => {
      if (e.data && TYPING_WRAP_PAIRS[e.data] && el.selectionStart < el.selectionEnd) {
        e.preventDefault();
        if (el._typingRiseState) el._typingRiseState.composing = false;
        wrapTextareaSelection(el, e.data);
      }
    });
  }
  const syncScrollDeferred = () => {
    if (!el._typingRiseState || el._typingRiseState._scrollSyncRaf) return;
    el._typingRiseState._scrollSyncRaf = requestAnimationFrame(() => {
      if (!el._typingRiseState) return;
      el._typingRiseState._scrollSyncRaf = 0;
      if (mirror.scrollTop !== el.scrollTop) mirror.scrollTop = el.scrollTop;
      if (mirror.scrollLeft !== el.scrollLeft) mirror.scrollLeft = el.scrollLeft;
    });
  };
  el.addEventListener("input", () => {
    syncTypingRiseMirror(el, false);
    if (isSingle) syncScrollDeferred();
  });
  if (isSingle) {
    ["keyup", "click", "select", "focus"].forEach(evt => {
      el.addEventListener(evt, syncScrollDeferred);
    });
  }
  el.addEventListener("scroll", () => {
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
    if (el._typingRiseState?._groupedMode && !el._typingRiseState._scrollHighlightRaf) {
      el._typingRiseState._scrollHighlightRaf = requestAnimationFrame(() => {
        if (el._typingRiseState) el._typingRiseState._scrollHighlightRaf = 0;
        syncVisibleMirrorChunks(el);
      });
    }
  });

  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => syncTypingRiseGeometry(el, true));
    ro.observe(el);
  }

  syncTypingRiseMirror(el, true);
}

function initTypingRiseMirrors(root = document) {
  if (!root) return;
  root.querySelectorAll("[data-typing-rise='1']").forEach(el => {
    if (!el._typingRiseState) attachTypingRiseMirror(el);
    else syncTypingRiseMirror(el, true);
  });
}

function syncAllTypingRiseMirrors(root = document) {
  if (!root) return;
  root.querySelectorAll("[data-typing-rise='1']").forEach(el => {
    if (el._typingRiseState) syncTypingRiseGeometry(el, true);
  });
}

if (typeof document !== "undefined" && document.fonts) {
  document.fonts.ready?.then?.(() => syncAllTypingRiseMirrors(document));
  document.fonts.addEventListener?.("loadingdone", () => syncAllTypingRiseMirrors(document));
}

/* -------------------------------------------------------------------------
   MÓDULO 1: VISÃO GERAL & MAPA
------------------------------------------------------------------------- */
function buildOverviewHTML() {
  const ov = APP.currentPaper.overview || {};
  const layers = [
    { id: "all", label: "Tudo" },
    { id: "tldr", label: "Resumo" },
    { id: "problem", label: "Problema" },
    { id: "core_idea", label: "Ideia Central" },
    { id: "contributions", label: "Contribuições" },
    { id: "assumptions", label: "Premissas" },
    { id: "limitations", label: "Limitações" }
  ];

  const show = (id) => APP.overviewLayer === "all" || APP.overviewLayer === id;

  return `
    <div class="space-y-6">
      <div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        ${layers.map(l => `
          <button onclick="APP.overviewLayer='${l.id}'; renderActiveModule();" class="px-3 py-1.5 rounded-xl text-xs font-medium transition ${APP.overviewLayer === l.id ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${l.label}
          </button>
        `).join("")}
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${show("tldr") ? `
          <div class="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-2">Resumo</div>
            <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(ov.tldr)}</p>
          </div>
        ` : ""}

        ${show("problem") ? `
          <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-2">Problema Atacado</div>
            <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(ov.problem)}</p>
          </div>
        ` : ""}

        ${show("core_idea") ? `
          <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">Ideia Central</div>
            <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(ov.core_idea)}</p>
          </div>
        ` : ""}

        ${show("contributions") ? `
          <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-3">Contribuições (${(ov.contributions || []).length})</div>
            <ul class="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              ${(ov.contributions || []).map(c => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-1">•</span><span>${renderRichText(c)}</span></li>`).join("")}
            </ul>
          </div>
        ` : ""}

        ${show("assumptions") ? `
          <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 mb-3">Premissas Estruturais (${(ov.assumptions || []).length})</div>
            <ul class="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              ${(ov.assumptions || []).map(a => `<li class="flex items-start gap-2"><span class="text-sky-500 mt-1">•</span><span>${renderRichText(a)}</span></li>`).join("")}
            </ul>
          </div>
        ` : ""}

        ${show("limitations") ? `
          <div class="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 shadow-sm">
            <div class="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-3">Limitações & Restrições (${(ov.limitations || []).length})</div>
            <ul class="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              ${(ov.limitations || []).map(l => `<li class="flex items-start gap-2"><span class="text-rose-500 mt-1">•</span><span>${renderRichText(l)}</span></li>`).join("")}
            </ul>
          </div>
        ` : ""}
      </div>

      ${ov.argument_map_mermaid || APP.editingMermaidKind === "argument" ? `
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Mapa do Argumento</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Fluxo lógico sintetizado em diagrama interativo.</p>
            </div>
            <div class="flex items-center gap-1.5">
              ${APP.editingMermaidKind === "argument" ? `
                <button type="button" onclick="cancelOverviewMermaidEdit()" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Cancelar</button>
                <button type="button" onclick="saveOverviewMermaidEdit('argument')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">Salvar</button>
              ` : `
                <button type="button" onclick="openOverviewMermaidZoom('argument')" title="Ampliar e dar zoom" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zm0-11v6m-3-3h6"/></svg>
                  <span>Zoom</span>
                </button>
                <button type="button" onclick="startOverviewMermaidEdit('argument')" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Editar</button>
                <button type="button" onclick="APP.showMermaidCode = !APP.showMermaidCode; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  ${APP.showMermaidCode ? "Ver Diagrama" : "Ver Código"}
                </button>
              `}
            </div>
          </div>
          ${APP.editingMermaidKind === "argument"
        ? `<textarea id="overview-mermaid-editor-argument" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  A[&quot;Início&quot;] --> B[&quot;Fim&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(ov.argument_map_mermaid || "")}</textarea>`
        : (APP.showMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.argument_map_mermaid)}</pre>`
          : `<div id="mermaid-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-400">Renderizando fluxograma...</div>`)
      }
        </div>
      ` : ""}

      ${ov.prerequisites_map_mermaid || APP.editingMermaidKind === "prerequisites" ? `
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Mapa de Pré-Requisitos</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Critérios de conhecimento prévio necessários para compreender os conceitos do documento.</p>
            </div>
            <div class="flex items-center gap-1.5">
              ${APP.editingMermaidKind === "prerequisites" ? `
                <button type="button" onclick="cancelOverviewMermaidEdit()" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Cancelar</button>
                <button type="button" onclick="saveOverviewMermaidEdit('prerequisites')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">Salvar</button>
              ` : `
                <button type="button" onclick="openOverviewMermaidZoom('prerequisites')" title="Ampliar e dar zoom" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zm0-11v6m-3-3h6"/></svg>
                  <span>Zoom</span>
                </button>
                <button type="button" onclick="startOverviewMermaidEdit('prerequisites')" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Editar</button>
                <button type="button" onclick="APP.showPrereqMermaidCode = !APP.showPrereqMermaidCode; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  ${APP.showPrereqMermaidCode ? "Ver Diagrama" : "Ver Código"}
                </button>
              `}
            </div>
          </div>
          ${APP.editingMermaidKind === "prerequisites"
        ? `<textarea id="overview-mermaid-editor-prerequisites" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  P1[&quot;Base&quot;] --> P2[&quot;Conceito&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(ov.prerequisites_map_mermaid || "")}</textarea>`
        : (APP.showPrereqMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.prerequisites_map_mermaid)}</pre>`
          : `<div id="mermaid-prereq-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-400">Renderizando fluxograma...</div>`)
      }
        </div>
      ` : ""}

      ${(!ov.argument_map_mermaid && APP.editingMermaidKind !== "argument") || (!ov.prerequisites_map_mermaid && APP.editingMermaidKind !== "prerequisites") ? `
        <div class="flex flex-wrap items-center gap-2">
          ${!ov.argument_map_mermaid && APP.editingMermaidKind !== "argument" ? `
            <button type="button" onclick="startOverviewMermaidEdit('argument')" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-brand-400 transition">+ Adicionar Mapa do Argumento</button>
          ` : ""}
          ${!ov.prerequisites_map_mermaid && APP.editingMermaidKind !== "prerequisites" ? `
            <button type="button" onclick="startOverviewMermaidEdit('prerequisites')" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-brand-400 transition">+ Adicionar Mapa de Pré-Requisitos</button>
          ` : ""}
        </div>
      ` : ""}
    </div>
  `;
}

function startOverviewMermaidEdit(kind) {
  if (kind !== "argument" && kind !== "prerequisites") return;
  APP.editingMermaidKind = kind;
  renderActiveModule();
  requestAnimationFrame(() => {
    const ta = document.getElementById(`overview-mermaid-editor-${kind}`);
    if (ta) ta.focus();
  });
}

function cancelOverviewMermaidEdit() {
  APP.editingMermaidKind = null;
  renderActiveModule();
}

async function saveOverviewMermaidEdit(kind) {
  if (!APP.currentPaper) return;
  const field = kind === "prerequisites" ? "prerequisites_map_mermaid" : "argument_map_mermaid";
  const ta = document.getElementById(`overview-mermaid-editor-${kind}`);
  const val = (ta?.value || "").trim();
  if (!val) {
    showToast("O código Mermaid não pode ficar vazio.", "error");
    return;
  }
  APP.currentPaper.overview = APP.currentPaper.overview || {};
  APP.currentPaper.overview[field] = val;
  APP.editingMermaidKind = null;
  if (kind === "prerequisites") APP.showPrereqMermaidCode = false;
  else APP.showMermaidCode = false;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar diagrama no IndexedDB:", err);
      showToast("Diagrama atualizado em memória (erro ao gravar no IndexedDB).", "info");
    }
  }
  renderActiveModule();
  showToast(kind === "prerequisites" ? "Mapa de Pré-Requisitos salvo." : "Mapa do Argumento salvo.", "success");
}

function postRenderOverview() {
  const code = APP.currentPaper?.overview?.argument_map_mermaid;
  if (code && !APP.showMermaidCode && APP.editingMermaidKind !== "argument") {
    renderMermaidDiagram("mermaid-target", code);
  }
  const prereqCode = APP.currentPaper?.overview?.prerequisites_map_mermaid;
  if (prereqCode && !APP.showPrereqMermaidCode && APP.editingMermaidKind !== "prerequisites") {
    renderMermaidDiagram("mermaid-prereq-target", prereqCode);
  }
}

const OVERVIEW_MERMAID_ZOOM = {
  scale: 1,
  panX: 0,
  panY: 0,
  bound: false
};

function applyOverviewMermaidZoomTransform() {
  const stage = document.getElementById("overview-mermaid-zoom-stage");
  const pct = document.getElementById("overview-mermaid-zoom-pct");
  if (stage) {
    stage.style.transform = `translate(${OVERVIEW_MERMAID_ZOOM.panX}px, ${OVERVIEW_MERMAID_ZOOM.panY}px) scale(${OVERVIEW_MERMAID_ZOOM.scale})`;
  }
  if (pct) pct.textContent = `${Math.round(OVERVIEW_MERMAID_ZOOM.scale * 100)}%`;
}

function resetOverviewMermaidZoom() {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  const stage = document.getElementById("overview-mermaid-zoom-stage");
  if (!vp || !stage) return;
  const vw = vp.clientWidth;
  const vh = vp.clientHeight;
  const sw = stage.offsetWidth || 1;
  const sh = stage.offsetHeight || 1;
  const fit = Math.min(1.6, Math.max(0.5, Math.min((vw - 40) / sw, (vh - 40) / sh)));
  OVERVIEW_MERMAID_ZOOM.scale = Number(fit.toFixed(2));
  OVERVIEW_MERMAID_ZOOM.panX = Math.round((vw - sw * OVERVIEW_MERMAID_ZOOM.scale) / 2);
  OVERVIEW_MERMAID_ZOOM.panY = Math.round((vh - sh * OVERVIEW_MERMAID_ZOOM.scale) / 2);
  applyOverviewMermaidZoomTransform();
}

function zoomOverviewMermaidAt(nextScale, clientX, clientY) {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  const clamped = Math.min(5, Math.max(0.25, nextScale));
  const r = vp.getBoundingClientRect();
  const mx = clientX - r.left;
  const my = clientY - r.top;
  const old = OVERVIEW_MERMAID_ZOOM.scale;
  OVERVIEW_MERMAID_ZOOM.panX = mx - (mx - OVERVIEW_MERMAID_ZOOM.panX) * (clamped / old);
  OVERVIEW_MERMAID_ZOOM.panY = my - (my - OVERVIEW_MERMAID_ZOOM.panY) * (clamped / old);
  OVERVIEW_MERMAID_ZOOM.scale = clamped;
  applyOverviewMermaidZoomTransform();
}

function stepOverviewMermaidZoom(delta) {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale + delta, r.left + r.width / 2, r.top + r.height / 2);
}

function bindOverviewMermaidZoomEvents() {
  if (OVERVIEW_MERMAID_ZOOM.bound) return;
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  OVERVIEW_MERMAID_ZOOM.bound = true;

  const pointers = new Map();
  let panDrag = null;
  let pinch = null;

  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = Math.min(1.22, Math.max(0.82, Math.exp(-e.deltaY * 0.0022)));
    zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale * factor, e.clientX, e.clientY);
  }, { passive: false });

  vp.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { vp.setPointerCapture(e.pointerId); } catch (_) { }
    if (pointers.size === 2) {
      panDrag = null;
      const pts = Array.from(pointers.values());
      pinch = {
        dist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2
      };
      return;
    }
    if (pointers.size === 1) {
      vp.style.cursor = "grabbing";
      panDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: OVERVIEW_MERMAID_ZOOM.panX,
        origY: OVERVIEW_MERMAID_ZOOM.panY
      };
    }
  });

  vp.addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const newDist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      OVERVIEW_MERMAID_ZOOM.panX += midX - pinch.midX;
      OVERVIEW_MERMAID_ZOOM.panY += midY - pinch.midY;
      zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale * (newDist / pinch.dist), midX, midY);
      pinch = { dist: newDist, midX, midY };
      return;
    }
    if (panDrag && e.pointerId === panDrag.pointerId) {
      OVERVIEW_MERMAID_ZOOM.panX = panDrag.origX + (e.clientX - panDrag.startX);
      OVERVIEW_MERMAID_ZOOM.panY = panDrag.origY + (e.clientY - panDrag.startY);
      applyOverviewMermaidZoomTransform();
    }
  });

  const endPtr = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (panDrag && e.pointerId === panDrag.pointerId) {
      panDrag = null;
      vp.style.cursor = "grab";
    }
  };
  vp.addEventListener("pointerup", endPtr);
  vp.addEventListener("pointercancel", endPtr);
}

async function openOverviewMermaidZoom(kind) {
  const ov = APP.currentPaper?.overview || {};
  const isPrereq = kind === "prerequisites";
  const code = isPrereq ? ov.prerequisites_map_mermaid : ov.argument_map_mermaid;
  if (!code) return;

  const titleEl = document.getElementById("overview-mermaid-zoom-title");
  if (titleEl) titleEl.textContent = isPrereq ? "Mapa de Pré-Requisitos" : "Mapa do Argumento";

  openModal("overview-mermaid-zoom-modal");
  bindOverviewMermaidZoomEvents();
  await renderMermaidDiagram("overview-mermaid-zoom-target", code);

  const svg = document.querySelector("#overview-mermaid-zoom-target svg");
  if (svg) {
    svg.style.maxWidth = "none";
    const vb = svg.viewBox?.baseVal;
    if (vb && vb.width > 0 && vb.height > 0) {
      svg.style.width = `${Math.round(vb.width)}px`;
      svg.style.height = `${Math.round(vb.height)}px`;
    } else {
      svg.style.height = "auto";
    }
  }
  requestAnimationFrame(() => resetOverviewMermaidZoom());
}

function closeOverviewMermaidZoom() {
  closeModal("overview-mermaid-zoom-modal");
}

/* -------------------------------------------------------------------------
   MÓDULO 2: GLOSSÁRIO & NOTAÇÃO
------------------------------------------------------------------------- */
function isGlossaryArchived(id) {
  return !!(APP.currentUserState?.archived_glossary?.[id]);
}

function getArchivedGlossaryCount() {
  const list = APP.currentPaper?.glossary || [];
  return list.reduce((acc, g) => acc + (isGlossaryArchived(g.id) ? 1 : 0), 0);
}

async function toggleGlossaryArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};

  const wasArchived = !!APP.currentUserState.archived_glossary[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_glossary[id];
  } else {
    APP.currentUserState.archived_glossary[id] = true;
  }

  if (APP.glossaryShowArchived && getArchivedGlossaryCount() === 0) {
    APP.glossaryShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Definição reativada no glossário." : "Definição arquivada.", "info");
}

function toggleGlossaryArchivedView() {
  APP.glossaryShowArchived = !APP.glossaryShowArchived;
  renderActiveModule();
}

function getGlossaryGroups() {
  const groups = APP.currentUserState?.glossary_groups;
  return Array.isArray(groups) ? groups : [];
}

function getGlossaryItemGroupIds(id) {
  const map = APP.currentUserState?.glossary_item_groups;
  return Array.isArray(map?.[id]) ? map[id] : [];
}

function setGlossaryGroupFilter(groupId) {
  APP.glossaryGroup = groupId || "all";
  renderActiveModule();
}

function openGlossaryGroupModal(groupId = null) {
  if (!APP.currentPaper) return;
  const groups = getGlossaryGroups();
  const existing = groupId ? groups.find(g => g.id === groupId) : null;
  APP.glossaryGroupModalEditId = existing ? existing.id : null;
  APP.glossaryGroupModalSelectedIds = new Set();

  const list = APP.currentPaper.glossary || [];
  if (existing) {
    list.forEach(item => {
      if (getGlossaryItemGroupIds(item.id).includes(existing.id)) {
        APP.glossaryGroupModalSelectedIds.add(item.id);
      }
    });
  }

  const titleEl = document.getElementById("glossary-group-modal-title");
  const nameInput = document.getElementById("glossary-group-name-input");
  const filterInput = document.getElementById("glossary-group-filter-input");
  const deleteBtn = document.getElementById("glossary-group-delete-btn");

  if (titleEl) titleEl.textContent = existing ? "Editar Grupo do Glossário" : "Novo Grupo do Glossário";
  if (nameInput) nameInput.value = existing ? existing.name : "";
  if (filterInput) filterInput.value = "";
  if (deleteBtn) deleteBtn.classList.toggle("hidden", !existing);

  renderGlossaryGroupModalItems();
  openModal("glossary-group-modal");
  setTimeout(() => nameInput?.focus(), 40);
}

function renderGlossaryGroupModalItems() {
  const container = document.getElementById("glossary-group-items-list");
  if (!container || !APP.currentPaper) return;
  const q = (document.getElementById("glossary-group-filter-input")?.value || "").trim().toLowerCase();
  const list = (APP.currentPaper.glossary || []).filter(g => {
    if (!q) return true;
    return (g.term || "").toLowerCase().includes(q)
      || (g.display || "").toLowerCase().includes(q)
      || (g.meaning || "").toLowerCase().includes(q);
  });

  if (!list.length) {
    container.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">Nenhuma definição encontrada.</div>`;
    return;
  }

  container.innerHTML = list.map(g => {
    const checked = APP.glossaryGroupModalSelectedIds.has(g.id);
    const archived = isGlossaryArchived(g.id);
    return `
      <label class="flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition ${checked
        ? 'border-brand-400 bg-brand-50/70 dark:bg-brand-950/30 dark:border-brand-700'
        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <input type="checkbox" ${checked ? "checked" : ""}
          onchange="toggleGlossaryGroupModalItem('${escapeHtml(g.id)}', this.checked)"
          class="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(g.display || g.term || g.id)}</span>
            ${archived ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300">Arquivada</span>` : ""}
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(g.meaning || "")}</div>
        </div>
      </label>
    `;
  }).join("");
}

function toggleGlossaryGroupModalItem(id, checked) {
  if (checked) APP.glossaryGroupModalSelectedIds.add(id);
  else APP.glossaryGroupModalSelectedIds.delete(id);
  renderGlossaryGroupModalItems();
}

async function saveGlossaryGroupModal() {
  if (!APP.currentPaper) return;
  const nameInput = document.getElementById("glossary-group-name-input");
  const name = (nameInput?.value || "").trim();
  if (!name) {
    showToast("Digite um nome para o grupo.", "error");
    nameInput?.focus();
    return;
  }

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!Array.isArray(APP.currentUserState.glossary_groups)) APP.currentUserState.glossary_groups = [];
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};

  let groupId = APP.glossaryGroupModalEditId;
  const isNew = !groupId;
  if (isNew) {
    groupId = "ggrp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    APP.currentUserState.glossary_groups.push({ id: groupId, name });
  } else {
    const grp = APP.currentUserState.glossary_groups.find(g => g.id === groupId);
    if (grp) grp.name = name;
  }

  const list = APP.currentPaper.glossary || [];
  list.forEach(item => {
    const cur = Array.isArray(APP.currentUserState.glossary_item_groups[item.id])
      ? APP.currentUserState.glossary_item_groups[item.id].filter(gid => gid !== groupId)
      : [];
    if (APP.glossaryGroupModalSelectedIds.has(item.id)) {
      cur.push(groupId);
    }
    if (cur.length) APP.currentUserState.glossary_item_groups[item.id] = cur;
    else delete APP.currentUserState.glossary_item_groups[item.id];
  });

  APP.glossaryGroup = groupId;
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast(isNew ? `Grupo "${name}" criado.` : `Grupo "${name}" atualizado.`, "success");
}

async function deleteEditingGlossaryGroup() {
  const groupId = APP.glossaryGroupModalEditId;
  if (!groupId || !APP.currentUserState) return;
  APP.currentUserState.glossary_groups = getGlossaryGroups().filter(g => g.id !== groupId);
  const map = APP.currentUserState.glossary_item_groups || {};
  Object.keys(map).forEach(itemId => {
    const next = (map[itemId] || []).filter(gid => gid !== groupId);
    if (next.length) map[itemId] = next;
    else delete map[itemId];
  });
  if (APP.glossaryGroup === groupId) APP.glossaryGroup = "all";
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast("Grupo removido.", "info");
}

async function toggleGlossaryItemGroup(itemId, groupId) {
  if (!APP.currentPaper || !itemId || !groupId) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const cur = getGlossaryItemGroupIds(itemId);
  const exists = cur.includes(groupId);
  const next = exists ? cur.filter(gid => gid !== groupId) : [...cur, groupId];
  if (next.length) APP.currentUserState.glossary_item_groups[itemId] = next;
  else delete APP.currentUserState.glossary_item_groups[itemId];
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function toggleGlossaryCardGroupMenu(event, itemId) {
  event.stopPropagation();
  const menu = document.getElementById(`glossary-card-group-menu-${itemId}`);
  if (!menu) return;
  const willOpen = menu.classList.contains("hidden");
  document.querySelectorAll("[data-glossary-group-menu]").forEach(el => el.classList.add("hidden"));
  if (willOpen) menu.classList.remove("hidden");
}

function updateGlossaryEditTermHint() {
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const hintEl = document.getElementById("glossary-edit-term-hint");
  if (!hintEl) return;
  if (kind === "symbol") {
    hintEl.textContent = "Para símbolos, use LaTeX puro sem $ (ex.: \\alpha, W_{ij}, \\mathbb{R}^d).";
  } else if (kind === "acronym") {
    hintEl.textContent = "Sigla exata como aparece no texto (ex.: MLP, SGD).";
  } else {
    hintEl.textContent = "Nome exato do conceito para destaque inline nos textos.";
  }
}

function renderGlossaryEditGroups() {
  const wrap = document.getElementById("glossary-edit-groups-wrap");
  const listEl = document.getElementById("glossary-edit-groups-list");
  if (!wrap || !listEl) return;
  const groups = getGlossaryGroups();
  if (!groups.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = groups.map(gr => {
    const active = APP.glossaryEditSelectedGroupIds.has(gr.id);
    return `
      <button type="button" onclick="toggleGlossaryEditGroup('${escapeHtml(gr.id)}')"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${escapeHtml(gr.name)}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleGlossaryEditGroup(groupId) {
  if (!groupId) return;
  if (APP.glossaryEditSelectedGroupIds.has(groupId)) {
    APP.glossaryEditSelectedGroupIds.delete(groupId);
  } else {
    APP.glossaryEditSelectedGroupIds.add(groupId);
  }
  renderGlossaryEditGroups();
}

function openGlossaryEditModal(itemId = null) {
  const isNew = !itemId;
  const item = isNew ? null : (APP.currentPaper?.glossary || []).find(g => g.id === itemId);
  if (!isNew && !item) return;

  APP.editingGlossaryId = isNew ? null : item.id;
  APP.glossaryEditSelectedGroupIds = new Set(
    isNew
      ? (APP.glossaryGroup && APP.glossaryGroup !== "all" ? [APP.glossaryGroup] : [])
      : getGlossaryItemGroupIds(item.id)
  );

  const titleEl = document.getElementById("glossary-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Glossário" : "Editar Item do Glossário";
  const delBtn = document.getElementById("glossary-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.glossaryKind && APP.glossaryKind !== "all") ? APP.glossaryKind : "concept";
  document.getElementById("glossary-edit-kind").value = isNew ? defaultKind : (item.kind || "concept");
  document.getElementById("glossary-edit-term").value = isNew ? "" : (item.term || "");
  document.getElementById("glossary-edit-display").value = isNew ? "" : (item.display || "");
  document.getElementById("glossary-edit-meaning").value = isNew ? "" : (item.meaning || "");
  document.getElementById("glossary-edit-archived").checked = isNew ? false : isGlossaryArchived(item.id);

  const firstSeenEl = document.getElementById("glossary-edit-first-seen");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curFirstSeen = isNew ? "" : (item.first_seen || "");
  const hasKnownSection = !curFirstSeen || sections.some(s => s.id === curFirstSeen);
  firstSeenEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSection ? [`<option value="${escapeHtml(curFirstSeen)}">${escapeHtml(curFirstSeen)}</option>`] : [])
  ].join("");
  firstSeenEl.value = curFirstSeen;

  renderGlossaryEditGroups();
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
  openModal("glossary-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("glossary-edit-modal"));
    if (isNew) document.getElementById("glossary-edit-term")?.focus();
  });
}

function onGlossaryEditKindChange() {
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
}

function insertLatexInGlossaryEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("glossary-edit-meaning");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateGlossaryEditPreview();
}

function updateGlossaryEditPreview() {
  const previewEl = document.getElementById("glossary-edit-preview");
  if (!previewEl) return;
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const term = document.getElementById("glossary-edit-term")?.value || "";
  const display = document.getElementById("glossary-edit-display")?.value || "";
  const meaning = document.getElementById("glossary-edit-meaning")?.value || "";

  const kindLabels = { symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const termHtml = term.trim()
    ? (kind === "symbol" ? renderLatexExpr(term.trim(), false) : escapeHtml(term.trim()))
    : `<span class="opacity-40 italic text-xs">Termo</span>`;

  previewEl.innerHTML = `
    <div class="flex items-center gap-2.5">
      <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-sm text-slate-900 dark:text-white shrink-0">${termHtml}</span>
      <div class="min-w-0">
        <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(display.trim() || "—")}</div>
        <span class="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[kind] || kind}</span>
      </div>
    </div>
    ${meaning.trim()
      ? `<p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(meaning, false)}</p>`
      : `<p class="text-xs text-slate-400 italic">Nenhum significado informado ainda.</p>`}
  `;
}

async function saveGlossaryEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingGlossaryId;
  let item = isNew ? null : (APP.currentPaper.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!isNew && !item) return;

  const kind = document.getElementById("glossary-edit-kind").value;
  const term = document.getElementById("glossary-edit-term").value.trim();
  const display = document.getElementById("glossary-edit-display").value.trim();
  const meaning = document.getElementById("glossary-edit-meaning").value.trim();
  const firstSeen = document.getElementById("glossary-edit-first-seen").value.trim();
  const archived = !!document.getElementById("glossary-edit-archived").checked;

  if (!term) {
    showToast("O termo / símbolo não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-term")?.focus();
    return;
  }
  if (!meaning) {
    showToast("O significado não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-meaning")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.glossary)) APP.currentPaper.glossary = [];
    const newId = "g_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.glossary.push(item);
  }

  item.kind = kind;
  item.term = term;
  item.display = display || term;
  item.meaning = meaning;
  if (firstSeen) item.first_seen = firstSeen;
  else delete item.first_seen;

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};
  if (archived) APP.currentUserState.archived_glossary[item.id] = true;
  else delete APP.currentUserState.archived_glossary[item.id];

  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const validGroupIds = new Set(getGlossaryGroups().map(gr => gr.id));
  const nextGroupIds = Array.from(APP.glossaryEditSelectedGroupIds).filter(gid => validGroupIds.has(gid));
  if (nextGroupIds.length) APP.currentUserState.glossary_item_groups[item.id] = nextGroupIds;
  else delete APP.currentUserState.glossary_item_groups[item.id];

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição do glossário no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }
  await persistUserState(APP.currentUserState);

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast(isNew ? "Item adicionado ao glossário." : "Item do glossário atualizado.", "success");
}

function promptDeleteEditingGlossaryItem() {
  const item = (APP.currentPaper?.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!item) return;
  const label = item.display || item.term || item.id;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${label}" do glossário?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteGlossaryItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteGlossaryItem(item.id);
  }
}

async function executeDeleteGlossaryItem(itemId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.glossary)) return;
  APP.currentPaper.glossary = APP.currentPaper.glossary.filter(g => g.id !== itemId);

  if (APP.currentUserState) {
    if (APP.currentUserState.archived_glossary) delete APP.currentUserState.archived_glossary[itemId];
    if (APP.currentUserState.glossary_item_groups) delete APP.currentUserState.glossary_item_groups[itemId];
    await persistUserState(APP.currentUserState);
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir item do glossário no IndexedDB:", err);
    }
  }

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast("Item removido do glossário.", "info");
}

function buildGlossaryCardsHTML() {
  const list = APP.currentPaper.glossary || [];
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const activeGroupFilter = APP.glossaryGroup;
  const q = APP.glossarySearch.toLowerCase();
  const filtered = list.filter(g => {
    const archived = isGlossaryArchived(g.id);
    if (showArchived ? !archived : archived) return false;
    const matchGroup = activeGroupFilter === "all" || getGlossaryItemGroupIds(g.id).includes(activeGroupFilter);
    const matchKind = APP.glossaryKind === "all" || g.kind === APP.glossaryKind;
    const matchQ = !q || (g.term || "").toLowerCase().includes(q) || (g.display || "").toLowerCase().includes(q) || (g.meaning || "").toLowerCase().includes(q);
    return matchGroup && matchKind && matchQ;
  });

  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const emptyMsg = showArchived
    ? "Nenhuma definição arquivada."
    : (activeGroupFilter !== "all" ? "Nenhuma definição neste grupo." : "Nenhum termo encontrado.");

  return filtered.length ? filtered.map(g => {
    const termHtml = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    const sec = (APP.currentPaper.sections || []).find(s => s.id === g.first_seen);
    const archived = isGlossaryArchived(g.id);
    const itemGroupIds = getGlossaryItemGroupIds(g.id);
    const itemGroups = groups.filter(gr => itemGroupIds.includes(gr.id));
    return `
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-base text-slate-900 dark:text-white shrink-0">${termHtml}</span>
              <div class="min-w-0">
                <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(g.display || "")}</div>
                <div class="flex flex-wrap items-center gap-1 mt-0.5">
                  <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[g.kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[g.kind] || g.kind}</span>
                  ${itemGroups.map(gr => `
                    <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 hover:bg-brand-100 dark:hover:bg-brand-900/60 transition">
                      ${escapeHtml(gr.name)}
                    </button>
                  `).join("")}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0 relative">
              <button type="button" onclick="openGlossaryEditModal('${escapeHtml(g.id)}')"
                title="Editar item do glossário" aria-label="Editar ${escapeHtml(g.display || g.term || 'item')}"
                class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              ${groups.length ? `
                <button type="button" onclick="toggleGlossaryCardGroupMenu(event, '${escapeHtml(g.id)}')"
                  title="Colocar em grupo" aria-label="Colocar em grupo"
                  class="p-1 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                  </svg>
                </button>
                <div id="glossary-card-group-menu-${escapeHtml(g.id)}" data-glossary-group-menu
                  onclick="event.stopPropagation()"
                  class="hidden absolute right-0 top-7 z-30 w-44 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl space-y-1">
                  <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Grupos</div>
                  ${groups.map(gr => {
      const inGrp = itemGroupIds.includes(gr.id);
      return `
                      <button type="button" onclick="toggleGlossaryItemGroup('${escapeHtml(g.id)}', '${escapeHtml(gr.id)}')"
                        class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${inGrp
          ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-semibold'
          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                        <span class="truncate">${escapeHtml(gr.name)}</span>
                        ${inGrp ? `<span>✓</span>` : ""}
                      </button>
                    `;
    }).join("")}
                </div>
              ` : ""}
              <button type="button" onclick="toggleGlossaryArchive('${escapeHtml(g.id)}')"
                title="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                aria-label="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition ${archived
        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                ${archived
        ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg><span>Ativar</span>`
        : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>`}
              </button>
            </div>
          </div>
          ${APP.glossaryHideDetails ? "" : `<p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(g.meaning, false)}</p>`}
        </div>
        ${g.first_seen ? `
          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span class="text-slate-400">Primeira aparição:</span>
            <button onclick="jumpToSection('${escapeHtml(g.first_seen)}')" class="text-brand-600 dark:text-brand-400 hover:underline font-medium">
              ${escapeHtml(sec ? sec.title : g.first_seen)} →
            </button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${emptyMsg}</div>`;
}

function updateGlossaryList() {
  const container = document.getElementById("glossary-results");
  if (container) container.innerHTML = buildGlossaryCardsHTML();
}

function toggleGlossaryDetails() {
  APP.glossaryHideDetails = !APP.glossaryHideDetails;
  const btn = document.getElementById("glossary-details-toggle");
  if (btn) {
    const hidden = APP.glossaryHideDetails;
    const label = hidden ? "Mostrar descrições" : "Ocultar descrições";
    btn.className = `p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = getDetailsToggleInnerHTML(hidden, true);
  }
  updateGlossaryList();
}

function getDetailsToggleInnerHTML(hidden, iconOnly = false) {
  const icon = hidden
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>`;
  const svg = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${icon}</svg>`;
  return iconOnly ? svg : `${svg}<span>${hidden ? "Mostrar descrições" : "Ocultar descrições"}</span>`;
}

function buildGlossaryHTML() {
  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const hidden = APP.glossaryHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";
  const archivedCount = getArchivedGlossaryCount();
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const list = APP.currentPaper?.glossary || [];

  return `
    <div class="space-y-4" onclick="document.querySelectorAll('[data-glossary-group-menu]').forEach(el => el.classList.add('hidden'))">
      <div class="flex flex-col lg:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.glossarySearch)}" oninput="APP.glossarySearch=this.value; updateGlossaryList();" placeholder="Buscar símbolo, sigla ou significado..." class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:ring-2 focus:ring-brand-500 outline-none" />
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
            ${Object.entries(kindLabels).map(([k, lbl]) => `
              <button onclick="APP.glossaryKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.glossaryKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
            `).join("")}
          </div>
          <button type="button" onclick="openGlossaryEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo termo</span>
          </button>
          <button type="button" onclick="openGlossaryGroupModal()"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300 transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo grupo</span>
          </button>
          <button id="glossary-details-toggle" onclick="toggleGlossaryDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button id="glossary-archived-toggle" onclick="toggleGlossaryArchivedView()"
            title="${showArchived ? 'Voltar às definições ativas' : `Ver definições arquivadas${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar às definições ativas' : 'Ver definições arquivadas'}"
            class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
          </button>
        </div>
      </div>

      ${groups.length ? `
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="setGlossaryGroupFilter('all')"
            class="px-3 py-1.5 rounded-xl text-xs font-medium transition border ${APP.glossaryGroup === 'all'
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            Todos os grupos
          </button>
          ${groups.map(gr => {
          const count = list.filter(g => !isGlossaryArchived(g.id) && getGlossaryItemGroupIds(g.id).includes(gr.id)).length;
          const active = APP.glossaryGroup === gr.id;
          return `
              <div class="inline-flex items-center rounded-xl border overflow-hidden transition ${active
              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'}">
                <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                  class="px-3 py-1.5 text-xs font-medium flex items-center gap-1.5">
                  <span>${escapeHtml(gr.name)}</span>
                  <span class="text-[10px] opacity-80">(${count})</span>
                </button>
                <button type="button" onclick="openGlossaryGroupModal('${escapeHtml(gr.id)}')"
                  title="Editar grupo" aria-label="Editar grupo ${escapeHtml(gr.name)}"
                  class="pr-2 pl-1 py-1.5 opacity-75 hover:opacity-100 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
              </div>
            `;
        }).join("")}
        </div>
      ` : ""}

      ${showArchived ? `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo definições arquivadas (${archivedCount}). Clique em <strong>Ativar</strong> para restaurá-las.</span>
          <button type="button" onclick="toggleGlossaryArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Voltar</button>
        </div>
      ` : ""}

      <div id="glossary-results" class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${buildGlossaryCardsHTML()}
      </div>
    </div>
  `;
}

/* -------------------------------------------------------------------------
   MÓDULO 3: TRILHA DE SEÇÕES
------------------------------------------------------------------------- */
function applySectionCardOpenUI(secId, isOpen) {
  const wrap = document.getElementById(`section-collapse-${secId}`);
  const hdr = document.getElementById(`section-header-${secId}`);
  const chev = document.getElementById(`section-chevron-${secId}`);
  const btn = document.getElementById(`section-toggle-btn-${secId}`);
  if (wrap) {
    wrap.setAttribute("data-open", isOpen ? "true" : "false");
    if (isOpen) requestAnimationFrame(() => syncAllTypingRiseMirrors(wrap));
  }
  if (hdr) hdr.classList.toggle("border-b", isOpen);
  if (chev) chev.classList.toggle("rotate-90", isOpen);
  if (btn) btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
}

function updateToggleAllSectionsButton() {
  const btn = document.getElementById("sections-toggle-all-btn");
  if (!btn) return;
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;
  btn.className = `px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
  btn.innerHTML = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg><span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>`;
}

function toggleSectionOpen(secId) {
  const currentlyOpen = APP.openSections[secId] !== false;
  const nextOpen = !currentlyOpen;
  APP.openSections[secId] = nextOpen;
  applySectionCardOpenUI(secId, nextOpen);
  updateToggleAllSectionsButton();
}

const SEC_HIGHLIGHT_COLORS = {
  yellow: { label: "Amarelo", bg: "rgba(250, 204, 21, 0.40)", swatch: "#facc15" },
  green: { label: "Verde", bg: "rgba(74, 222, 128, 0.36)", swatch: "#4ade80" },
  blue: { label: "Azul", bg: "rgba(96, 165, 250, 0.36)", swatch: "#60a5fa" },
  pink: { label: "Rosa", bg: "rgba(244, 114, 182, 0.36)", swatch: "#f472b6" }
};

function getSecVisibleTextNodes(root) {
  const nodes = [];
  if (!root) return nodes;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(".katex-mathml, script, style, textarea, input")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cur;
  while ((cur = walker.nextNode())) nodes.push(cur);
  return nodes;
}

function computeSecRangeOffsets(root, range) {
  const nodes = getSecVisibleTextNodes(root);
  let acc = 0;
  let minStart = Infinity;
  let maxEnd = -1;
  for (const node of nodes) {
    const len = node.nodeValue.length;
    let intersects = false;
    try { intersects = range.intersectsNode(node); } catch (_) { intersects = false; }
    if (intersects) {
      const sOff = node === range.startContainer ? range.startOffset : 0;
      const eOff = node === range.endContainer ? range.endOffset : len;
      if (eOff > sOff) {
        minStart = Math.min(minStart, acc + sOff);
        maxEnd = Math.max(maxEnd, acc + eOff);
      }
    }
    acc += len;
  }
  if (!Number.isFinite(minStart) || maxEnd <= minStart) return null;
  return { start: minStart, end: maxEnd };
}

function applySectionHighlightsToDOM(root = document) {
  if (!root) return;
  const all = Array.isArray(APP.currentUserState?.section_highlights)
    ? APP.currentUserState.section_highlights
    : [];
  const byKey = new Map();
  all.forEach(hl => {
    if (!hl || !hl.secId || !hl.scope) return;
    const key = `${hl.secId}::${hl.scope}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(hl);
  });

  root.querySelectorAll("[data-sec-hl-scope][data-sec-id]").forEach(scopeEl => {
    scopeEl.querySelectorAll("mark.sec-hl-mark").forEach(m => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
    });
    scopeEl.normalize();

    const key = `${scopeEl.dataset.secId}::${scopeEl.dataset.secHlScope}`;
    const list = byKey.get(key);
    if (!list || !list.length) return;

    const sorted = [...list].sort((a, b) => (b.start || 0) - (a.start || 0));
    for (const hl of sorted) {
      const nodes = getSecVisibleTextNodes(scopeEl);
      const cfg = SEC_HIGHLIGHT_COLORS[hl.color] || SEC_HIGHLIGHT_COLORS.yellow;
      const hasComment = !!(hl.comment && hl.comment.trim());
      let acc = 0;
      const slices = [];
      for (const node of nodes) {
        const len = node.nodeValue.length;
        const nStart = acc;
        const nEnd = acc + len;
        const s = Math.max(hl.start, nStart) - nStart;
        const e = Math.min(hl.end, nEnd) - nStart;
        if (e > s) slices.push({ node, s, e });
        acc = nEnd;
      }
      for (let i = slices.length - 1; i >= 0; i--) {
        const { node, s, e } = slices[i];
        if (!node.isConnected) continue;
        const mark = document.createElement("mark");
        mark.className = `sec-hl-mark${hasComment ? " has-comment" : ""}`;
        mark.dataset.secHlId = hl.id;
        mark.style.backgroundColor = cfg.bg;
        if (hasComment) mark.title = hl.comment;
        const target = s > 0 ? node.splitText(s) : node;
        if (e - s < target.nodeValue.length) target.splitText(e - s);
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }
  });
}

function clearSectionPendingSelection() {
  APP.pendingSecSelection = null;
  renderSectionSelectionPopover();
}

function getSecPopoverOffset() {
  try {
    const raw = localStorage.getItem("paperdash-sec-popover-offset");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.dx === "number" && typeof parsed?.dy === "number" &&
      Number.isFinite(parsed.dx) && Number.isFinite(parsed.dy)) {
      return parsed;
    }
  } catch (_) { }
  return null;
}

function saveSecPopoverOffset(dx, dy) {
  try {
    localStorage.setItem("paperdash-sec-popover-offset", JSON.stringify({
      dx: Math.round(dx),
      dy: Math.round(dy)
    }));
  } catch (_) { }
}

function renderSectionSelectionPopover() {
  const pop = document.getElementById("sec-selection-popover");
  if (!pop) return;
  const pending = APP.pendingSecSelection;
  const modal = document.getElementById("sec-highlight-modal");
  const modalOpen = modal && !modal.classList.contains("hidden");
  if (APP.activeTab !== "sections" || !pending || modalOpen) {
    pop.classList.add("hidden");
    pop.classList.remove("flex");
    pop.innerHTML = "";
    return;
  }

  const curColor = APP.secHighlightColor || "yellow";
  const swatches = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = curColor === k;
    return `<button type="button" onclick="commitSectionHighlight(false, '${k}')" title="Grifar em ${cfg.label}" aria-label="Grifar em ${cfg.label}" class="w-6 h-6 rounded-full border-2 transition hover:scale-110 ${active ? 'border-slate-900 dark:border-white ring-2 ring-brand-500/30' : 'border-white dark:border-slate-800 shadow-sm'}" style="background:${cfg.swatch}"></button>`;
  }).join("");

  pop.innerHTML = `
    <div class="flex items-center gap-1.5">${swatches}</div>
    <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
    <button type="button" onclick="commitSectionHighlight(true)" title="Grifar e adicionar comentário" aria-label="Grifar e adicionar comentário"
      class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-600 hover:bg-brand-700 text-white transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
    </button>
    <button type="button" onclick="window.getSelection()?.removeAllRanges(); clearSectionPendingSelection()" title="Cancelar seleção" aria-label="Cancelar seleção"
      class="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
    </button>
  `;

  pop.classList.remove("hidden");
  pop.classList.add("flex");
  const rect = pending.anchorRect;
  if (!rect) return;
  const popW = pop.offsetWidth || 220;
  const popH = pop.offsetHeight || 38;
  const savedOff = getSecPopoverOffset();
  let left = savedOff ? (rect.right + savedOff.dx) : (rect.right + 8);
  left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
  let top = savedOff ? (rect.top + savedOff.dy) : (rect.top - popH - 10);
  if (!savedOff && top < 12) top = Math.min(window.innerHeight - popH - 12, rect.bottom + 10);
  top = Math.max(12, Math.min(window.innerHeight - popH - 12, top));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function captureSectionSelectionForHighlight() {
  if (APP.activeTab !== "sections" || !APP.currentPaper || !APP.currentUserState) return;
  const modal = document.getElementById("sec-highlight-modal");
  if (modal && !modal.classList.contains("hidden")) return;

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const range = sel.getRangeAt(0);
  const commonEl = range.commonAncestorContainer.nodeType === 3
    ? range.commonAncestorContainer.parentElement
    : range.commonAncestorContainer;
  if (!commonEl || commonEl.closest("input, textarea, select, [contenteditable]")) return;
  const scopeEl = commonEl.closest("[data-sec-hl-scope][data-sec-id]");
  if (!scopeEl) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const offsets = computeSecRangeOffsets(scopeEl, range);
  if (!offsets) return;

  const rects = range.getClientRects();
  const r = (rects && rects.length) ? rects[rects.length - 1] : range.getBoundingClientRect();
  APP.pendingSecSelection = {
    secId: scopeEl.dataset.secId,
    scope: scopeEl.dataset.secHlScope,
    start: offsets.start,
    end: offsets.end,
    text,
    anchorRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  };
  renderSectionSelectionPopover();
}

async function commitSectionHighlight(openComment = false, colorOverride = null) {
  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) return;
  const color = (colorOverride && SEC_HIGHLIGHT_COLORS[colorOverride])
    ? colorOverride
    : (APP.secHighlightColor || "yellow");
  APP.secHighlightColor = color;

  if (openComment) {
    APP.editingSecHighlightId = null;
    openSectionHighlightModalWithData({
      isNew: true,
      secId: pending.secId,
      text: pending.text,
      color,
      comment: ""
    });
    return;
  }

  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  const item = {
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color,
    comment: "",
    createdAt: new Date().toISOString()
  };
  APP.currentUserState.section_highlights.push(item);
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  renderSectionSelectionPopover();
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  await persistUserState(APP.currentUserState);
  showToast("Trecho marcado.", "success");
}

function renderSectionHighlightModalColors() {
  const el = document.getElementById("sec-hl-color-picker");
  if (!el) return;
  el.innerHTML = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = (APP.editingSecHighlightColor || "yellow") === k;
    return `<button type="button" onclick="APP.editingSecHighlightColor='${k}'; renderSectionHighlightModalColors();" title="${cfg.label}" class="px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}"><span class="w-3 h-3 rounded-full" style="background:${cfg.swatch}"></span><span>${cfg.label}</span></button>`;
  }).join("");
}

function openSectionHighlightModalWithData({ isNew, secId, text, color, comment }) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  document.getElementById("sec-hl-modal-title").textContent = isNew ? "Novo grifo com comentário" : "Marcação na Seção";
  document.getElementById("sec-hl-modal-meta").textContent = sec?.title ? sec.title : (secId || "");
  document.getElementById("sec-hl-quote").textContent = `"${text}"`;
  document.getElementById("sec-hl-comment").value = comment || "";
  document.getElementById("sec-hl-delete-btn").classList.toggle("hidden", isNew);
  APP.editingSecHighlightColor = color || "yellow";
  renderSectionHighlightModalColors();
  openModal("sec-highlight-modal");
  renderSectionSelectionPopover();
  setTimeout(() => document.getElementById("sec-hl-comment")?.focus(), 20);
}

function openSectionHighlightModal(hlId) {
  const list = APP.currentUserState?.section_highlights || [];
  const hl = list.find(h => h.id === hlId);
  if (!hl) return;
  APP.editingSecHighlightId = hl.id;
  openSectionHighlightModalWithData({
    isNew: false,
    secId: hl.secId,
    text: hl.text,
    color: hl.color || "yellow",
    comment: hl.comment || ""
  });
}

async function saveSectionHighlightModal() {
  const commentVal = (document.getElementById("sec-hl-comment")?.value || "").trim();
  const colorVal = APP.editingSecHighlightColor || "yellow";

  if (APP.editingSecHighlightId) {
    const hl = (APP.currentUserState?.section_highlights || []).find(h => h.id === APP.editingSecHighlightId);
    if (!hl) { closeModal("sec-highlight-modal"); return; }
    hl.color = colorVal;
    hl.comment = commentVal;
    APP.editingSecHighlightId = null;
    await persistUserState(APP.currentUserState);
    applySectionHighlightsToDOM(document.getElementById("main-content"));
    closeModal("sec-highlight-modal");
    showToast("Marcação atualizada.", "success");
    return;
  }

  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) {
    closeModal("sec-highlight-modal");
    return;
  }
  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  APP.currentUserState.section_highlights.push({
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color: colorVal,
    comment: commentVal,
    createdAt: new Date().toISOString()
  });
  APP.secHighlightColor = colorVal;
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  renderSectionSelectionPopover();
  closeModal("sec-highlight-modal");
  showToast("Marcação e comentário salvos.", "success");
}

async function deleteEditingSectionHighlight() {
  if (!APP.editingSecHighlightId || !APP.currentUserState) return;
  const list = APP.currentUserState.section_highlights || [];
  const idx = list.findIndex(h => h.id === APP.editingSecHighlightId);
  if (idx < 0) return;
  list.splice(idx, 1);
  APP.editingSecHighlightId = null;
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  closeModal("sec-highlight-modal");
  showToast("Marcação removida.", "info");
}

function bindSectionHighlightEvents() {
  if (window._secHighlightEventsBound) return;
  window._secHighlightEventsBound = true;
  let isPointerDown = false;
  const main = document.getElementById("main-content");
  if (main) {
    main.addEventListener("mousedown", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    });
    main.addEventListener("touchstart", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    }, { passive: true });
    main.addEventListener("click", (e) => {
      if (APP.activeTab !== "sections") return;
      const mark = e.target.closest("mark.sec-hl-mark[data-sec-hl-id]");
      if (!mark) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      e.stopPropagation();
      openSectionHighlightModal(mark.dataset.secHlId);
    });
  }
  const onRelease = (delay) => {
    if (APP.activeTab !== "sections") return;
    isPointerDown = false;
    setTimeout(captureSectionSelectionForHighlight, delay);
  };
  document.addEventListener("mouseup", () => onRelease(10));
  document.addEventListener("touchend", () => onRelease(60), { passive: true });
  document.addEventListener("touchcancel", () => { isPointerDown = false; });
  document.addEventListener("selectionchange", () => {
    if (APP.activeTab !== "sections") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      if (APP.pendingSecSelection) clearSectionPendingSelection();
      return;
    }
    if (!isPointerDown) return;
  });
  document.addEventListener("mousedown", (e) => {
    const pop = document.getElementById("sec-selection-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target)) {
      clearSectionPendingSelection();
    }
  });

  const popEl = document.getElementById("sec-selection-popover");
  if (popEl) {
    let popDrag = null;
    let suppressClickUntil = 0;

    popEl.addEventListener("click", (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    popEl.addEventListener("dragstart", (e) => e.preventDefault());

    popEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();
      const r = popEl.getBoundingClientRect();
      popDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origLeft: r.left,
        origTop: r.top,
        dragging: false
      };
    });

    window.addEventListener("pointermove", (e) => {
      if (!popDrag || e.pointerId !== popDrag.pointerId) return;
      const dx = e.clientX - popDrag.startX;
      const dy = e.clientY - popDrag.startY;
      if (!popDrag.dragging) {
        if (Math.hypot(dx, dy) < 5) return;
        popDrag.dragging = true;
        popEl.style.cursor = "grabbing";
        try { popEl.setPointerCapture(e.pointerId); } catch (_) { }
      }
      const popW = popEl.offsetWidth || 220;
      const popH = popEl.offsetHeight || 38;
      const nextLeft = Math.max(12, Math.min(window.innerWidth - popW - 12, popDrag.origLeft + dx));
      const nextTop = Math.max(12, Math.min(window.innerHeight - popH - 12, popDrag.origTop + dy));
      popEl.style.left = `${Math.round(nextLeft)}px`;
      popEl.style.top = `${Math.round(nextTop)}px`;
    }, true);

    const endPopDrag = (e) => {
      if (!popDrag || e.pointerId !== popDrag.pointerId) return;
      const st = popDrag;
      popDrag = null;
      popEl.style.cursor = "";
      try { popEl.releasePointerCapture(e.pointerId); } catch (_) { }
      if (!st.dragging) return;
      suppressClickUntil = Date.now() + 250;
      const rect = APP.pendingSecSelection?.anchorRect;
      if (rect) {
        const curLeft = parseFloat(popEl.style.left) || st.origLeft;
        const curTop = parseFloat(popEl.style.top) || st.origTop;
        saveSecPopoverOffset(curLeft - rect.right, curTop - rect.top);
      }
    };
    window.addEventListener("pointerup", endPopDrag, true);
    window.addEventListener("pointercancel", endPopDrag, true);
  }
}

function toggleDeepDiveOpen(ddId) {
  const nextOpen = !APP.openDeepDives[ddId];
  APP.openDeepDives[ddId] = nextOpen;
  const wrap = document.getElementById(`dd-collapse-${ddId}`);
  const chev = document.getElementById(`dd-chevron-${ddId}`);
  const btn = document.getElementById(`dd-toggle-btn-${ddId}`);
  if (wrap) wrap.setAttribute("data-open", nextOpen ? "true" : "false");
  if (chev) chev.style.transform = nextOpen ? "rotate(180deg)" : "";
  if (btn) {
    btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    btn.setAttribute("title", nextOpen ? "Recolher" : "Expandir");
    btn.setAttribute("aria-label", nextOpen ? "Recolher" : "Expandir");
  }
  const stackWrap = wrap?.closest(`[data-dd-stack="${ddId}"]`);
  if (stackWrap) {
    const count = Number(stackWrap.dataset.stackCount || 0);
    stackWrap.style.marginBottom = nextOpen ? "0px" : `${count * 5}px`;
    stackWrap.style.marginRight = nextOpen ? "0px" : `${count * 4}px`;
    stackWrap.querySelectorAll(":scope > [data-dd-stack-layer='1']").forEach(layer => {
      layer.style.display = nextOpen ? "none" : "";
    });
  }
}

function toggleAllSections() {
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const nextOpen = !anyOpen;
  sections.forEach(s => {
    APP.openSections[s.id] = nextOpen;
    applySectionCardOpenUI(s.id, nextOpen);
  });
  updateToggleAllSectionsButton();
}

function buildDeepDiveChildrenMap(deepDives) {
  const list = Array.isArray(deepDives) ? deepDives : [];
  const validIds = new Set(list.map(d => d.id));
  const byParent = new Map();
  byParent.set("", []);
  list.forEach(d => {
    const p = (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(d);
  });
  return byParent;
}

function getDeepDiveDescendantIds(deepDives, rootId) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return visited;
}

function flattenDeepDiveTreeForSelect(deepDives, excludeIds = new Set()) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const out = [];
  const visited = new Set();
  const walk = (parentId, depth) => {
    const list = byParent.get(parentId) || [];
    for (const d of list) {
      if (visited.has(d.id) || excludeIds.has(d.id)) continue;
      visited.add(d.id);
      out.push({ dd: d, depth });
      walk(d.id, depth + 1);
    }
  };
  walk("", 0);
  return out;
}

function countDeepDiveDescendants(byParent, rootId) {
  let count = 0;
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    count++;
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return count;
}

function renderSectionDeepDiveCard(sec, dd, siblings, ddIdx, byParent, depth = 0) {
  const ddOpen = !!APP.openDeepDives[dd.id];
  const children = byParent.get(dd.id) || [];
  const childCount = children.length;
  const totalDescendants = countDeepDiveDescendants(byParent, dd.id);
  const stackCount = Math.min(totalDescendants, 3);
  const canReorder = siblings.length > 1;
  const secIdEsc = escapeHtml(sec.id);
  const ddIdEsc = escapeHtml(dd.id);

  let stackLayers = "";
  for (let k = stackCount; k >= 1; k--) {
    const opacity = (1 - (k - 1) * 0.16).toFixed(2);
    stackLayers += `<div aria-hidden="true" data-dd-stack-layer="1" class="pointer-events-none absolute rounded-xl border border-slate-300/90 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-800/80" style="inset:0; transform:translate(${k * 4}px, ${k * 4}px); z-index:${5 - k}; opacity:${opacity}; ${ddOpen ? "display:none;" : ""}"></div>`;
  }

  const cardInner = `
    <div data-dd-card="${ddIdEsc}" style="position:relative; z-index:10;" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition"
      ${canReorder ? `ondragover="onDeepDiveDragOver(event, '${secIdEsc}')" ondragleave="onDeepDiveDragLeave(event)" ondrop="onDeepDiveDrop(event, '${secIdEsc}', '${ddIdEsc}')"` : ""}>
      <div class="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2"
        ${canReorder ? `draggable="true" ondragstart="onDeepDiveDragStart(event, '${secIdEsc}', '${ddIdEsc}')" ondragend="onDeepDiveDragEnd()"` : ""}>
        <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" class="flex-1 min-w-0 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 py-0.5">
          <span class="truncate">${escapeHtml(dd.title)}</span>
        </button>
        <div class="flex items-center gap-1 shrink-0">
          ${canReorder ? `
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', -1)" ${ddIdx === 0 ? "disabled" : ""} style="${ddIdx === 0 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para cima" aria-label="Mover para cima"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
            </button>
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', 1)" ${ddIdx === siblings.length - 1 ? "disabled" : ""} style="${ddIdx === siblings.length - 1 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para baixo" aria-label="Mover para baixo"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          ` : ""}
          <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', '${ddIdEsc}')" title="Editar aprofundamento" aria-label="Editar aprofundamento"
            class="p-1 rounded-md text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button type="button" onclick="deleteSectionDeepDive('${secIdEsc}', '${ddIdEsc}')" title="Excluir aprofundamento" aria-label="Excluir aprofundamento"
            class="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
          ${totalDescendants > 0 ? `
            <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')"
              title="${totalDescendants} ${totalDescendants === 1 ? 'aprofundamento aninhado' : 'aprofundamentos aninhados'}"
              aria-label="${totalDescendants} filhos"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none bg-brand-100 dark:bg-brand-950/80 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-200/70 dark:hover:bg-brand-900/70 transition">
              +${totalDescendants}
            </button>
          ` : ""}
          <button id="dd-toggle-btn-${ddIdEsc}" type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" title="${ddOpen ? 'Recolher' : 'Expandir'}" aria-label="${ddOpen ? 'Recolher' : 'Expandir'}" aria-expanded="${ddOpen ? 'true' : 'false'}"
            class="p-1 rounded-md text-brand-600 dark:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg id="dd-chevron-${ddIdEsc}" class="w-4 h-4 transition-transform duration-200" style="${ddOpen ? 'transform:rotate(180deg);' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
          </button>
        </div>
      </div>
      <div id="dd-collapse-${ddIdEsc}" class="section-collapse-wrap" data-open="${ddOpen ? 'true' : 'false'}">
        <div class="section-collapse-inner">
          <div data-sec-id="${secIdEsc}" data-sec-hl-scope="dd-${ddIdEsc}" class="p-4 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderDeepDiveContent(dd.content)}</div>
          ${childCount > 0 ? `
            <div class="px-4 pb-5 pt-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
              <div class="flex items-center justify-end gap-2 pl-1">
                <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', null, '${ddIdEsc}')"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 hover:bg-brand-50 dark:hover:bg-brand-950/60 text-slate-600 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-slate-200 dark:border-slate-700 transition">
                  + Novo
                </button>
              </div>
              <div class="pl-3 ml-1 border-l-2 border-brand-300/70 dark:border-brand-700/60 space-y-2.5">
                ${children.map((child, cIdx) => renderSectionDeepDiveCard(sec, child, children, cIdx, byParent, depth + 1)).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    </div>
  `;

  if (stackCount > 0) {
    return `
      <div data-dd-stack="${ddIdEsc}" data-stack-count="${stackCount}" class="relative" style="isolation:isolate; margin-bottom:${ddOpen ? 0 : stackCount * 5}px; margin-right:${ddOpen ? 0 : stackCount * 4}px;">
        ${stackLayers}
        ${cardInner}
      </div>
    `;
  }
  return cardInner;
}

function buildSectionsHTML() {
  const sections = [...(APP.currentPaper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const statusMap = {
    todo: { label: "A ler", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
    reading: { label: "Lendo", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
    understood: { label: "Entendido", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
    review: { label: "Revisar", cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" }
  };

  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;

  const stMap = APP.currentUserState?.section_status || {};
  const totalSec = sections.length;
  const understoodSec = sections.filter(s => stMap[s.id] === "understood").length;
  const targetPctSec = totalSec ? (understoodSec / totalSec) * 100 : 0;
  const animMatch = APP.progressAnim?.paperId === APP.currentPaper?.paper_id;
  const curLeadPct = animMatch ? APP.progressAnim.leadPct : targetPctSec;
  const curBarPct = animMatch ? APP.progressAnim.currentPct : targetPctSec;

  return `
    <div class="space-y-4">
      ${sections.length ? `
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div id="sections-progress-wrap" data-visible="${APP.headerCollapsed ? 'true' : 'false'}"
            class="sections-progress-wrap flex items-center gap-2 flex-1 max-w-md text-xs">
            <span class="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">Progresso:</span>
            <div class="relative flex-1 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div id="sections-progress-lead" class="absolute inset-y-0 left-0 bg-indigo-300 dark:bg-brand-200/80 rounded-full" style="width: ${curLeadPct.toFixed(2)}%"></div>
              <div id="sections-progress-bar" class="absolute inset-y-0 left-0 bg-brand-600 dark:bg-brand-500 rounded-full" style="width: ${curBarPct.toFixed(2)}%"></div>
            </div>
            <span id="sections-progress-text" class="font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">${Math.round(curBarPct)}% (${understoodSec}/${totalSec})</span>
          </div>
          <button id="sections-toggle-all-btn" onclick="toggleAllSections()" class="ml-auto px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg>
            <span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>
          </button>
        </div>
      ` : ""}
      ${sections.map(sec => {
    const st = APP.currentUserState?.section_status?.[sec.id] || "todo";
    const isOpen = APP.openSections[sec.id] !== false;
    const vaultCount = (APP.currentPaper.technical_vault || []).filter(v => v.section_ref === sec.id).length;
    const qaCount = (APP.currentPaper.qa_log || []).filter(q => q.section_ref === sec.id).length;
    const deepDives = sec.deep_dive || [];

    return `
          <div id="section-card-${escapeHtml(sec.id)}" class="section-card-floating rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/70 overflow-hidden">
            <div id="section-header-${escapeHtml(sec.id)}" class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-b from-white via-slate-50/80 to-slate-100/50 dark:from-slate-800/60 dark:via-slate-800/40 dark:to-slate-900/40 border-slate-200/70 dark:border-slate-800 ${isOpen ? 'border-b' : ''}">
              <button id="section-toggle-btn-${escapeHtml(sec.id)}" onclick="toggleSectionOpen('${escapeHtml(sec.id)}')" aria-expanded="${isOpen ? 'true' : 'false'}" class="flex items-center gap-2.5 text-left min-w-0 flex-1">
                <svg id="section-chevron-${escapeHtml(sec.id)}" class="w-4 h-4 text-slate-400 shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(sec.title)}</h3>
              </button>

              <div class="flex flex-wrap items-center gap-2">
                ${sec.page ? `<button onclick="jumpToPdfPage(${Number(sec.page)})" title="Abrir página ${Number(sec.page)} no leitor de PDF" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/40 dark:hover:text-brand-300 transition">p. ${Number(sec.page)}</button>` : ""}
                ${vaultCount ? `<button onclick="jumpToVaultBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition">${vaultCount} item(ns) técnico(s)</button>` : ""}
                ${qaCount ? `<button onclick="jumpToQaBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition">${qaCount} dúvida(s)</button>` : ""}

                <button onclick="openSectionEditModal('${escapeHtml(sec.id)}')" title="Editar texto da seção" aria-label="Editar texto da seção"
                  class="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>

                <select onchange="updateSectionStatus('${escapeHtml(sec.id)}', this.value)" class="px-2.5 py-1 rounded-lg text-xs font-semibold border-0 outline-none cursor-pointer ${statusMap[st].cls}">
                  ${Object.entries(statusMap).map(([k, info]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${info.label}</option>`).join("")}
                </select>
              </div>
            </div>

            <div id="section-collapse-${escapeHtml(sec.id)}" class="section-collapse-wrap" data-open="${isOpen ? 'true' : 'false'}">
              <div class="section-collapse-inner">
                <div class="p-4 sm:p-5 space-y-4">
                  <p data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="summary" class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(sec.summary)}</p>

                  ${(sec.key_points || []).length ? `
                    <div class="space-y-1.5">
                      <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Pontos-Chave</div>
                      <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        ${sec.key_points.map((kp, kpIdx) => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-1">•</span><span data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="kp-${kpIdx}">${renderRichText(kp)}</span></li>`).join("")}
                      </ul>
                    </div>
                  ` : ""}

                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Aprofundamentos (${deepDives.length})</span>
                      <button type="button" onclick="openDeepDiveEditModal('${escapeHtml(sec.id)}', null)"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                        <span>Novo</span>
                      </button>
                    </div>
                    ${(() => {
      if (!deepDives.length) {
        return `<div class="text-xs text-slate-400 italic">Nenhum aprofundamento ainda. Clique em "+ Novo" ou use um patch no chat para adicionar detalhes desta seção.</div>`;
      }
      const byParent = buildDeepDiveChildrenMap(deepDives);
      const roots = byParent.get("") || [];
      return roots.map((dd, ddIdx) => renderSectionDeepDiveCard(sec, dd, roots, ddIdx, byParent, 0)).join("");
    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
  }).join("")}
    </div>
  `;
}

async function updateSectionStatus(secId, status) {
  APP.currentUserState.section_status[secId] = status;
  await persistUserState(APP.currentUserState);
  renderHeader();
  renderActiveModule();
}

function openSectionEditModal(secId) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;

  APP.editingSectionId = sec.id;
  APP.sectionEditActiveField = "section-edit-summary";

  document.getElementById("section-edit-id-badge").textContent = sec.id;
  document.getElementById("section-edit-title").value = sec.title || "";
  document.getElementById("section-edit-summary").value = sec.summary || "";
  document.getElementById("section-edit-keypoints").value = (sec.key_points || []).join("\n");

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("section-edit-glossary-wrap");
  const chipsEl = document.getElementById("section-edit-glossary-chips");

  if (glossaryTerms.length) {
    wrap.classList.remove("hidden");
    chipsEl.innerHTML = glossaryTerms.map(g => `
      <button type="button" onclick="insertTextInSectionEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
        title="${escapeHtml(g.display || g.term)}"
        class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
        ${escapeHtml(g.term)}
      </button>
    `).join("");
  } else {
    wrap.classList.add("hidden");
    chipsEl.innerHTML = "";
  }

  updateSectionEditPreview();
  openModal("section-edit-modal");
  requestAnimationFrame(() => {
    const modal = document.getElementById("section-edit-modal");
    initTypingRiseMirrors(modal);
  });
}

function getActiveSectionEditorField() {
  const id = APP.sectionEditActiveField || "section-edit-summary";
  return document.getElementById(id) || document.getElementById("section-edit-summary");
}

function insertTextInSectionEditor(snippet) {
  const el = getActiveSectionEditorField();
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateSectionEditPreview();
}

function insertLatexInSectionEditor(prefix, suffix, placeholder) {
  const el = getActiveSectionEditorField();
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateSectionEditPreview();
}

function updateSectionEditPreview() {
  const previewEl = document.getElementById("section-edit-preview");
  if (!previewEl) return;
  const summary = document.getElementById("section-edit-summary")?.value || "";
  const rawPoints = document.getElementById("section-edit-keypoints")?.value || "";
  const points = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!summary.trim() && !points.length) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }

  previewEl.innerHTML = `
    ${summary.trim() ? `<p>${renderRichText(summary)}</p>` : ""}
    ${points.length ? `
      <ul class="space-y-1.5">
        ${points.map(kp => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-0.5">•</span><span>${renderRichText(kp)}</span></li>`).join("")}
      </ul>
    ` : ""}
  `;
}

async function saveSectionEdit() {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingSectionId);
  if (!sec) return;

  const titleVal = document.getElementById("section-edit-title").value.trim();
  const summaryVal = document.getElementById("section-edit-summary").value.trim();
  const rawPoints = document.getElementById("section-edit-keypoints").value;
  const pointsVal = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!titleVal) {
    showToast("O título da seção não pode ficar vazio.", "error");
    return;
  }

  sec.title = titleVal;
  sec.summary = summaryVal;
  sec.key_points = pointsVal;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição da seção no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("section-edit-modal");
  APP.editingSectionId = null;
  renderActiveModule();
  showToast("Texto da seção atualizado.", "success");
}

let _ddPreviewTimer = null;

function openDeepDiveEditModal(secId, ddId = null, defaultParentId = null) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;
  const deepDives = sec.deep_dive || [];
  const existing = ddId ? deepDives.find(d => d.id === ddId) : null;

  APP.editingDeepDiveSecId = sec.id;
  APP.editingDeepDiveId = existing ? existing.id : null;

  const headingEl = document.getElementById("dd-edit-modal-heading");
  const badgeEl = document.getElementById("dd-edit-id-badge");
  const titleEl = document.getElementById("dd-edit-title");
  const parentEl = document.getElementById("dd-edit-parent");
  const contentEl = document.getElementById("dd-edit-content");
  const delBtn = document.getElementById("dd-edit-delete-btn");

  if (headingEl) headingEl.textContent = existing ? "Editar Aprofundamento" : "Novo Aprofundamento";
  if (badgeEl) badgeEl.textContent = existing ? `${sec.id} / ${existing.id}` : `${sec.id} / novo`;
  if (titleEl) titleEl.value = existing ? (existing.title || "") : "";
  if (contentEl) contentEl.value = existing ? (existing.content || "") : "";
  if (delBtn) delBtn.classList.toggle("hidden", !existing);

  if (parentEl) {
    const exclude = new Set();
    if (existing) {
      exclude.add(existing.id);
      getDeepDiveDescendantIds(deepDives, existing.id).forEach(id => exclude.add(id));
    }
    const candidates = flattenDeepDiveTreeForSelect(deepDives, exclude);
    parentEl.innerHTML = `<option value="">Nenhum (nível principal)</option>` + candidates.map(({ dd, depth }) => {
      const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
      return `<option value="${escapeHtml(dd.id)}">${prefix}${escapeHtml(dd.title || dd.id)}</option>`;
    }).join("");
    const selectedParent = existing ? (existing.parentId || "") : (defaultParentId || "");
    parentEl.value = (!exclude.has(selectedParent) && deepDives.some(d => d.id === selectedParent)) ? selectedParent : "";
  }

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("dd-edit-glossary-wrap");
  const chipsEl = document.getElementById("dd-edit-glossary-chips");
  if (wrap && chipsEl) {
    if (glossaryTerms.length) {
      wrap.classList.remove("hidden");
      chipsEl.innerHTML = glossaryTerms.map(g => `
        <button type="button" onclick="insertTextInDeepDiveEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
          title="${escapeHtml(g.display || g.term)}"
          class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
          ${escapeHtml(g.term)}
        </button>
      `).join("");
    } else {
      wrap.classList.add("hidden");
      chipsEl.innerHTML = "";
    }
  }

  updateDeepDiveEditPreview();
  openModal("deep-dive-edit-modal");

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddDirtySinceOpen = false;
  APP._ddAutoSaveTimer = setInterval(() => {
    const modalEl = document.getElementById("deep-dive-edit-modal");
    if (!modalEl || modalEl.classList.contains("hidden")) {
      clearInterval(APP._ddAutoSaveTimer);
      APP._ddAutoSaveTimer = null;
      if (APP._ddDirtySinceOpen) {
        APP._ddDirtySinceOpen = false;
        renderActiveModule();
      }
      return;
    }
    saveDeepDiveEdit(true);
  }, 1000);

  requestAnimationFrame(() => {
    const modal = document.getElementById("deep-dive-edit-modal");
    initTypingRiseMirrors(modal);
    if (contentEl && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(contentEl, true);
    }
  });
}

function insertTextInDeepDiveEditor(snippet) {
  const el = document.getElementById("dd-edit-content");
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateDeepDiveEditPreview();
}

function insertLatexInDeepDiveEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("dd-edit-content");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateDeepDiveEditPreview();
}

function scheduleDeepDiveEditPreview() {
  clearTimeout(_ddPreviewTimer);
  _ddPreviewTimer = setTimeout(updateDeepDiveEditPreview, 140);
}

function updateDeepDiveEditPreview() {
  const previewEl = document.getElementById("dd-edit-preview");
  if (!previewEl) return;
  const content = document.getElementById("dd-edit-content")?.value || "";
  if (!content.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = renderDeepDiveContent(content);
  hydrateMarkdownAssets(previewEl);
}

function resetDeepDiveImageDraft() {
  APP._ddImgDraft = {
    items: [],
    sizePct: 60,
    sizeEdited: false,
    align: "center",
    layout: "stack",
    urlInput: ""
  };
}

function openDeepDiveImageModal() {
  resetDeepDiveImageDraft();
  renderDeepDiveImageModal();
  openModal("dd-image-modal");
}

function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Erro ao ler imagem."));
    reader.readAsDataURL(file);
  });
}

async function handleDeepDiveImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith("image/"));
  if (!files.length) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();

  for (const file of files) {
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const baseName = String(file.name || "Imagem").replace(/\.[^.]+$/, "");
      APP._ddImgDraft.items.push({
        id: `ddimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        alt: baseName || "Imagem",
        dataUrl,
        externalUrl: null,
        mime: file.type || "image/png"
      });
    } catch (err) {
      console.warn("Erro ao carregar imagem:", err);
    }
  }

  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function addDeepDiveImageUrl() {
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const inp = document.getElementById("dd-img-url-input");
  const url = (inp?.value || "").trim();
  if (!url) {
    showToast("Informe uma URL de imagem válida.", "info");
    inp?.focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    showToast("A URL precisa começar com http:// ou https://.", "error");
    inp?.focus();
    return;
  }
  APP._ddImgDraft.items.push({
    id: `ddurl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    alt: "Imagem",
    dataUrl: url,
    externalUrl: url,
    mime: ""
  });
  APP._ddImgDraft.urlInput = "";
  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function removeDeepDiveImageDraftItem(idx) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.items.splice(idx, 1);
  renderDeepDiveImageModal();
}

function updateDeepDiveImageAlt(idx, val) {
  if (!APP._ddImgDraft?.items?.[idx]) return;
  APP._ddImgDraft.items[idx].alt = val;
}

function setDeepDiveImageLayout(layout) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.layout = layout === "row" ? "row" : "stack";
  if (APP._ddImgDraft.layout === "row" && APP._ddImgDraft.items.length >= 2 && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function setDeepDiveImageAlign(align) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.align = ["left", "center", "right"].includes(align) ? align : "center";
  renderDeepDiveImageModal();
}

function setDeepDiveImageSize(pct, fromSlider = false) {
  if (!APP._ddImgDraft) return;
  const clamped = Math.max(15, Math.min(100, Math.round(Number(pct) || 60)));
  APP._ddImgDraft.sizePct = clamped;
  APP._ddImgDraft.sizeEdited = true;
  if (fromSlider) {
    const lbl = document.getElementById("dd-img-size-label");
    if (lbl) lbl.textContent = `${clamped}%`;
    const preview = document.getElementById("dd-img-live-preview");
    if (preview) {
      preview.querySelectorAll("img").forEach(img => { img.style.width = `${clamped}%`; });
    }
    return;
  }
  renderDeepDiveImageModal();
}

function renderDeepDiveImageModal() {
  const body = document.getElementById("dd-image-modal-body");
  if (!body) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const d = APP._ddImgDraft;
  const isRow = d.layout === "row" && d.items.length > 1;
  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");

  const presets = [
    { label: "Pequena (25%)", val: 25 },
    { label: "Média (50%)", val: 50 },
    { label: "Grande (75%)", val: 75 },
    { label: "Total (100%)", val: 100 }
  ];

  const previewInner = d.items.length
    ? (isRow
      ? `<div class="dd-img-row ${alignClass}">${d.items.map(it => `<img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" />`).join("")}</div>`
      : d.items.map(it => `<div class="dd-img-wrap ${alignClass}"><img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" /></div>`).join(""))
    : `<div class="py-5 text-center text-xs text-slate-400 italic">Adicione uma ou mais imagens acima para visualizar como ficará no texto.</div>`;

  body.innerHTML = `
    <input id="dd-img-file-input" type="file" accept="image/*" multiple class="hidden"
      onchange="handleDeepDiveImageFiles(this.files); this.value='';" />

    <div
      ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40');"
      ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40');"
      ondrop="event.preventDefault(); this.classList.remove('border-brand-500','bg-brand-50/40'); handleDeepDiveImageFiles(event.dataTransfer?.files);"
      class="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 text-center space-y-2 transition">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onclick="document.getElementById('dd-img-file-input')?.click()"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Escolher imagem(ns)</span>
        </button>
      </div>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        Selecione uma ou várias imagens, arraste aqui ou cole com <strong>Ctrl+V</strong>.
      </p>
      <div class="flex items-center gap-2 pt-1 max-w-md mx-auto">
        <input id="dd-img-url-input" type="url" value="${escapeHtml(d.urlInput || '')}"
          placeholder="Ou cole uma URL (https://...)"
          oninput="if(APP._ddImgDraft) APP._ddImgDraft.urlInput=this.value;"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addDeepDiveImageUrl();}"
          class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
        <button type="button" onclick="addDeepDiveImageUrl()"
          class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition shrink-0">
          + URL
        </button>
      </div>
    </div>

    ${d.items.length ? `
      <div class="space-y-1.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Imagens selecionadas (${d.items.length})
        </div>
        <div class="space-y-1.5 max-h-36 overflow-y-auto pr-1">
          ${d.items.map((it, idx) => `
            <div class="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <img src="${escapeHtml(it.dataUrl)}" alt="" class="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900" />
              <input type="text" value="${escapeHtml(it.alt || '')}" placeholder="Descrição / texto alternativo"
                oninput="updateDeepDiveImageAlt(${idx}, this.value)"
                class="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
              <button type="button" onclick="removeDeepDiveImageDraftItem(${idx})" title="Remover imagem"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Posição no texto</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${[
      { id: "left", label: "Esquerda" },
      { id: "center", label: "Centro" },
      { id: "right", label: "Direita" }
    ].map(p => `
            <button type="button" onclick="setDeepDiveImageAlign('${p.id}')"
              class="px-2 py-1.5 rounded-lg text-xs font-semibold border transition ${d.align === p.id
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
              ${p.label}
            </button>
          `).join("")}
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Disposição</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" onclick="setDeepDiveImageLayout('stack')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'stack'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Empilhadas
          </button>
          <button type="button" onclick="setDeepDiveImageLayout('row')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'row'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Lado a lado
          </button>
        </div>
      </div>
    </div>

    <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tamanho ${d.layout === "row" && d.items.length > 1 ? "de cada imagem na linha" : "no texto"}</span>
        <span id="dd-img-size-label" class="text-xs font-bold tabular-nums text-brand-600 dark:text-brand-400">${d.sizePct}%</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${presets.map(pr => `
          <button type="button" onclick="setDeepDiveImageSize(${pr.val})"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${d.sizePct === pr.val
          ? 'bg-brand-600 text-white border-brand-600'
          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            ${pr.label}
          </button>
        `).join("")}
      </div>
      <input type="range" min="15" max="100" step="1" value="${d.sizePct}"
        oninput="setDeepDiveImageSize(this.value, true)"
        class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
    </div>

    <div class="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Pré-visualização</div>
      <div id="dd-img-live-preview" class="board-md text-xs text-slate-600 dark:text-slate-300">${previewInner}</div>
    </div>
  `;
}

async function insertImagesIntoDeepDiveEditor() {
  const d = APP._ddImgDraft;
  if (!d || !d.items.length) {
    showToast("Carregue pelo menos uma imagem antes de inserir.", "info");
    return;
  }

  const resolvedTags = [];
  for (const item of d.items) {
    let src = "";
    if (item.externalUrl) {
      src = item.externalUrl;
    } else if (item.dataUrl) {
      const assetId = item.id;
      if (typeof BoardEditor !== "undefined") {
        BoardEditor.assetCache.set(assetId, item.dataUrl);
      }
      if (DB.available) {
        try {
          await DB.saveBoardAsset({
            asset_id: assetId,
            data_url: item.dataUrl,
            mime: item.mime || "image/png",
            created_at: new Date().toISOString()
          });
        } catch (err) {
          console.warn("Aviso ao salvar imagem do aprofundamento no IndexedDB:", err);
        }
      }
      src = `pd-asset://${assetId}`;
    }
    if (!src) continue;
    const altSafe = escapeHtml(item.alt || "Imagem");
    resolvedTags.push(`<img src="${escapeHtml(src)}" alt="${altSafe}" style="width: ${d.sizePct}%;" />`);
  }

  if (!resolvedTags.length) return;

  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");
  let snippet = "";
  if (d.layout === "row" && resolvedTags.length > 1) {
    snippet = `<div class="dd-img-row ${alignClass}">\n  ${resolvedTags.join("\n  ")}\n</div>`;
  } else {
    snippet = resolvedTags.map(tag => `<div class="dd-img-wrap ${alignClass}">${tag}</div>`).join("\n");
  }

  closeModal("dd-image-modal");
  insertTextInDeepDiveEditor(`\n\n${snippet}\n\n`);
  const previewEl = document.getElementById("dd-edit-preview");
  if (previewEl) hydrateMarkdownAssets(previewEl);
}

function bindDeepDiveImageShortcuts() {
  if (window._ddImgShortcutsBound) return;
  window._ddImgShortcutsBound = true;

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "m") {
      const imgModal = document.getElementById("dd-image-modal");
      const ddModal = document.getElementById("deep-dive-edit-modal");
      if (imgModal && !imgModal.classList.contains("hidden")) {
        e.preventDefault();
        return;
      }
      if (ddModal && !ddModal.classList.contains("hidden")) {
        e.preventDefault();
        openDeepDiveImageModal();
        return;
      }
      if (APP.activeTab === "sections" && APP.currentPaper) {
        const anyModalOpen = Array.from(document.querySelectorAll('[id$="-modal"]')).some(el => !el.classList.contains("hidden"));
        if (anyModalOpen) return;
        e.preventDefault();
        let targetSec = null;
        let targetDd = null;
        for (const sec of (APP.currentPaper.sections || [])) {
          for (const dd of (sec.deep_dive || [])) {
            if (APP.openDeepDives?.[dd.id]) {
              targetSec = sec;
              targetDd = dd;
              break;
            }
          }
          if (targetDd) break;
        }
        if (targetSec && targetDd) {
          openDeepDiveEditModal(targetSec.id, targetDd.id);
          openDeepDiveImageModal();
        } else {
          showToast("Abra ou edite um aprofundamento para inserir imagens com Ctrl+M.", "info");
        }
      }
    }
  });

  document.addEventListener("paste", (e) => {
    const imgModal = document.getElementById("dd-image-modal");
    if (!imgModal || imgModal.classList.contains("hidden")) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items
      .filter(it => it.type && it.type.startsWith("image/"))
      .map(it => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length) {
      e.preventDefault();
      handleDeepDiveImageFiles(imgFiles);
    }
  });
}

async function saveDeepDiveEdit(isAutoSave = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingDeepDiveSecId);
  if (!sec) return;
  const titleVal = (document.getElementById("dd-edit-title")?.value || "").trim();
  const contentVal = (document.getElementById("dd-edit-content")?.value || "").trim();
  let parentVal = (document.getElementById("dd-edit-parent")?.value || "").trim() || null;
  if (!titleVal) {
    if (!isAutoSave) showToast("O título do tópico não pode ficar vazio.", "error");
    return;
  }

  sec.deep_dive = sec.deep_dive || [];
  let savedId = APP.editingDeepDiveId;
  let changed = false;
  if (savedId) {
    const forbidden = getDeepDiveDescendantIds(sec.deep_dive, savedId);
    forbidden.add(savedId);
    if (parentVal && (forbidden.has(parentVal) || !sec.deep_dive.some(d => d.id === parentVal))) {
      parentVal = null;
    }
    const idx = sec.deep_dive.findIndex(d => d.id === savedId);
    if (idx >= 0) {
      const prev = sec.deep_dive[idx];
      const updated = { ...prev, title: titleVal, content: contentVal };
      if (parentVal) updated.parentId = parentVal;
      else delete updated.parentId;
      if (prev.title !== updated.title || prev.content !== updated.content || (prev.parentId || null) !== (updated.parentId || null)) {
        sec.deep_dive[idx] = updated;
        changed = true;
      }
    } else {
      const item = { id: savedId, title: titleVal, content: contentVal };
      if (parentVal) item.parentId = parentVal;
      sec.deep_dive.push(item);
      changed = true;
    }
  } else {
    savedId = `dd_${Date.now().toString(36)}`;
    if (parentVal && !sec.deep_dive.some(d => d.id === parentVal)) parentVal = null;
    const item = { id: savedId, title: titleVal, content: contentVal };
    if (parentVal) item.parentId = parentVal;
    sec.deep_dive.push(item);
    APP.editingDeepDiveId = savedId;
    changed = true;
  }
  if (parentVal) {
    const byId = new Map(sec.deep_dive.map(d => [d.id, d]));
    let curId = parentVal;
    const seen = new Set();
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      APP.openDeepDives[curId] = true;
      curId = byId.get(curId)?.parentId || null;
    }
  }
  APP.openDeepDives[savedId] = true;

  if (changed && DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar aprofundamento no IndexedDB:", err);
      if (!isAutoSave) showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  if (isAutoSave) {
    if (changed) APP._ddDirtySinceOpen = true;
    return;
  }

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddAutoSaveTimer = null;
  APP._ddDirtySinceOpen = false;
  closeModal("deep-dive-edit-modal");
  APP.editingDeepDiveSecId = null;
  APP.editingDeepDiveId = null;
  renderActiveModule();
  showToast("Aprofundamento salvo.", "success");
}

async function executeDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;

  const toRemove = getDeepDiveDescendantIds(sec.deep_dive, ddId);
  toRemove.add(ddId);
  sec.deep_dive = sec.deep_dive.filter(d => !toRemove.has(d.id));
  toRemove.forEach(id => { delete APP.openDeepDives[id]; });

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir aprofundamento no IndexedDB:", err);
      showToast("Excluído em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  if (fromModal) {
    closeModal("deep-dive-edit-modal");
    APP.editingDeepDiveSecId = null;
    APP.editingDeepDiveId = null;
  }
  renderActiveModule();
  showToast(toRemove.size > 1 ? `Aprofundamento e ${toRemove.size - 1} filho(s) excluídos.` : "Aprofundamento excluído.", "info");
}

function promptDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const target = sec.deep_dive.find(d => d.id === ddId);
  if (!target) return;
  const descCount = getDeepDiveDescendantIds(sec.deep_dive, ddId).size;

  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = descCount > 0
      ? `Tem certeza que deseja excluir "${target.title || ddId}" e seus ${descCount} aprofundamento(s) filho(s)?`
      : `Tem certeza que deseja excluir "${target.title || ddId}"?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteSectionDeepDive(secId, ddId, fromModal);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteSectionDeepDive(secId, ddId, fromModal);
  }
}

function deleteSectionDeepDive(secId, ddId) {
  promptDeleteSectionDeepDive(secId, ddId, false);
}

function deleteCurrentDeepDiveFromModal() {
  if (!APP.editingDeepDiveSecId || !APP.editingDeepDiveId) return;
  promptDeleteSectionDeepDive(APP.editingDeepDiveSecId, APP.editingDeepDiveId, true);
}

function captureDeepDivePositions(secId) {
  const map = new Map();
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return map;
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    map.set(el.dataset.ddCard, el.getBoundingClientRect().top);
  });
  return map;
}

function animateDeepDiveReorder(secId, prevTops, movedDdId) {
  if (!prevTops || !prevTops.size) return;
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return;
  const animated = [];
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    const id = el.dataset.ddCard;
    const prevTop = prevTops.get(id);
    if (prevTop === undefined) return;
    const dy = prevTop - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    if (id === movedDdId) {
      el.style.position = "relative";
      el.style.zIndex = "5";
    }
    animated.push(el);
  });
  if (!animated.length) return;
  void secCard.offsetHeight;
  requestAnimationFrame(() => {
    animated.forEach(el => {
      el.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translateY(0)";
      const cleanup = () => {
        el.style.transition = "";
        el.style.transform = "";
        el.style.position = "";
        el.style.zIndex = "";
      };
      el.addEventListener("transitionend", cleanup, { once: true });
      setTimeout(cleanup, 320);
    });
  });
}

async function moveSectionDeepDive(secId, ddId, delta) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive) || sec.deep_dive.length < 2) return;
  const validIds = new Set(sec.deep_dive.map(d => d.id));
  const normParent = (d) => (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
  const curItem = sec.deep_dive.find(d => d.id === ddId);
  if (!curItem) return;
  const parentKey = normParent(curItem);
  const siblings = sec.deep_dive.filter(d => normParent(d) === parentKey);
  const sibIdx = siblings.findIndex(d => d.id === ddId);
  const nextSibIdx = sibIdx + delta;
  if (sibIdx < 0 || nextSibIdx < 0 || nextSibIdx >= siblings.length) return;

  const otherId = siblings[nextSibIdx].id;
  const idxA = sec.deep_dive.findIndex(d => d.id === ddId);
  const idxB = sec.deep_dive.findIndex(d => d.id === otherId);
  if (idxA < 0 || idxB < 0) return;

  const prevTops = captureDeepDivePositions(secId);
  const tmp = sec.deep_dive[idxA];
  sec.deep_dive[idxA] = sec.deep_dive[idxB];
  sec.deep_dive[idxB] = tmp;

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar ordem dos aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragStart(e, secId, ddId) {
  e.stopPropagation();
  APP._draggingDeepDive = { secId, ddId };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ddId);
  }
}

function onDeepDiveDragOver(e, secId) {
  if (!APP._draggingDeepDive || APP._draggingDeepDive.secId !== secId) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  e.currentTarget.classList.add("ring-2", "ring-brand-500");
}

function onDeepDiveDragLeave(e) {
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
}

async function onDeepDiveDrop(e, secId, targetDdId) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
  const drag = APP._draggingDeepDive;
  APP._draggingDeepDive = null;
  if (!drag || drag.secId !== secId || drag.ddId === targetDdId) return;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const fromIdx = sec.deep_dive.findIndex(d => d.id === drag.ddId);
  const toIdx = sec.deep_dive.findIndex(d => d.id === targetDdId);
  if (fromIdx < 0 || toIdx < 0) return;
  const fromParent = sec.deep_dive[fromIdx].parentId || "";
  const toParent = sec.deep_dive[toIdx].parentId || "";
  if (fromParent !== toParent) return;

  const prevTops = captureDeepDivePositions(secId);
  const [item] = sec.deep_dive.splice(fromIdx, 1);
  sec.deep_dive.splice(toIdx, 0, item);

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, drag.ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao reordenar aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragEnd() {
  APP._draggingDeepDive = null;
}

/* -------------------------------------------------------------------------
   MÓDULO 4: COFRE TÉCNICO
------------------------------------------------------------------------- */
function toggleVaultDetails() {
  APP.vaultHideDetails = !APP.vaultHideDetails;
  renderActiveModule();
}

function buildVaultHTML() {
  const items = APP.currentPaper.technical_vault || [];
  const sections = APP.currentPaper.sections || [];
  const kindLabels = { all: "Todos", equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };
  const hidden = APP.vaultHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";

  const filtered = items.filter(it => {
    const mKind = APP.vaultKind === "all" || it.kind === APP.vaultKind;
    const mSec = APP.vaultSection === "all" || it.section_ref === APP.vaultSection;
    return mKind && mSec;
  });

  return `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 min-w-0">
          <select onchange="APP.vaultSection=this.value; renderActiveModule();" class="min-w-0 max-w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none">
            <option value="all" ${APP.vaultSection === "all" ? "selected" : ""}>Todas as Seções</option>
            ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.vaultSection === s.id ? "selected" : ""}>${escapeHtml(s.title)}</option>`).join("")}
          </select>
          <button onclick="toggleVaultDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button type="button" onclick="openVaultEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo item</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0">
          ${Object.entries(kindLabels).map(([k, lbl]) => `
            <button onclick="APP.vaultKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.vaultKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
          `).join("")}
        </div>
      </div>

      <div class="space-y-4">
        ${filtered.length ? filtered.map(it => {
    const mode = APP.vaultModes[it.id] || "both";
    const sec = sections.find(s => s.id === it.section_ref);
    const isHighlighted = APP.highlightVaultId === it.id;

    return `
            <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${isHighlighted ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-slate-200 dark:border-slate-800'} shadow-sm space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase shrink-0 ${kindColors[it.kind] || 'bg-slate-100'}">${kindLabels[it.kind] || it.kind}</span>
                  <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(it.label)}</h3>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" onclick="openVaultEditModal('${escapeHtml(it.id)}')"
                    title="Editar item do Cofre Técnico" aria-label="Editar ${escapeHtml(it.label || 'item')}"
                    class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                  ${it.proof ? `
                    <button onclick="openVaultProofModal('${escapeHtml(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                      <span>Ver Prova${Array.isArray(it.proof?.steps) && it.proof.steps.length ? ` (${it.proof.steps.length})` : ""}</span>
                    </button>
                  ` : `
                    <button onclick="openVaultProofModal('${escapeHtml(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-400 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                      <span>Adicionar Prova</span>
                    </button>
                  `}
                  ${sec ? `<button onclick="jumpToSection('${escapeHtml(sec.id)}')" class="text-xs text-brand-600 dark:text-brand-400 hover:underline">${escapeHtml(sec.title)}</button>` : ""}
                </div>
              </div>

              ${it.latex ? `
                <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                  ${renderLatexExpr(it.latex, true)}
                </div>
              ` : ""}

              ${!hidden ? `
                <div class="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl w-fit">
                  ${[["both", "Ambos"], ["intuition", "Intuição"], ["formal", "Formalismo & Premissas"]].map(([m, lbl]) => `
                    <button onclick="APP.vaultModes['${escapeHtml(it.id)}']='${m}'; renderActiveModule();" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${mode === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">${lbl}</button>
                  `).join("")}
                </div>

                <div class="grid grid-cols-1 ${mode === 'both' ? 'md:grid-cols-2' : ''} gap-3">
                  ${(mode === "both" || mode === "intuition") ? `
                    <div class="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">Intuição</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.intuition)}</p>
                    </div>
                  ` : ""}
                  ${(mode === "both" || mode === "formal") ? `
                    <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Formalismo & Premissas</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.formal_notes)}</p>
                    </div>
                  ` : ""}
                </div>
              ` : ""}

              ${(it.related_glossary_ids || []).length ? `
                <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span class="text-[11px] text-slate-400 mr-1">Variáveis / Termos:</span>
                  ${it.related_glossary_ids.map(gid => {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeHtml(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).join("")}
                </div>
              ` : ""}
            </div>
          `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhum item técnico encontrado para este filtro.</div>`}
      </div>
    </div>
  `;
}

function buildProofPromptText(item) {
  const paperTitle = APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id || "artigo atual";
  const paperId = APP.currentPaper?.paper_id || "id-do-documento";
  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindText = kindLabels[item.kind] || "Item";
  const eqInfo = item.latex ? `\n${kindText} em LaTeX: ${item.latex}` : "";
  return `Prove passo a passo de forma completa e bem estruturada o item "${item.label}" (vault_id: "${item.id}") do artigo "${paperTitle}" (paper_id: "${paperId}").${eqInfo}\n\nAo final da explicação, gere o patch especial do PaperDash usando "technical_vault_proof_upsert" para o vault_id "${item.id}" seguindo o paperDashSkill.md.`;
}

function openImportFromProofModal() {
  closeModal("vault-proof-modal");
  openImportModal();
}

async function copyProofPrompt(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;
  const text = buildProofPromptText(item);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.getElementById("proof-prompt-preview");
      if (ta) {
        ta.select();
        document.execCommand("copy");
      }
    }
    showToast("Prompt copiado! Cole no chat da IA para gerar o patch da prova.", "success");
  } catch (err) {
    showToast("Selecione e copie o prompt manualmente na caixa abaixo.", "info");
  }
}

function openVaultProofModal(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;

  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };

  const kindEl = document.getElementById("proof-modal-kind");
  const titleEl = document.getElementById("proof-modal-title");
  const subEl = document.getElementById("proof-modal-subtitle");
  const secBtn = document.getElementById("proof-modal-section-btn");
  const bodyEl = document.getElementById("proof-modal-body");
  const footerLeftEl = document.getElementById("proof-modal-footer-left");

  kindEl.className = `px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${kindColors[item.kind] || "bg-slate-100 text-slate-600"}`;
  kindEl.textContent = kindLabels[item.kind] || item.kind;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === item.section_ref);
  if (sec) {
    secBtn.classList.remove("hidden");
    secBtn.textContent = `${sec.title} →`;
    secBtn.onclick = () => {
      closeModal("vault-proof-modal");
      jumpToSection(sec.id);
    };
  } else {
    secBtn.classList.add("hidden");
    secBtn.onclick = null;
  }

  const proof = item.proof;
  if (!proof) {
    const kindSubject = {
      equation: "Esta equação",
      theorem: "Este teorema",
      algorithm: "Este algoritmo",
      definition: "Esta definição"
    }[item.kind] || "Este item";
    titleEl.textContent = `Adicionar Prova — ${item.label}`;
    subEl.textContent = "Peça a demonstração para a IA e cole o patch de atualização gerado.";
    const promptText = buildProofPromptText(item);

    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}

      <div class="p-4 rounded-2xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/80 dark:border-brand-900/50 space-y-3">
        <div class="space-y-1">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">Como adicionar a prova</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            ${kindSubject} ainda não possui uma demonstração vinculada. Copie o prompt abaixo, envie para a sua IA junto com o artigo e depois importe o JSON de patch retornado.
          </p>
        </div>
        <textarea id="proof-prompt-preview" readonly rows="5"
          class="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 font-mono text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(promptText)}</textarea>
        <div class="flex flex-wrap items-center gap-2">
          <button onclick="copyProofPrompt('${escapeHtml(item.id)}')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Copiar prompt para IA
          </button>
          <button onclick="openImportFromProofModal()"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            Importar Patch JSON
          </button>
        </div>
      </div>
    `;
    footerLeftEl.innerHTML = "";
    openModal("vault-proof-modal");
    return;
  }

  if (typeof proof === "string") {
    titleEl.textContent = `Prova — ${item.label}`;
    subEl.textContent = "Demonstração vinculada a este item do Cofre Técnico.";
    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}
      <div class="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        ${renderRichText(proof)}
      </div>
    `;
  } else {
    titleEl.textContent = proof.title || `Prova — ${item.label}`;
    subEl.textContent = proof.title ? item.label : "Demonstração estruturada passo a passo";

    const assumptions = Array.isArray(proof.assumptions) ? proof.assumptions.filter(Boolean) : [];
    const steps = Array.isArray(proof.steps) ? proof.steps : [];
    const statementLatex = proof.statement && proof.statement !== item.latex ? proof.statement : "";

    const relatedChips = (item.related_glossary_ids || []).map(gid => {
      const g = (APP.currentPaper?.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeHtml(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).filter(Boolean).join("");

    bodyEl.innerHTML = `
      ${(item.latex || statementLatex) ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Enunciado / Alvo</div>
          ${item.latex ? `<div class="overflow-x-auto text-center">${renderLatexExpr(item.latex, true)}</div>` : ""}
          ${statementLatex ? `<div class="overflow-x-auto text-center pt-1 border-t border-slate-200/70 dark:border-slate-800">${renderLatexExpr(statementLatex, true)}</div>` : ""}
        </div>
      ` : ""}

      ${proof.strategy ? `
        <div class="p-4 rounded-xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/70 dark:border-brand-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-1">Estratégia da Prova</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.strategy)}</p>
        </div>
      ` : ""}

      ${assumptions.length ? `
        <div class="p-4 rounded-xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-2">Hipóteses & Premissas (${assumptions.length})</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${assumptions.map(a => `<li class="flex items-start gap-2"><span class="text-sky-500 mt-1">•</span><span>${renderRichText(a)}</span></li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${steps.length ? `
        <div class="space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Passos da Demonstração (${steps.length})</div>
          <div class="space-y-3">
            ${steps.map((st, idx) => {
      const num = st.step_number || (idx + 1);
      return `
                <div class="p-4 rounded-xl bg-white dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">${escapeHtml(String(num))}</span>
                      <h4 class="text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(st.title || `Passo ${num}`)}</h4>
                    </div>
                    ${st.justification ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">${escapeHtml(st.justification)}</span>` : ""}
                  </div>
                  ${st.explanation ? `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(st.explanation)}</p>` : ""}
                  ${st.latex ? `
                    <div class="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                      ${renderLatexExpr(st.latex, true)}
                    </div>
                  ` : ""}
                </div>
              `;
    }).join("")}
          </div>
        </div>
      ` : ""}

      ${proof.conclusion ? `
        <div class="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Conclusão</span>
            <span class="text-xs font-bold text-emerald-700 dark:text-emerald-400" title="Q.E.D.">∎ Q.E.D.</span>
          </div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(proof.conclusion)}</p>
        </div>
      ` : ""}

      ${proof.notes ? `
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Observações</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.notes)}</p>
        </div>
      ` : ""}

      ${relatedChips ? `
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-[11px] text-slate-400 mr-1">Variáveis / Termos:</span>
          ${relatedChips}
        </div>
      ` : ""}
    `;
  }

  footerLeftEl.innerHTML = `
    <button onclick="openImportFromProofModal()"
      class="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
      Atualizar via Patch
    </button>
    <button type="button" onclick="closeModal('vault-proof-modal'); openVaultEditModal('${escapeHtml(item.id)}', true)"
      class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 transition">
      Editar Prova
    </button>
  `;

  openModal("vault-proof-modal");
}

function renderVaultEditGlossaryList() {
  const wrap = document.getElementById("vault-edit-glossary-wrap");
  const listEl = document.getElementById("vault-edit-glossary-list");
  if (!wrap || !listEl) return;
  const glossary = APP.currentPaper?.glossary || [];
  if (!glossary.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = glossary.map(g => {
    const active = APP.vaultEditSelectedGlossaryIds.has(g.id);
    const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    return `
      <button type="button" onclick="toggleVaultEditGlossary('${escapeHtml(g.id)}')"
        title="${escapeHtml(g.display || g.term || '')}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${label}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleVaultEditGlossary(gid) {
  if (!gid) return;
  if (APP.vaultEditSelectedGlossaryIds.has(gid)) {
    APP.vaultEditSelectedGlossaryIds.delete(gid);
  } else {
    APP.vaultEditSelectedGlossaryIds.add(gid);
  }
  renderVaultEditGlossaryList();
}

function updateVaultEditLatexPreview() {
  const latex = document.getElementById("vault-edit-latex")?.value || "";
  const preview = document.getElementById("vault-edit-latex-preview");
  if (!preview) return;
  if (!latex.trim()) {
    preview.classList.add("hidden");
    preview.innerHTML = "";
    return;
  }
  preview.classList.remove("hidden");
  preview.innerHTML = renderLatexExpr(latex.trim(), true);
}

function updateVaultEditRichPreview() {
  const preview = document.getElementById("vault-edit-rich-preview");
  if (!preview) return;
  const intuition = document.getElementById("vault-edit-intuition")?.value || "";
  const formal = document.getElementById("vault-edit-formal")?.value || "";
  if (!intuition.trim() && !formal.trim()) {
    preview.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  preview.innerHTML = `
    ${intuition.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">Intuição</div><p class="leading-relaxed">${renderRichText(intuition)}</p></div>` : ""}
    ${formal.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5">Formalismo &amp; Premissas</div><p class="leading-relaxed">${renderRichText(formal)}</p></div>` : ""}
  `;
}

function insertLatexInVaultEditor(prefix, suffix, placeholder) {
  const fieldId = APP.vaultEditActiveField || "vault-edit-intuition";
  const el = document.getElementById(fieldId) || document.getElementById("vault-edit-intuition");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateVaultEditRichPreview();
}

function toggleVaultEditProofSection() {
  const checked = !!document.getElementById("vault-edit-has-proof")?.checked;
  const box = document.getElementById("vault-edit-proof-fields");
  if (box) box.classList.toggle("hidden", !checked);
}

function renderVaultEditProofSteps() {
  const container = document.getElementById("vault-edit-proof-steps");
  if (!container) return;
  const steps = APP.vaultEditProofSteps || [];
  if (!steps.length) {
    container.innerHTML = `<div class="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">Nenhum passo adicionado ainda.</div>`;
    return;
  }
  container.innerHTML = steps.map((st, idx) => `
    <div class="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-brand-600 dark:text-brand-400">Passo ${idx + 1}</span>
        <button type="button" onclick="removeVaultEditProofStep(${idx})"
          class="text-[11px] font-semibold text-rose-600 hover:underline">Remover</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input type="text" value="${escapeHtml(st.title || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].title = this.value"
          placeholder="Título do passo"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
        <input type="text" value="${escapeHtml(st.justification || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].justification = this.value"
          placeholder="Justificativa (opcional)"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
      </div>
      <textarea rows="2" oninput="APP.vaultEditProofSteps[${idx}].explanation = this.value"
        placeholder="Explicação do passo (aceita $...$)"
        class="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(st.explanation || '')}</textarea>
      <input type="text" value="${escapeHtml(st.latex || '')}"
        oninput="APP.vaultEditProofSteps[${idx}].latex = this.value"
        placeholder="Equação LaTeX do passo (opcional, sem $)"
        class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
    </div>
  `).join("");
}

function addVaultEditProofStep() {
  if (!Array.isArray(APP.vaultEditProofSteps)) APP.vaultEditProofSteps = [];
  APP.vaultEditProofSteps.push({ title: "", justification: "", explanation: "", latex: "" });
  renderVaultEditProofSteps();
}

function removeVaultEditProofStep(idx) {
  if (!Array.isArray(APP.vaultEditProofSteps)) return;
  APP.vaultEditProofSteps.splice(idx, 1);
  renderVaultEditProofSteps();
}

function openVaultEditModal(vaultId = null, focusProof = false) {
  const isNew = !vaultId;
  const item = isNew ? null : (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!isNew && !item) return;

  APP.editingVaultId = isNew ? null : item.id;
  APP.vaultEditActiveField = "vault-edit-intuition";
  APP.vaultEditSelectedGlossaryIds = new Set(
    !isNew && Array.isArray(item.related_glossary_ids) ? item.related_glossary_ids : []
  );

  const titleEl = document.getElementById("vault-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Cofre Técnico" : "Editar Item do Cofre Técnico";
  const delBtn = document.getElementById("vault-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.vaultKind && APP.vaultKind !== "all") ? APP.vaultKind : "equation";
  document.getElementById("vault-edit-kind").value = isNew ? defaultKind : (item.kind || "equation");
  document.getElementById("vault-edit-label").value = isNew ? "" : (item.label || "");
  document.getElementById("vault-edit-latex").value = isNew ? "" : (item.latex || "");
  document.getElementById("vault-edit-intuition").value = isNew ? "" : (item.intuition || "");
  document.getElementById("vault-edit-formal").value = isNew ? "" : (item.formal_notes || "");

  const sectionEl = document.getElementById("vault-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? (APP.vaultSection && APP.vaultSection !== "all" ? APP.vaultSection : "") : (item.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  const hasProof = !isNew && !!item.proof;
  document.getElementById("vault-edit-has-proof").checked = hasProof;
  const p = (!isNew && item.proof && typeof item.proof === "object") ? item.proof : {};
  const legacyText = (!isNew && typeof item.proof === "string") ? item.proof : "";
  document.getElementById("vault-edit-proof-title").value = p.title || "";
  document.getElementById("vault-edit-proof-statement").value = p.statement || "";
  document.getElementById("vault-edit-proof-strategy").value = p.strategy || legacyText;
  document.getElementById("vault-edit-proof-assumptions").value = Array.isArray(p.assumptions) ? p.assumptions.join("\n") : "";
  document.getElementById("vault-edit-proof-conclusion").value = p.conclusion || "";
  document.getElementById("vault-edit-proof-notes").value = p.notes || "";
  APP.vaultEditProofSteps = Array.isArray(p.steps)
    ? p.steps.map(st => ({
      title: st.title || "",
      justification: st.justification || "",
      explanation: st.explanation || "",
      latex: st.latex || ""
    }))
    : [];

  toggleVaultEditProofSection();
  renderVaultEditProofSteps();
  renderVaultEditGlossaryList();
  updateVaultEditLatexPreview();
  updateVaultEditRichPreview();
  openModal("vault-edit-modal");

  requestAnimationFrame(() => {
    const modal = document.getElementById("vault-edit-modal");
    initTypingRiseMirrors(modal);
    if (isNew) {
      document.getElementById("vault-edit-label")?.focus();
    } else if (focusProof) {
      document.getElementById("vault-edit-has-proof")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

async function saveVaultEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingVaultId;
  let item = isNew ? null : (APP.currentPaper.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!isNew && !item) return;

  const kind = document.getElementById("vault-edit-kind").value;
  const label = document.getElementById("vault-edit-label").value.trim();
  const sectionRef = document.getElementById("vault-edit-section").value.trim();
  const latex = document.getElementById("vault-edit-latex").value.trim();
  const intuition = document.getElementById("vault-edit-intuition").value.trim();
  const formal = document.getElementById("vault-edit-formal").value.trim();

  if (!label) {
    showToast("O rótulo / título não pode ficar vazio.", "error");
    document.getElementById("vault-edit-label")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.technical_vault)) APP.currentPaper.technical_vault = [];
    const prefixMap = { equation: "eq_", theorem: "thm_", algorithm: "alg_", definition: "def_" };
    const prefix = prefixMap[kind] || "v_";
    const newId = prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.technical_vault.push(item);
  }

  item.kind = kind;
  item.label = label;
  if (sectionRef) item.section_ref = sectionRef;
  else delete item.section_ref;
  if (latex) item.latex = latex;
  else delete item.latex;
  item.intuition = intuition;
  item.formal_notes = formal;

  const validGlossaryIds = new Set((APP.currentPaper?.glossary || []).map(g => g.id));
  item.related_glossary_ids = Array.from(APP.vaultEditSelectedGlossaryIds).filter(gid => validGlossaryIds.has(gid));

  const hasProof = !!document.getElementById("vault-edit-has-proof")?.checked;
  if (hasProof) {
    const pTitle = document.getElementById("vault-edit-proof-title").value.trim();
    const pStatement = document.getElementById("vault-edit-proof-statement").value.trim();
    const pStrategy = document.getElementById("vault-edit-proof-strategy").value.trim();
    const pAssumptions = document.getElementById("vault-edit-proof-assumptions").value
      .split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const pConclusion = document.getElementById("vault-edit-proof-conclusion").value.trim();
    const pNotes = document.getElementById("vault-edit-proof-notes").value.trim();
    const pSteps = (APP.vaultEditProofSteps || [])
      .map((st, idx) => {
        const out = { step_number: idx + 1 };
        if (st.title?.trim()) out.title = st.title.trim();
        if (st.justification?.trim()) out.justification = st.justification.trim();
        if (st.explanation?.trim()) out.explanation = st.explanation.trim();
        if (st.latex?.trim()) out.latex = st.latex.trim();
        return out;
      })
      .filter(st => st.title || st.justification || st.explanation || st.latex);

    const proofObj = {};
    if (pTitle) proofObj.title = pTitle;
    if (pStatement) proofObj.statement = pStatement;
    if (pStrategy) proofObj.strategy = pStrategy;
    if (pAssumptions.length) proofObj.assumptions = pAssumptions;
    if (pSteps.length) proofObj.steps = pSteps;
    if (pConclusion) proofObj.conclusion = pConclusion;
    if (pNotes) proofObj.notes = pNotes;

    if (Object.keys(proofObj).length) item.proof = proofObj;
    else delete item.proof;
  } else {
    delete item.proof;
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição do Cofre Técnico no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  showToast(isNew ? "Item adicionado ao Cofre Técnico." : "Item do Cofre Técnico atualizado.", "success");
}

function promptDeleteEditingVaultItem() {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!item) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${item.label || item.id}" do Cofre Técnico?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteVaultItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteVaultItem(item.id);
  }
}

async function executeDeleteVaultItem(vaultId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.technical_vault)) return;
  APP.currentPaper.technical_vault = APP.currentPaper.technical_vault.filter(v => v.id !== vaultId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir item do Cofre Técnico no IndexedDB:", err);
    }
  }

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  showToast("Item removido do Cofre Técnico.", "info");
}

/* -------------------------------------------------------------------------
   MÓDULO 5: RESULTADOS & CRÍTICA
------------------------------------------------------------------------- */
function buildResultsRowsHTML() {
  const res = APP.currentPaper.results || {};
  const q = APP.resultsSearch.toLowerCase();
  const rows = (res.comparisons || []).filter(r =>
    !q || (r.method || "").toLowerCase().includes(q) || (r.notes || "").toLowerCase().includes(q) || (r.value || "").toLowerCase().includes(q)
  );
  return rows.map((r, idx) => `
    <tr class="${idx === 0 && !q ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''}">
      <td class="py-3 pr-4 font-semibold text-slate-900 dark:text-white">${escapeHtml(r.method)}</td>
      <td class="py-3 px-4 text-slate-500 dark:text-slate-400">${escapeHtml(r.metric_name)}</td>
      <td class="py-3 px-4 font-mono text-xs font-semibold text-brand-700 dark:text-brand-300">${escapeHtml(r.value)}</td>
      <td class="py-3 pl-4 text-slate-600 dark:text-slate-300 text-xs sm:text-sm">${renderRichText(r.notes)}</td>
    </tr>
  `).join("");
}

function updateResultsRows() {
  const tbody = document.getElementById("results-table-body");
  if (tbody) tbody.innerHTML = buildResultsRowsHTML();
}

function buildResultsHTML() {
  const res = APP.currentPaper.results || {};
  const repro = APP.currentPaper.meta?.reproducibility || {};

  return `
    <div class="space-y-5">
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-2">Contexto & Comparação</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(res.setup)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Reprodutibilidade</div>
          <div class="flex flex-wrap gap-2">
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_code ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_code ? "✓ Código Disponível" : "✕ Sem Código"}
            </span>
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_dataset ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_dataset ? "✓ Dataset Disponível" : "✕ Sem Dataset"}
            </span>
          </div>
          ${repro.notes ? `<p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${renderRichText(repro.notes)}</p>` : ""}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-2">Avaliação Crítica</div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(res.critical_takeaway)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">Limitações Mapeadas</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${(APP.currentPaper.overview?.limitations || []).map(l => `<li class="flex items-start gap-2"><span class="text-rose-500 mt-1">•</span><span>${renderRichText(l)}</span></li>`).join("")}
          </ul>
        </div>
      </div>
    </div>
  `;
}

/* -------------------------------------------------------------------------
   MÓDULO 6: ESTUDO ATIVO (FLASHCARDS) & LOG DE DÚVIDAS (Q&A)
------------------------------------------------------------------------- */
function buildStudyHTML() {
  const allCards = APP.currentPaper.flashcards || [];
  const fcCount = allCards.filter(c => !isFlashcardArchived(c.id)).length;
  const qaCount = (APP.currentPaper.qa_log || []).length;

  return `
    <div class="space-y-5">
      <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button onclick="APP.activeStudySubtab='flashcards'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'flashcards' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Flashcards (${fcCount})
        </button>
        <button onclick="APP.activeStudySubtab='qa'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'qa' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Log de Dúvidas Q&A (${qaCount})
        </button>
      </div>

      ${APP.activeStudySubtab === "flashcards" ? buildFlashcardsSubtab() : buildQaSubtab()}
    </div>
  `;
}

function isFlashcardArchived(id) {
  return !!(APP.currentUserState?.archived_flashcards?.[id]);
}

function getArchivedFlashcardsCount() {
  const cards = APP.currentPaper?.flashcards || [];
  return cards.reduce((acc, c) => acc + (isFlashcardArchived(c.id) ? 1 : 0), 0);
}

async function toggleFlashcardArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_flashcards) APP.currentUserState.archived_flashcards = {};

  const wasArchived = !!APP.currentUserState.archived_flashcards[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_flashcards[id];
  } else {
    APP.currentUserState.archived_flashcards[id] = true;
    delete APP.fcRevealed[id];
  }

  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Flashcard restaurado." : "Flashcard arquivado.", "info");
}

function toggleFlashcardsArchivedView() {
  APP.fcShowArchived = !APP.fcShowArchived;
  renderActiveModule();
}

function buildFlashcardsSubtab() {
  const allCards = APP.currentPaper.flashcards || [];
  const prog = APP.currentUserState?.flashcard_progress || {};
  const showArchived = !!APP.fcShowArchived;
  const archivedCount = getArchivedFlashcardsCount();
  const activeCards = allCards.filter(c => !isFlashcardArchived(c.id));
  const mastered = activeCards.filter(c => prog[c.id]?.rating === "dominei").length;
  const pct = activeCards.length ? Math.round((mastered / activeCards.length) * 100) : 0;

  const filtered = allCards.filter(c => {
    const archived = isFlashcardArchived(c.id);
    if (showArchived ? !archived : archived) return false;
    const mLvl = APP.fcLevel === "all" || c.level === APP.fcLevel;
    const r = prog[c.id]?.rating || "novo";
    const mSt = APP.fcStatus === "all" || r === APP.fcStatus;
    return mLvl && mSt;
  });

  const levelColors = {
    conceito: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    aplicacao: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    critica: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
  };

  return `
    <div class="space-y-4">
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="flex-1 space-y-1.5">
          <div class="flex justify-between text-xs">
            <span class="font-semibold text-slate-700 dark:text-slate-200">Domínio dos Flashcards</span>
            <span class="font-bold text-emerald-600 dark:text-emerald-400">${pct}% (${mastered}/${activeCards.length})</span>
          </div>
          <div class="h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${pct}%"></div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select onchange="APP.fcLevel=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcLevel === 'all' ? 'selected' : ''}>Nível: Todos</option>
            <option value="conceito" ${APP.fcLevel === 'conceito' ? 'selected' : ''}>Conceito</option>
            <option value="aplicacao" ${APP.fcLevel === 'aplicacao' ? 'selected' : ''}>Aplicação</option>
            <option value="critica" ${APP.fcLevel === 'critica' ? 'selected' : ''}>Crítica</option>
          </select>
          <select onchange="APP.fcStatus=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcStatus === 'all' ? 'selected' : ''}>Status: Todos</option>
            <option value="novo" ${APP.fcStatus === 'novo' ? 'selected' : ''}>Não revisado</option>
            <option value="errei" ${APP.fcStatus === 'errei' ? 'selected' : ''}>Errei</option>
            <option value="quase" ${APP.fcStatus === 'quase' ? 'selected' : ''}>Quase</option>
            <option value="dominei" ${APP.fcStatus === 'dominei' ? 'selected' : ''}>Dominei</option>
          </select>
          <button type="button" onclick="openFlashcardEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo flashcard</span>
          </button>
          <button id="flashcards-archived-toggle" type="button" onclick="toggleFlashcardsArchivedView()"
            title="${showArchived ? 'Voltar aos flashcards ativos' : `Ver flashcards arquivados${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar aos flashcards ativos' : 'Ver flashcards arquivados'}"
            class="p-2 rounded-xl border flex items-center gap-1.5 justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
            ${archivedCount ? `<span class="text-[11px] font-semibold tabular-nums">${archivedCount}</span>` : ""}
          </button>
        </div>
      </div>

      ${showArchived ? `
        <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo flashcards arquivados (${archivedCount}). Você pode <strong>Restaurar</strong> ou <strong>Excluir</strong> permanentemente.</span>
          <button type="button" onclick="toggleFlashcardsArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline shrink-0">Voltar</button>
        </div>
      ` : ""}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${filtered.length ? filtered.map(c => {
        const revealed = !!APP.fcRevealed[c.id];
        const p = prog[c.id];
        const archived = isFlashcardArchived(c.id);
        return `
            <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-4">
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${levelColors[c.level] || 'bg-slate-100'}">${escapeHtml(c.level || "geral")}</span>
                  <div class="flex items-center gap-1.5">
                    <span class="text-[11px] text-slate-400 mr-0.5">
                      ${p ? `Revisões: ${p.reviews} • Último: <strong class="capitalize">${escapeHtml(p.rating)}</strong>` : "Novo"}
                    </span>
                    <button type="button" onclick="openFlashcardEditModal('${escapeHtml(c.id)}')"
                      title="Editar flashcard" aria-label="Editar flashcard"
                      class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      title="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      aria-label="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      class="p-1 rounded-lg transition ${archived ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                      </svg>
                    </button>
                  </div>
                </div>
                <p class="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(c.question)}</p>

                ${(revealed || archived) ? `
                  <div class="p-3.5 rounded-xl bg-brand-50/70 dark:bg-slate-950 border border-brand-200/70 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    ${renderRichText(c.answer)}
                  </div>
                ` : ""}
              </div>

              <div class="pt-3 border-t border-slate-100 dark:border-slate-800">
                ${archived ? `
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      Restaurar
                    </button>
                    <button type="button" onclick="promptDeleteFlashcardPermanent('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">
                      Excluir
                    </button>
                  </div>
                ` : (!revealed ? `
                  <button onclick="APP.fcRevealed['${escapeHtml(c.id)}']=true; renderActiveModule();" class="w-full py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition">
                    Revelar Resposta
                  </button>
                ` : `
                  <div class="grid grid-cols-3 gap-2">
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'errei')" class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">Errei</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'quase')" class="py-2 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition">Quase</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'dominei')" class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">Dominei</button>
                  </div>
                `)}
              </div>
            </div>
          `;
      }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${showArchived ? "Nenhum flashcard arquivado." : "Nenhum flashcard para este filtro."}</div>`}
      </div>
    </div>
  `;
}

async function rateFlashcard(fcId, rating) {
  const prev = APP.currentUserState.flashcard_progress[fcId] || { reviews: 0 };
  APP.currentUserState.flashcard_progress[fcId] = {
    rating,
    reviews: (prev.reviews || 0) + 1,
    last_reviewed: new Date().toISOString().slice(0, 10)
  };
  APP.fcRevealed[fcId] = false;
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function openFlashcardEditModal(fcId = null) {
  const isNew = !fcId;
  const card = isNew ? null : (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!isNew && !card) return;

  APP.editingFlashcardId = isNew ? null : card.id;
  APP.flashcardEditActiveField = "flashcard-edit-question";

  const titleEl = document.getElementById("flashcard-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Flashcard" : "Editar Flashcard";
  const archBtn = document.getElementById("flashcard-edit-archive-btn");
  if (archBtn) {
    archBtn.classList.toggle("hidden", isNew);
    if (!isNew) {
      archBtn.textContent = isFlashcardArchived(card.id) ? "Desarquivar flashcard" : "Arquivar flashcard";
    }
  }

  const defaultLevel = (isNew && APP.fcLevel && APP.fcLevel !== "all") ? APP.fcLevel : "conceito";
  document.getElementById("flashcard-edit-level").value = isNew ? defaultLevel : (card.level || "conceito");
  document.getElementById("flashcard-edit-question").value = isNew ? "" : (card.question || "");
  document.getElementById("flashcard-edit-answer").value = isNew ? "" : (card.answer || "");

  const sectionEl = document.getElementById("flashcard-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? "" : (card.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  updateFlashcardEditPreview();
  openModal("flashcard-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("flashcard-edit-modal"));
    if (isNew) document.getElementById("flashcard-edit-question")?.focus();
  });
}

function insertLatexInFlashcardEditor(prefix, suffix, placeholder) {
  const fieldId = APP.flashcardEditActiveField || "flashcard-edit-question";
  const el = document.getElementById(fieldId) || document.getElementById("flashcard-edit-question");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateFlashcardEditPreview();
}

function updateFlashcardEditPreview() {
  const previewEl = document.getElementById("flashcard-edit-preview");
  if (!previewEl) return;
  const question = document.getElementById("flashcard-edit-question")?.value || "";
  const answer = document.getElementById("flashcard-edit-answer")?.value || "";
  if (!question.trim() && !answer.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = `
    ${question.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Pergunta</div><p class="font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(question)}</p></div>` : ""}
    ${answer.trim() ? `<div class="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/70 dark:border-brand-900/50 text-slate-800 dark:text-slate-200 leading-relaxed"><div class="text-[10px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-0.5">Resposta</div>${renderRichText(answer)}</div>` : ""}
  `;
}

async function saveFlashcardEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingFlashcardId;
  let card = isNew ? null : (APP.currentPaper.flashcards || []).find(c => c.id === APP.editingFlashcardId);
  if (!isNew && !card) return;

  const level = document.getElementById("flashcard-edit-level").value;
  const sectionRef = document.getElementById("flashcard-edit-section").value.trim();
  const question = document.getElementById("flashcard-edit-question").value.trim();
  const answer = document.getElementById("flashcard-edit-answer").value.trim();

  if (!question) {
    showToast("A pergunta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-question")?.focus();
    return;
  }
  if (!answer) {
    showToast("A resposta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-answer")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.flashcards)) APP.currentPaper.flashcards = [];
    const newId = "fc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    card = { id: newId };
    APP.currentPaper.flashcards.push(card);
  }

  card.level = level;
  if (sectionRef) card.section_ref = sectionRef;
  else delete card.section_ref;
  card.question = question;
  card.answer = answer;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar flashcard no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast(isNew ? "Flashcard adicionado." : "Flashcard atualizado.", "success");
}

async function archiveEditingFlashcard() {
  const fcId = APP.editingFlashcardId;
  if (!fcId) return;
  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  await toggleFlashcardArchive(fcId);
}

function promptDeleteFlashcardPermanent(fcId) {
  const card = (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!card) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = "Tem certeza que deseja excluir permanentemente este flashcard?";
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteFlashcard(card.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteFlashcard(card.id);
  }
}

async function executeDeleteFlashcard(fcId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.flashcards)) return;
  APP.currentPaper.flashcards = APP.currentPaper.flashcards.filter(c => c.id !== fcId);
  delete APP.fcRevealed[fcId];

  let stateChanged = false;
  if (APP.currentUserState?.flashcard_progress && APP.currentUserState.flashcard_progress[fcId]) {
    delete APP.currentUserState.flashcard_progress[fcId];
    stateChanged = true;
  }
  if (APP.currentUserState?.archived_flashcards && APP.currentUserState.archived_flashcards[fcId]) {
    delete APP.currentUserState.archived_flashcards[fcId];
    stateChanged = true;
  }
  if (stateChanged) {
    await persistUserState(APP.currentUserState);
  }
  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir flashcard no IndexedDB:", err);
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast("Flashcard excluído permanentemente.", "info");
}

function buildQaItemsHTML() {
  const list = APP.currentPaper.qa_log || [];
  const sections = APP.currentPaper.sections || [];
  const vault = APP.currentPaper.technical_vault || [];
  const q = APP.qaSearch.toLowerCase();

  const filtered = list.filter(item => {
    const mSec = APP.qaSection === "all" || item.section_ref === APP.qaSection;
    const mQ = !q || (item.question || "").toLowerCase().includes(q) || (item.answer || "").toLowerCase().includes(q);
    return mSec && mQ;
  });

  return filtered.length ? filtered.map(qa => {
    const sec = sections.find(s => s.id === qa.section_ref);
    const vItem = vault.find(v => v.id === qa.vault_ref);
    return `
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          ${sec ? `<button onclick="jumpToSection('${escapeHtml(sec.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-brand-600 transition">${escapeHtml(sec.title)}</button>` : ""}
          ${vItem ? `<button onclick="jumpToVaultItem('${escapeHtml(vItem.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:underline">${escapeHtml(vItem.label)}</button>` : ""}
        </div>
        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${renderRichText(qa.question)}</h4>
        <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(qa.answer)}</p>
      </div>
    `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhuma dúvida registrada para este filtro.</div>`;
}

function updateQaList() {
  const container = document.getElementById("qa-results");
  if (container) container.innerHTML = buildQaItemsHTML();
}

function buildQaSubtab() {
  const sections = APP.currentPaper.sections || [];

  return `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.qaSearch)}" oninput="APP.qaSearch=this.value; updateQaList();" placeholder="Buscar nas dúvidas resolvidas..." class="flex-1 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-brand-500" />
        <select onchange="APP.qaSection=this.value; renderActiveModule();" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs outline-none">
          <option value="all" ${APP.qaSection === 'all' ? 'selected' : ''}>Todas as Seções</option>
          ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.qaSection === s.id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join("")}
        </select>
      </div>

      <div id="qa-results" class="space-y-3">
        ${buildQaItemsHTML()}
      </div>
    </div>
  `;
}

/* =========================================================================
   8. NAVEGAÇÃO CRUZADA & POPOVER GLOBAL DO GLOSSÁRIO
========================================================================= */
function jumpToSection(secId) {
  closeModal("section-edit-modal");
  closeModal("deep-dive-edit-modal");
  closeModal("vault-proof-modal");
  APP.openSections[secId] = true;
  switchTab("sections");
  setTimeout(() => {
    const el = document.getElementById(`section-card-${secId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 60);
}

function jumpToVaultBySection(secId) {
  APP.vaultKind = "all";
  APP.vaultSection = secId;
  APP.highlightVaultId = null;
  switchTab("vault");
}

function jumpToVaultItem(vaultId) {
  APP.vaultKind = "all";
  APP.vaultSection = "all";
  APP.highlightVaultId = vaultId;
  switchTab("vault");
}

function jumpToQaBySection(secId) {
  APP.activeStudySubtab = "qa";
  APP.qaSection = secId;
  APP.qaSearch = "";
  switchTab("study");
}

function showGlossaryPopover(event, glossaryId) {
  event.stopPropagation();
  const item = (APP.currentPaper?.glossary || []).find(g => g.id === glossaryId);
  if (!item) return;

  const pop = document.getElementById("glossary-popover");
  const kindMap = {
    symbol: { label: "Símbolo", cls: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300" },
    acronym: { label: "Sigla", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
    concept: { label: "Conceito", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" }
  };
  const kInfo = kindMap[item.kind] || { label: item.kind, cls: "bg-slate-100 text-slate-600" };

  const kindEl = document.getElementById("pop-kind");
  kindEl.textContent = kInfo.label;
  kindEl.className = `inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide mb-1 ${kInfo.cls}`;

  document.getElementById("pop-term").innerHTML = item.kind === "symbol" ? renderLatexExpr(item.term, false) : escapeHtml(item.term);
  document.getElementById("pop-display").textContent = item.display || "";
  document.getElementById("pop-meaning").innerHTML = renderRichText(item.meaning, false);

  const footer = document.getElementById("pop-footer");
  footer.innerHTML = item.first_seen
    ? `<span class="text-slate-400">Origem:</span><button onclick="hideGlossaryPopover(); jumpToSection('${escapeHtml(item.first_seen)}')" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Ir para seção →</button>`
    : "";

  pop.classList.remove("hidden");

  const rect = event.currentTarget.getBoundingClientRect();
  const popW = 288;
  let left = rect.left;
  if (left + popW > window.innerWidth - 16) left = window.innerWidth - popW - 16;
  if (left < 16) left = 16;

  let top = rect.bottom + 8;
  if (top + 200 > window.innerHeight) top = Math.max(16, rect.top - 180);

  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function hideGlossaryPopover() {
  document.getElementById("glossary-popover").classList.add("hidden");
}

document.addEventListener("click", (e) => {
  const pop = document.getElementById("glossary-popover");
  if (!pop.classList.contains("hidden") && !pop.contains(e.target)) {
    hideGlossaryPopover();
  }
});

/* =========================================================================
   9. MODAIS, TOASTS EM CASCATA SEQUENCIAL & TEMA CLARO/ESCURO
========================================================================= */
const MODAL_HEADER_BTN_MAP = {
  "library-modal": "header-library-btn",
  "import-modal": "header-import-btn",
  "gdrive-modal": "header-gdrive-btn",
  "app-settings-modal": "settings-btn"
};

function syncModalHeaderButton(id, isOpen) {
  const btnId = MODAL_HEADER_BTN_MAP[id];
  if (!btnId) return;
  const btn = document.getElementById(btnId);
  if (btn) btn.dataset.active = isOpen ? "true" : "false";
}

function openModal(id) {
  PDSelect.close();
  const el = document.getElementById(id);
  el.classList.remove("hidden");
  el.classList.add("flex");
  syncModalHeaderButton(id, true);
  initCustomSelects(el);
}

function closeModal(id) {
  PDSelect.close();
  const el = document.getElementById(id);
  el.classList.add("hidden");
  el.classList.remove("flex");
  syncModalHeaderButton(id, false);
}

const PDSelect = {
  activeSelect: null,
  activeTrigger: null,
  popoverEl: null,
  focusedIdx: -1,
  _bound: false,

  bindGlobal() {
    if (this._bound) return;
    this._bound = true;

    document.addEventListener("pointerdown", (e) => {
      if (!this.activeSelect) return;
      if (this.popoverEl && this.popoverEl.contains(e.target)) return;
      if (this.activeTrigger && this.activeTrigger.contains(e.target)) return;
      this.close();
    });

    document.addEventListener("keydown", (e) => {
      if (!this.activeSelect) return;
      if (e.key === "Escape") {
        e.preventDefault();
        const trig = this.activeTrigger;
        this.close();
        trig?.focus();
        return;
      }
      if (!this.popoverEl) return;
      const opts = Array.from(this.popoverEl.querySelectorAll(".pd-select-option:not(:disabled)"));
      if (!opts.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.focusedIdx = (this.focusedIdx + 1) % opts.length;
        this._syncFocused(opts);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.focusedIdx = (this.focusedIdx - 1 + opts.length) % opts.length;
        this._syncFocused(opts);
      } else if (e.key === "Enter" && this.focusedIdx >= 0 && opts[this.focusedIdx]) {
        e.preventDefault();
        opts[this.focusedIdx].click();
      }
    });

    window.addEventListener("resize", () => this.close());
    window.addEventListener("scroll", (e) => {
      if (!this.activeSelect) return;
      if (this.popoverEl && (e.target === this.popoverEl || this.popoverEl.contains(e.target))) return;
      this.close();
    }, true);
  },

  _syncFocused(opts) {
    opts.forEach((btn, idx) => btn.classList.toggle("is-focused", idx === this.focusedIdx));
    if (opts[this.focusedIdx]) opts[this.focusedIdx].scrollIntoView({ block: "nearest" });
  },

  init(root = document) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    this.bindGlobal();
    root.querySelectorAll("select").forEach(sel => {
      if (sel.dataset.nativeSelect === "true") return;
      if (sel._pdTrigger) {
        this.refresh(sel);
        return;
      }

      const wrap = document.createElement("div");
      const isFull = sel.classList.contains("w-full") || sel.classList.contains("flex-1");
      wrap.className = `pd-select-wrap${isFull ? " is-full" : ""}`;
      if (sel.classList.contains("flex-1")) wrap.classList.add("flex-1", "min-w-0");

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = `pd-select-trigger ${sel.className}`;
      trigger.setAttribute("aria-haspopup", "listbox");
      trigger.setAttribute("aria-expanded", "false");
      trigger.innerHTML = `
        <span class="pd-select-label"></span>
        <svg class="pd-select-chevron" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      `;

      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(trigger);

      sel.classList.add("pd-select-native-hidden");
      sel.tabIndex = -1;
      sel.setAttribute("aria-hidden", "true");

      sel._pdTrigger = trigger;
      sel._pdWrap = wrap;
      trigger._pdSelect = sel;

      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        if (sel.disabled) return;
        this.toggle(sel, trigger);
      });

      trigger.addEventListener("keydown", (e) => {
        if (sel.disabled) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
          if (this.activeSelect !== sel) {
            e.preventDefault();
            this.open(sel, trigger);
          }
        }
      });

      sel.addEventListener("change", () => this.refresh(sel));
      this.refresh(sel);
    });
  },

  refresh(sel) {
    if (!sel || !sel._pdTrigger) return;
    const trigger = sel._pdTrigger;
    const labelEl = trigger.querySelector(".pd-select-label");
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    if (labelEl) {
      labelEl.textContent = opt ? opt.textContent : "";
    }
    trigger.disabled = !!sel.disabled;
    if (sel._pdWrap) {
      const isFull = sel.classList.contains("w-full") || sel.classList.contains("flex-1");
      sel._pdWrap.classList.toggle("is-full", isFull);
    }
    if (this.activeSelect === sel) {
      this._renderOptions(sel);
    }
  },

  toggle(sel, trigger) {
    if (this.activeSelect === sel) {
      this.close();
    } else {
      this.open(sel, trigger);
    }
  },

  open(sel, trigger) {
    this.close();
    this.activeSelect = sel;
    this.activeTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");

    if (!this.popoverEl) {
      this.popoverEl = document.createElement("div");
      this.popoverEl.id = "pd-select-popover";
      this.popoverEl.setAttribute("role", "listbox");
      document.body.appendChild(this.popoverEl);
    }

    this._renderOptions(sel);
    this.popoverEl.classList.remove("hidden");

    const rect = trigger.getBoundingClientRect();
    const minW = Math.max(rect.width, 180);
    const maxW = Math.min(380, window.innerWidth - 16);
    this.popoverEl.style.minWidth = `${Math.min(minW, maxW)}px`;
    this.popoverEl.style.maxWidth = `${maxW}px`;
    this.popoverEl.style.left = "0px";
    this.popoverEl.style.top = "0px";

    const popRect = this.popoverEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < popRect.height && spaceAbove > spaceBelow;

    const top = openUp
      ? Math.max(8, rect.top - Math.min(popRect.height, spaceAbove) - 6)
      : Math.min(window.innerHeight - popRect.height - 8, rect.bottom + 6);

    let left = rect.left;
    if (left + popRect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popRect.width - 8);
    }

    this.popoverEl.style.left = `${Math.round(left)}px`;
    this.popoverEl.style.top = `${Math.round(top)}px`;

    const selectedBtn = this.popoverEl.querySelector(".pd-select-option.is-selected");
    if (selectedBtn) {
      selectedBtn.scrollIntoView({ block: "nearest" });
      const opts = Array.from(this.popoverEl.querySelectorAll(".pd-select-option:not(:disabled)"));
      this.focusedIdx = opts.indexOf(selectedBtn);
    } else {
      this.focusedIdx = -1;
    }
  },

  _renderOptions(sel) {
    if (!this.popoverEl) return;
    const curVal = sel.value;
    const buildOptionBtn = (opt) => {
      const selected = opt.value === curVal;
      return `
        <button type="button" role="option" aria-selected="${selected}"
          data-pd-value="${escapeHtml(opt.value)}"
          ${opt.disabled ? "disabled" : ""}
          class="pd-select-option${selected ? " is-selected" : ""}">
          <span class="truncate">${escapeHtml(opt.textContent)}</span>
          ${selected ? `
            <svg class="pd-select-check" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ` : ""}
        </button>
      `;
    };

    const parts = [];
    Array.from(sel.children).forEach(child => {
      if (child.tagName === "OPTGROUP") {
        parts.push(`<div class="pd-select-group-label">${escapeHtml(child.label || "")}</div>`);
        Array.from(child.children).forEach(opt => {
          if (opt.tagName === "OPTION") parts.push(buildOptionBtn(opt));
        });
      } else if (child.tagName === "OPTION") {
        parts.push(buildOptionBtn(child));
      }
    });

    this.popoverEl.innerHTML = parts.join("") || `<div class="px-3 py-2 text-xs text-slate-400">Sem opções</div>`;

    this.popoverEl.querySelectorAll(".pd-select-option").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const val = btn.getAttribute("data-pd-value");
        const trig = this.activeTrigger;
        if (sel.value !== val) {
          sel.value = val;
          this.refresh(sel);
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          this.refresh(sel);
        }
        this.close();
        trig?.focus();
      });
    });
  },

  close() {
    if (this.activeTrigger) {
      this.activeTrigger.setAttribute("aria-expanded", "false");
    }
    if (this.popoverEl) {
      this.popoverEl.classList.add("hidden");
    }
    this.activeSelect = null;
    this.activeTrigger = null;
    this.focusedIdx = -1;
  }
};

function initCustomSelects(root = document) {
  PDSelect.init(root);
}

function refreshCustomSelect(sel) {
  if (!sel) return;
  if (sel._pdTrigger) PDSelect.refresh(sel);
  else PDSelect.init(sel.parentNode || document);
}

function openImportModal() {
  clearImportError();
  document.getElementById("import-textarea").value = "";
  openModal("import-modal");
}

const ToastManager = {
  timer: null,
  queue: [],
  totalCount: 0,
  shownCount: 0,
  type: "success",
  paused: false,
  phase: "idle",
  intervalMs: 500,
  holdMs: 2800,
  minOpacity: 0.40,

  start(items, type = "success") {
    clearTimeout(this.timer);
    this.queue = Array.isArray(items) ? [...items] : [String(items)];
    this.totalCount = this.queue.length;
    this.shownCount = 0;
    this.type = type;
    this.paused = false;

    const container = document.getElementById("toast-container");
    Array.from(container.children).forEach(el => this._dismissElement(el));

    this.phase = "entering";
    this._tick();
  },

  pause() {
    if (this.phase === "idle") return;
    this.paused = true;
    clearTimeout(this.timer);
  },

  resume() {
    if (!this.paused || this.phase === "idle") return;
    this.paused = false;
    const delay = this.phase === "holding" ? 1200 : this.intervalMs;
    this.timer = setTimeout(() => this._tick(), delay);
  },

  _applyStageStyle(card, stage) {
    const opacity = Math.max(this.minOpacity, +(this.minOpacity + (1 - this.minOpacity) * Math.pow(0.62, stage)).toFixed(3));
    const scale = Math.max(0.90, +(0.90 + 0.10 * Math.pow(0.75, stage)).toFixed(3));
    const marginBottom = stage === 0 ? 0 : 18;

    card.dataset.stage = String(stage);
    card.style.opacity = String(opacity);
    card.style.transform = `translateY(0) scale(${scale})`;
    card.style.marginBottom = `${marginBottom}px`;
  },

  _clearStageInlineStyles(el) {
    el.style.opacity = "";
    el.style.transform = "";
    el.style.marginBottom = "";
  },

  _tick() {
    if (this.paused) return;

    if (this.queue.length > 0) {
      const text = this.queue.shift();
      this.shownCount += 1;
      this._pushCard(text, this.shownCount, this.totalCount, this.type);

      if (this.queue.length > 0) {
        this.phase = "entering";
        this.timer = setTimeout(() => this._tick(), this.intervalMs);
      } else {
        this.phase = "holding";
        this.timer = setTimeout(() => this._tick(), this.holdMs);
      }
      return;
    }

    const container = document.getElementById("toast-container");
    const activeCards = Array.from(container.querySelectorAll('.toast-card:not([data-stage="exiting"])'));
    if (activeCards.length > 0) {
      this.phase = "exiting";
      this._dismissElement(activeCards[0]);
      this._shiftExistingUp();
      this.timer = setTimeout(() => this._tick(), this.intervalMs);
    } else {
      this.phase = "idle";
    }
  },

  _shiftExistingUp() {
    const container = document.getElementById("toast-container");
    const activeCards = Array.from(container.querySelectorAll('.toast-card:not([data-stage="exiting"])'));
    activeCards.forEach(card => {
      const currentStage = card.dataset.stage === "entering" ? 0 : parseInt(card.dataset.stage || "0", 10);
      this._applyStageStyle(card, currentStage + 1);
    });
  },

  _dismissElement(el) {
    if (el.dataset.stage === "exiting") return;
    this._clearStageInlineStyles(el);
    el.dataset.stage = "exiting";
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 460);
  },

  _pushCard(message, index, total, type) {
    const container = document.getElementById("toast-container");
    this._shiftExistingUp();

    const themes = {
      success: {
        card: "bg-emerald-600 text-white border border-emerald-400/50 shadow-2xl",
        badge: "bg-emerald-600 text-white border-2 border-emerald-300",
        countBadge: "bg-emerald-500/50 text-emerald-50 border border-emerald-300/30",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>`
      },
      error: {
        card: "bg-rose-600 text-white border border-rose-400/50 shadow-2xl",
        badge: "bg-rose-600 text-white border-2 border-rose-300",
        countBadge: "bg-rose-500/50 text-rose-50 border border-rose-300/30",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>`
      },
      info: {
        card: "bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border border-slate-700/60 dark:border-slate-300 shadow-2xl",
        badge: "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-2 border-slate-400 dark:border-slate-400",
        countBadge: "bg-slate-700/70 dark:bg-slate-200 text-slate-200 dark:text-slate-700",
        icon: `<circle cx="12" cy="7.2" r="1.65" fill="currentColor" stroke="none"/><path stroke-linecap="round" stroke-width="3.2" d="M12 11.4v6.2"/>`
      }
    };

    const style = themes[type] || themes.info;
    const card = document.createElement("div");
    card.className = `toast-card pointer-events-auto text-xs sm:text-sm font-medium flex items-center justify-center gap-2.5 text-center ${style.card}`;
    card.dataset.stage = "entering";

    card.innerHTML = `
      <span class="toast-dock-badge ${style.badge}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">${style.icon}</svg>
      </span>
      <span class="leading-snug">${escapeHtml(message)}</span>
      ${total > 1 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${style.countBadge}">${index}/${total}</span>` : ""}
    `;

    container.appendChild(card);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (card.dataset.stage === "entering") {
          this._applyStageStyle(card, 0);
        }
      });
    });
  }
};

function showToastSequence(items, type = "success") {
  ToastManager.start(items, type);
}

function showToast(message, type = "info") {
  ToastManager.start([message], type);
}

function initTheme() {
  const saved = localStorage.getItem("paperdash-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (saved === "dark" || (!saved && prefersDark)) {
    document.documentElement.classList.add("dark");
  }
}

function getCurrentTheme() {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function setTheme(theme) {
  if (theme !== "light" && theme !== "dark") return;
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  localStorage.setItem("paperdash-theme", theme);
  renderAppSettingsOptions();
  if (APP.currentPaper && APP.activeTab === "overview") postRenderOverview();
  if (APP.activeTab === "board") BoardEditor.renderNodesAndSvg();
}

function toggleTheme() {
  setTheme(getCurrentTheme() === "dark" ? "light" : "dark");
}

function openSettingsModal() {
  renderAppSettingsOptions();
  openModal("app-settings-modal");
}

function renderAppSettingsOptions() {
  const container = document.getElementById("app-theme-options");
  if (!container) return;

  const isDark = getCurrentTheme() === "dark";
  const iconPath = isDark
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/>`;

  const showStopwatch = isStopwatchEnabled();
  const showHeaderMusic = isHeaderActionEnabled("music");
  const showHeaderPdf = isHeaderActionEnabled("pdf");
  container.innerHTML = `
    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isDark ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${iconPath}</svg>
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Tema da Página</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Atual: ${isDark ? "Escuro" : "Claro"}</div>
        </div>
      </div>

      <button type="button" role="switch" aria-checked="${isDark}" aria-label="Alternar tema claro e escuro" onclick="toggleTheme()"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${isDark ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
        <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${isDark ? 'translate-x-5' : 'translate-x-0'}"></span>
      </button>
    </div>

    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3 mt-2.5">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${showStopwatch ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10 2h4M12 2v3m0 4v4l2.5 2.5M19.5 6.5l-1.5 1.5" />
            <circle cx="12" cy="13" r="8" />
          </svg>
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Botão de Cronômetro</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">${showStopwatch ? "Visível no menu superior" : "Oculto do menu superior"}</div>
        </div>
      </div>

      <button type="button" role="switch" aria-checked="${showStopwatch}" aria-label="Habilitar ou desabilitar botão de cronômetro" onclick="toggleStopwatchVisibility()"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${showStopwatch ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
        <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${showStopwatch ? 'translate-x-5' : 'translate-x-0'}"></span>
      </button>
    </div>

    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3 mt-2.5">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${showHeaderMusic ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Botão do Player de Música</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">${showHeaderMusic ? "Visível no menu superior" : "Oculto do menu superior"}</div>
        </div>
      </div>

      <button type="button" role="switch" aria-checked="${showHeaderMusic}" aria-label="Exibir ou ocultar botão do player de música" onclick="toggleHeaderActionVisibility('music')"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${showHeaderMusic ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
        <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${showHeaderMusic ? 'translate-x-5' : 'translate-x-0'}"></span>
      </button>
    </div>

    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3 mt-2.5">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${showHeaderPdf ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M13 3.5V9h5.5M9 13h6M9 17h4" />
          </svg>
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Botão do Leitor de PDF</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">${showHeaderPdf ? "Visível no menu superior" : "Oculto do menu superior"}</div>
        </div>
      </div>

      <button type="button" role="switch" aria-checked="${showHeaderPdf}" aria-label="Exibir ou ocultar botão do leitor de PDF" onclick="toggleHeaderActionVisibility('pdf')"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${showHeaderPdf ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
        <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${showHeaderPdf ? 'translate-x-5' : 'translate-x-0'}"></span>
      </button>
    </div>

    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5 mt-2.5">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Ajustar Tempo do Cronômetro</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Tempo atual: <strong id="app-stopwatch-current-time" class="font-mono text-slate-700 dark:text-slate-200">${formatStopwatchTime(getStopwatchTotalSeconds())}</strong></div>
        </div>
        <button type="button" onclick="resetStopwatch()"
          class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/70 transition shrink-0">
          Zerar
        </button>
      </div>
      <div class="flex items-center gap-2">
        <input id="app-stopwatch-subtract-val" type="number" min="1" step="1" value="5"
          aria-label="Quantidade de tempo para retirar"
          class="w-20 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500" />
        <select id="app-stopwatch-subtract-unit" aria-label="Unidade de tempo"
          class="px-2 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500">
          <option value="min">min</option>
          <option value="sec">seg</option>
        </select>
        <button type="button" onclick="subtractStopwatchTimeFromSettings()"
          class="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition">
          Retirar tempo
        </button>
      </div>
    </div>
  `;

  const boardContainer = document.getElementById("app-board-options");
  if (boardContainer) {
    if (typeof BoardEditor !== "undefined") BoardEditor.loadPrefs();
    const snapStep = typeof BoardEditor !== "undefined" ? BoardEditor.SNAP_STEP : 24;
    const presets = [8, 12, 16, 24, 32, 48];
    boardContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16M8 4v16M16 4v16" />
              </svg>
            </div>
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Tamanho do Snap (px)</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">Passo da grade ao alinhar na lousa: <strong id="app-board-snap-label" class="text-slate-700 dark:text-slate-200">${snapStep}px</strong></div>
            </div>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <input id="app-board-snap-input" type="number" min="1" max="200" step="1" value="${snapStep}"
              aria-label="Tamanho do snap da lousa em pixels"
              onchange="setBoardSnapStepFromSettings(this.value)"
              oninput="setBoardSnapStepFromSettings(this.value, true)"
              class="w-16 px-2 py-1 rounded-lg text-xs font-semibold text-right bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500" />
            <span class="text-xs font-medium text-slate-500 dark:text-slate-400">px</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          ${presets.map(px => `
            <button type="button" onclick="setBoardSnapStepFromSettings(${px})"
              class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${snapStep === px
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
              ${px}px
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }

  const sidebarContainer = document.getElementById("app-sidebar-visibility-options");
  if (sidebarContainer) {
    const hiddenTabs = new Set(getHiddenNavTabs());
    const visibleTabs = MODULES.filter(m => !hiddenTabs.has(m.id));
    const onlyActiveId = visibleTabs.length === 1 ? visibleTabs[0].id : null;
    const focusBtns = [
      { id: "board", label: "Só Lousa" },
      { id: "pdf", label: "Só Leitor PDF" },
      { id: "kanban", label: "Só Quadro" }
    ];
    sidebarContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
        <div class="text-[11px] text-slate-500 dark:text-slate-400">
          Ícones desativados somem da barra lateral e não podem ser acessados.
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${focusBtns.map(b => `
            <button type="button" onclick="focusOnlyNavTab('${b.id}')"
              class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${onlyActiveId === b.id
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300'}">
              ${b.label}
            </button>
          `).join("")}
          ${hiddenTabs.size ? `
            <button type="button" onclick="showAllNavTabs()"
              class="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:underline ml-auto">
              Mostrar todos
            </button>
          ` : ""}
        </div>
        <div class="space-y-1.5">
          ${getOrderedModules().map(m => {
          const visible = !hiddenTabs.has(m.id);
          return `
              <button type="button" role="switch" aria-checked="${visible}" aria-label="${visible ? 'Ocultar' : 'Mostrar'} ${escapeHtml(m.label)}"
                onclick="toggleHiddenNavTab('${m.id}')"
                class="w-full text-left flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition">
                <div class="flex items-center gap-2.5 min-w-0 pointer-events-none">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${visible ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200' : 'bg-slate-100/60 dark:bg-slate-800/40 text-slate-400 dark:text-slate-600'}">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
                  </span>
                  <span class="text-xs font-medium truncate ${visible ? 'text-slate-800 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500 line-through'}">${escapeHtml(m.label)}</span>
                </div>
                <span aria-hidden="true"
                  class="pointer-events-none relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 ${visible ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
                  <span class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${visible ? 'translate-x-4' : 'translate-x-0'}"></span>
                </span>
              </button>
            `;
        }).join("")}
        </div>
      </div>
    `;
  }

  const gdriveContainer = document.getElementById("app-gdrive-options");
  if (gdriveContainer) {
    const connected = typeof GDriveSync !== "undefined" && GDriveSync.isConnected();
    const email = typeof GDriveSync !== "undefined" ? (GDriveSync.user?.emailAddress || "") : "";
    gdriveContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Google Drive</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            ${connected ? `Conectado${email ? ` como ${escapeHtml(email)}` : ""}` : "Salve e restaure backups na pasta PaperDash/"}
          </div>
        </div>
        <button type="button" onclick="closeModal('app-settings-modal'); if (typeof GDriveSync !== 'undefined') GDriveSync.openModal();"
          class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shrink-0 transition">
          ${connected ? "Gerenciar" : "Conectar"}
        </button>
      </div>
    `;
  }
}

function setBoardSnapStepFromSettings(rawValue, isTyping = false) {
  if (typeof BoardEditor === "undefined") return;
  const parsed = Math.round(Number(rawValue));
  if (!Number.isFinite(parsed) || parsed < 1) {
    if (!isTyping) renderAppSettingsOptions();
    return;
  }
  const clamped = BoardEditor.setSnapStep(parsed);
  const label = document.getElementById("app-board-snap-label");
  if (label) label.textContent = `${clamped}px`;
  if (!isTyping) renderAppSettingsOptions();
}

function applySidebarState(collapsed) {
  APP.sidebarCollapsed = !!collapsed;
  const aside = document.getElementById("desktop-sidebar");
  const btn = document.getElementById("sidebar-toggle-btn");
  if (aside) aside.setAttribute("data-collapsed", APP.sidebarCollapsed ? "true" : "false");
  if (btn) {
    const label = APP.sidebarCollapsed ? "Expandir menu lateral" : "Recolher menu lateral";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-expanded", APP.sidebarCollapsed ? "false" : "true");
  }
}

function initSidebar() {
  const saved = localStorage.getItem("paperdash-sidebar-collapsed") === "true";
  applySidebarState(saved);
}

function toggleSidebar() {
  applySidebarState(!APP.sidebarCollapsed);
  localStorage.setItem("paperdash-sidebar-collapsed", APP.sidebarCollapsed ? "true" : "false");
}

function applyHeaderState(collapsed) {
  APP.headerCollapsed = !!collapsed;
  const header = document.getElementById("app-header");
  const btn = document.getElementById("header-toggle-btn");
  if (header) header.setAttribute("data-collapsed", APP.headerCollapsed ? "true" : "false");
  if (btn) {
    const label = APP.headerCollapsed ? "Expandir cabeçalho" : "Recolher cabeçalho";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-expanded", APP.headerCollapsed ? "false" : "true");
  }
  syncPdfLayout();
}

function initHeaderCollapse() {
  const saved = localStorage.getItem("paperdash-header-collapsed") === "true";
  applyHeaderState(saved);
}

function toggleHeaderCollapse() {
  applyHeaderState(!APP.headerCollapsed);
  localStorage.setItem("paperdash-header-collapsed", APP.headerCollapsed ? "true" : "false");
  const secProg = document.getElementById("sections-progress-wrap");
  if (secProg) {
    secProg.setAttribute("data-visible", APP.headerCollapsed ? "true" : "false");
  }
}

function applyWorkspaceSplitStyles(main, panel, resizer, showSplit, isBoardTab, isDesktopWide) {
  const splitEl = document.getElementById("workspace-split");
  if (!splitEl || !main || !panel) return;

  if (!showSplit) {
    main.style.width = "";
    main.style.height = "";
    main.style.flex = "";
    panel.style.width = "";
    panel.style.height = "";
    panel.style.flex = "";
    splitEl.className = "flex-1 flex flex-col lg:flex-row min-w-0 min-h-0";
    if (resizer) {
      resizer.className = "hidden shrink-0 relative z-20 items-center justify-center select-none";
      resizer.style.display = "none";
    }
    return;
  }

  const isVertical = APP.splitOrientation === "vertical";
  const ratio = Math.min(80, Math.max(20, Number(APP.splitRatio) || 50));
  const hClass = APP.headerCollapsed ? "lg:h-[100dvh]" : "lg:h-[calc(100dvh-5.65rem)]";

  if (isVertical) {
    splitEl.className = `flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden ${hClass}`;
    main.className = isBoardTab
      ? "w-full p-0 min-w-0 min-h-0 flex flex-col overflow-hidden shrink-0"
      : "w-full p-4 sm:p-6 min-w-0 min-h-0 overflow-y-auto shrink-0";
    main.style.width = "";
    main.style.height = `${ratio}%`;
    main.style.flex = "0 0 auto";

    panel.className = "flex flex-col w-full min-w-0 min-h-0 overflow-hidden bg-slate-100/70 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800";
    panel.style.width = "";
    panel.style.height = "";
    panel.style.flex = "1 1 0%";

    if (resizer) {
      resizer.className = "flex shrink-0 w-full h-2 relative z-20 items-center justify-center select-none cursor-row-resize";
      resizer.style.display = "flex";
    }
  } else {
    splitEl.className = `flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 overflow-hidden ${hClass}`;
    main.className = isBoardTab
      ? "w-full p-0 pb-16 md:pb-0 min-w-0 min-h-0 flex flex-col overflow-hidden shrink-0"
      : "w-full p-4 sm:p-6 pb-24 lg:pb-10 min-w-0 min-h-0 lg:overflow-y-auto shrink-0";
    main.style.height = "";
    main.style.width = isDesktopWide ? `${ratio}%` : "";
    main.style.flex = isDesktopWide ? "0 0 auto" : "";

    panel.className = "flex flex-col w-full min-w-0 min-h-0 overflow-hidden bg-slate-100/70 dark:bg-slate-950/60 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800";
    panel.style.width = "";
    panel.style.height = "";
    panel.style.flex = "1 1 0%";

    if (resizer) {
      resizer.className = "flex shrink-0 w-2 h-full relative z-20 items-center justify-center select-none cursor-col-resize";
      resizer.style.display = "flex";
    }
  }
}

function toggleSplitOrientation() {
  APP.splitOrientation = APP.splitOrientation === "vertical" ? "horizontal" : "vertical";
  localStorage.setItem("paperdash-split-orientation", APP.splitOrientation);
  syncPdfLayout();
  if (typeof PDFViewer !== "undefined" && typeof PDFViewer.renderToolbar === "function") {
    PDFViewer.renderToolbar();
  }
  if (PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  if (APP.activeTab === "board" && typeof BoardEditor !== "undefined") {
    BoardEditor.applyViewportTransform();
  }
}

function initWorkspaceSplitResizer() {
  const resizer = document.getElementById("workspace-split-resizer");
  const splitEl = document.getElementById("workspace-split");
  const main = document.getElementById("main-content");
  if (!resizer || !splitEl || !main || resizer.dataset.bound === "1") return;
  resizer.dataset.bound = "1";

  let dragState = null;

  resizer.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#workspace-split-flip-btn")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    dragState = {
      pointerId: e.pointerId,
      vertical: APP.splitOrientation === "vertical"
    };
    try { resizer.setPointerCapture(e.pointerId); } catch (_) { }
    document.body.classList.add("select-none");
  });

  resizer.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const rect = splitEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rawPct = dragState.vertical
      ? ((e.clientY - rect.top) / rect.height) * 100
      : ((e.clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(80, Math.max(20, Math.round(rawPct * 10) / 10));
    APP.splitRatio = clamped;
    if (dragState.vertical) {
      main.style.height = `${clamped}%`;
    } else {
      main.style.width = `${clamped}%`;
    }
  });

  const finishDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    dragState = null;
    document.body.classList.remove("select-none");
    localStorage.setItem("paperdash-split-ratio", String(Math.round(APP.splitRatio)));
    if (PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  };

  resizer.addEventListener("pointerup", finishDrag);
  resizer.addEventListener("pointercancel", finishDrag);

  resizer.addEventListener("dblclick", (e) => {
    if (e.target.closest("#workspace-split-flip-btn")) return;
    APP.splitRatio = 50;
    localStorage.setItem("paperdash-split-ratio", "50");
    syncPdfLayout();
    if (PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  });
}

function syncPdfLayout(forceRender = false) {
  const main = document.getElementById("main-content");
  const panel = document.getElementById("pdf-panel");
  const resizer = document.getElementById("workspace-split-resizer");
  if (!main || !panel) return;

  const isPdfTab = APP.activeTab === "pdf";
  const isBoardTab = APP.activeTab === "board";
  const isDesktopWide = window.innerWidth >= 1024;
  const showSplit = !isPdfTab && APP.pdfSplitOpen && isDesktopWide;
  const showPdf = isPdfTab || showSplit;

  document.body.classList.toggle("board-fullscreen-lock", isBoardTab);
  const bodyShell = document.getElementById("app-body-shell");
  if (bodyShell) {
    bodyShell.classList.toggle("overflow-hidden", isBoardTab);
  }

  if (isPdfTab) {
    applyWorkspaceSplitStyles(main, panel, resizer, false, isBoardTab, isDesktopWide);
    main.className = "hidden";
    panel.className = `flex flex-col flex-none w-full min-w-0 min-h-0 overflow-hidden ${APP.headerCollapsed ? "pdf-tab-collapsed" : "pdf-tab-open"} bg-slate-100/70 dark:bg-slate-950/60`;
  } else if (showSplit) {
    applyWorkspaceSplitStyles(main, panel, resizer, true, isBoardTab, isDesktopWide);
  } else {
    applyWorkspaceSplitStyles(main, panel, resizer, false, isBoardTab, isDesktopWide);
    main.className = isBoardTab
      ? "flex-1 p-0 pb-16 md:pb-0 min-w-0 min-h-0 flex flex-col overflow-hidden"
      : "flex-1 p-4 sm:p-6 pb-24 md:pb-10 min-w-0";
    panel.className = "hidden flex-col min-w-0 bg-slate-100/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800";
  }

  if (showPdf) {
    PDFViewer.ensureRendered(forceRender);
  } else {
    PDFViewer.renderHeaderIndicator();
  }
}

function togglePdfFromHeader() {
  const isDesktopWide = window.innerWidth >= 1024;
  if (isDesktopWide) {
    if (APP.activeTab === "pdf") {
      APP.pdfSplitOpen = true;
      switchTab(APP.lastStudyTab || "overview");
    } else {
      APP.pdfSplitOpen = !APP.pdfSplitOpen;
      syncPdfLayout();
    }
  } else {
    if (APP.activeTab === "pdf") {
      switchTab(APP.lastStudyTab || "overview");
    } else {
      switchTab("pdf");
    }
  }
}

function togglePdfMode() {
  if (APP.activeTab === "pdf") {
    APP.pdfSplitOpen = true;
    switchTab(APP.lastStudyTab || "overview");
  } else {
    APP.pdfSplitOpen = false;
    switchTab("pdf");
  }
}

function closePdfSplit() {
  APP.pdfSplitOpen = false;
  syncPdfLayout();
}

async function jumpToPdfPage(pageNum) {
  const p = Math.max(1, parseInt(pageNum, 10) || 1);
  if (window.innerWidth >= 1024) {
    if (APP.activeTab !== "pdf") APP.pdfSplitOpen = true;
    syncPdfLayout();
  } else if (APP.activeTab !== "pdf") {
    switchTab("pdf");
  }

  if (!APP.currentPdfRecord) {
    showToast(`Carregue um arquivo PDF para visualizar a página ${p}.`, "info");
    return;
  }

  await PDFViewer.ensureRendered();
  await PDFViewer.goToPage(p, true);
}

window.addEventListener("resize", () => {
  syncPdfLayout();
  PDFViewer.onViewportResized();
});

/* =========================================================================
   10. INICIALIZAÇÃO (COMEÇA COMPLETAMENTE VAZIA QUANDO NÃO HÁ DADOS SALVOS)
========================================================================= */
async function loadPaperById(paperId) {
  const paper = await DB.getPaper(paperId);
  if (!paper) return;
  let state = await DB.getUserState(paperId);
  if (!state) {
    state = defaultUserState(paperId);
    await DB.saveUserState(state);
  }
  APP.currentPaper = paper;
  APP.currentUserState = state;
  loadStopwatchFromCurrentContext();
  localStorage.setItem("paperdash-last-paper", paperId);
  await BoardEditor.loadForCurrentContext();
  if (typeof KanbanBoard !== "undefined") await KanbanBoard.loadForCurrentContext();
  renderHeader();
  renderNavigation();
  renderActiveModule();
}

window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  initSidebar();
  initDesktopNavDrag();
  applyHeaderActionsOrder();
  initHeaderActionsDrag();
  initHeaderCollapse();
  applyStopwatchVisibility();
  applyHeaderActionsVisibility();
  bindSectionHighlightEvents();
  renderStopwatchDisplay();
  if (typeof MusicPlayer !== "undefined") MusicPlayer.init();
  bindDeepDiveImageShortcuts();
  if (isNavTabHidden(APP.activeTab)) {
    const firstVisible = getOrderedModules().find(m => !isNavTabHidden(m.id));
    if (firstVisible) APP.activeTab = firstVisible.id;
  }
  const savedPdfMode = localStorage.getItem("paperdash-pdf-view-mode");
  if (["scroll", "single", "double"].includes(savedPdfMode)) {
    APP.pdfViewMode = savedPdfMode;
  }
  APP.pdfAnnotsSidebarOpen = localStorage.getItem("paperdash-pdf-annots-sidebar") === "1";
  APP.pdfAnnotsSidebarCollapsed = localStorage.getItem("paperdash-pdf-annots-collapsed") === "1";
  const savedSplitOri = localStorage.getItem("paperdash-split-orientation");
  if (savedSplitOri === "horizontal" || savedSplitOri === "vertical") {
    APP.splitOrientation = savedSplitOri;
  }
  const savedSplitRatio = parseFloat(localStorage.getItem("paperdash-split-ratio"));
  if (Number.isFinite(savedSplitRatio) && savedSplitRatio >= 20 && savedSplitRatio <= 80) {
    APP.splitRatio = savedSplitRatio;
  }
  initWorkspaceSplitResizer();
  PDFViewer.bindGestures();
  try {
    await DB.open();
    try {
      const savedPdf = await DB.getActivePdf();
      if (savedPdf && savedPdf.data) {
        APP.currentPdfRecord = savedPdf;
        await PDFViewer.loadAnnotationsForCurrentPdf();
      }
    } catch (pdfErr) {
      console.warn("Aviso ao restaurar PDF ativo:", pdfErr);
    }
    PDFViewer.renderHeaderIndicator();

    const papers = await DB.getAllPapers();
    if (papers.length) {
      const lastId = localStorage.getItem("paperdash-last-paper");
      const initial = papers.find(p => p.paper_id === lastId) || papers[0];
      await loadPaperById(initial.paper_id);
    } else {
      setEmptyWorkspace();
    }
  } catch (err) {
    console.error("Erro ao iniciar IndexedDB:", err);
    DB.available = false;
    setEmptyWorkspace();
    showToast("Rodando em memória (IndexedDB indisponível neste contexto).", "info");
  }

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch((swErr) => {
      console.warn("Aviso ao registrar Service Worker:", swErr);
    });
  }
});
