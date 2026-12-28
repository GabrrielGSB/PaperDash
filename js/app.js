/* =========================================================================
   2. CAMADA DE PERSISTÊNCIA OFFLINE (IndexedDB — PaperDashDB v2)
========================================================================= */
const DB = {
  db: null,
  available: true,
  open() {
    return new Promise((resolve, reject) => {
      if (this.db) return resolve(this.db);
      const req = indexedDB.open("PaperDashDB", 10);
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
        if (!db.objectStoreNames.contains("circuits")) {
          const cs = db.createObjectStore("circuits", { keyPath: "circuit_id" });
          cs.createIndex("by_paper", "paper_ref", { unique: false });
          cs.createIndex("by_updated", "updated_at", { unique: false });
        }
        if (!db.objectStoreNames.contains("spice_models")) {
          const ms = db.createObjectStore("spice_models", { keyPath: "model_id" });
          ms.createIndex("by_name", "name", { unique: true });
        }
        if (!db.objectStoreNames.contains("models3d")) {
          db.createObjectStore("models3d", { keyPath: "model_id" });
        }
        for (const [store, keyPath] of [["graphs", "graph_id"], ["graph_presets", "preset_id"], ["graph_style_snapshots", "style_id"]]) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath });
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
  deleteBoard(boardId) { return this._tx("boards", "readwrite", s => s.delete(boardId)); },
  getBoardKeys() { return this._tx("boards", "readonly", s => s.getAllKeys()); },
  getBoardAsset(assetId) { return this._tx("board_assets", "readonly", s => s.get(assetId)); },
  saveBoardAsset(record) { return this._tx("board_assets", "readwrite", s => s.put(record)); },
  getKanban(kanbanId) { return this._tx("kanbans", "readonly", s => s.get(kanbanId)); },
  saveKanban(record) { return this._tx("kanbans", "readwrite", s => s.put(record)); },
  deleteKanban(kanbanId) { return this._tx("kanbans", "readwrite", s => s.delete(kanbanId)); },
  getAllAudioTracks() { return this._tx("audio_tracks", "readonly", s => s.getAll()); },
  getAudioTrack(id) { return this._tx("audio_tracks", "readonly", s => s.get(id)); },
  saveAudioTrack(record) { return this._tx("audio_tracks", "readwrite", s => s.put(record)); },
  deleteAudioTrack(id) { return this._tx("audio_tracks", "readwrite", s => s.delete(id)); },

  /* ---- SPICE Studio: circuitos e modelos (memória sempre atualizada; IndexedDB se disponível) ---- */
  async getAllCircuits() {
    if (this.available) {
      try { return await this._tx("circuits", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.spiceCircuitMemory);
  },
  async getCircuit(id) {
    if (this.available) {
      try { return (await this._tx("circuits", "readonly", s => s.get(id))) || null; } catch (e) { /* cai para memória */ }
    }
    return APP.spiceCircuitMemory[id] || null;
  },
  async saveCircuit(rec) {
    APP.spiceCircuitMemory[rec.circuit_id] = rec;
    if (this.available) await this._tx("circuits", "readwrite", s => s.put(rec));
  },
  async deleteCircuit(id) {
    delete APP.spiceCircuitMemory[id];
    if (this.available) await this._tx("circuits", "readwrite", s => s.delete(id));
  },
  async getAllModels3d() {
    if (this.available) {
      try { return await this._tx("models3d", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.model3dMemory);
  },
  async saveModel3d(rec) {
    APP.model3dMemory[rec.model_id] = rec;
    if (this.available) await this._tx("models3d", "readwrite", s => s.put(rec));
  },
  async deleteModel3d(id) {
    delete APP.model3dMemory[id];
    if (this.available) await this._tx("models3d", "readwrite", s => s.delete(id));
  },
  async getAllGraphs() {
    if (this.available) {
      try { return await this._tx("graphs", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphMemory);
  },
  async saveGraph(rec) {
    APP.graphMemory[rec.graph_id] = rec;
    if (this.available) await this._tx("graphs", "readwrite", s => s.put(rec));
  },
  async deleteGraph(id) {
    delete APP.graphMemory[id];
    if (this.available) await this._tx("graphs", "readwrite", s => s.delete(id));
  },
  async getAllGraphPresets() {
    if (this.available) {
      try { return await this._tx("graph_presets", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphPresetMemory);
  },
  async saveGraphPreset(rec) {
    APP.graphPresetMemory[rec.preset_id] = rec;
    if (this.available) await this._tx("graph_presets", "readwrite", s => s.put(rec));
  },
  async deleteGraphPreset(id) {
    delete APP.graphPresetMemory[id];
    if (this.available) await this._tx("graph_presets", "readwrite", s => s.delete(id));
  },
  async getAllGraphStyleSnapshots() {
    if (this.available) {
      try { return await this._tx("graph_style_snapshots", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphStyleMemory);
  },
  async saveGraphStyleSnapshot(rec) {
    APP.graphStyleMemory[rec.style_id] = rec;
    if (this.available) await this._tx("graph_style_snapshots", "readwrite", s => s.put(rec));
  },
  async getAllSpiceModels() {
    if (this.available) {
      try { return await this._tx("spice_models", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.spiceModelMemory);
  },
  async getSpiceModel(id) {
    if (this.available) {
      try { return (await this._tx("spice_models", "readonly", s => s.get(id))) || null; } catch (e) { /* cai para memória */ }
    }
    return APP.spiceModelMemory[id] || null;
  },
  async saveSpiceModel(rec) {
    APP.spiceModelMemory[rec.model_id] = rec;
    if (this.available) await this._tx("spice_models", "readwrite", s => s.put(rec));
  },
  async deleteSpiceModel(id) {
    delete APP.spiceModelMemory[id];
    if (this.available) await this._tx("spice_models", "readwrite", s => s.delete(id));
  }
};

/* =========================================================================
   3. ESTADO DA APLICAÇÃO
========================================================================= */
/* =========================================================================
   2B. DETECÇÃO DE SISTEMA OPERACIONAL & PERFIL DE PROGRAMAÇÃO
   ========================================================================= */
window.PaperDashPlatform = {
  STORAGE_KEY: "paperdash-programming-os",
  serverHealth: null,

  OS_CONFIGS: {
    linux: {
      id: "linux",
      label: "Linux",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: true,
      installHint: "sudo apt install g++ gcc gdb"
    },
    windows: {
      id: "windows",
      label: "Windows",
      pythonBin: "python",
      startCommand: "python server/cpp_bridge.py",
      scriptCommand: "server\\start_cpp_bridge.bat",
      exeExt: ".exe",
      exeLabel: ".exe",
      linkMath: false,
      linkPthread: false,
      marchNative: true,
      installHint: "Instale MSYS2 / MinGW-w64 (g++ e gdb) no PATH"
    },
    macos: {
      id: "macos",
      label: "macOS",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: false,
      installHint: "xcode-select --install (ou brew install gcc gdb)"
    },
    android: {
      id: "android",
      label: "Android (Termux)",
      pythonBin: "python3",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeExt: "",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      marchNative: false,
      installHint: "pkg install python clang gdb"
    }
  },

  detectClientOS() {
    try {
      const uadPlat = String(navigator.userAgentData?.platform || "").toLowerCase();
      const plat = String(navigator.platform || "").toLowerCase();
      const ua = String(navigator.userAgent || "").toLowerCase();
      const combined = `${uadPlat} ${plat} ${ua}`;
      if (combined.includes("android")) return "android";
      if (combined.includes("iphone") || combined.includes("ipad") || combined.includes("ipod")) return "macos";
      if (combined.includes("win")) return "windows";
      if (combined.includes("mac") || combined.includes("darwin")) return "macos";
      if (combined.includes("linux") || combined.includes("x11")) return "linux";
    } catch (_) { }
    return "linux";
  },

  getMode() {
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved && (saved === "auto" || this.OS_CONFIGS[saved])) return saved;
    } catch (_) { }
    return "auto";
  },

  setMode(mode) {
    const valid = mode === "auto" || !!this.OS_CONFIGS[mode];
    const next = valid ? mode : "auto";
    try { localStorage.setItem(this.STORAGE_KEY, next); } catch (_) { }
    if (typeof window.CppStudio !== "undefined" && typeof window.CppStudio.applyPlatformConfig === "function") {
      window.CppStudio.applyPlatformConfig(true);
    }
    if (typeof renderAppSettingsOptions === "function" && document.getElementById("app-programming-options")) {
      renderAppSettingsOptions();
    }
    return next;
  },

  setServerHealth(healthData) {
    if (!healthData || typeof healthData !== "object") return;
    this.serverHealth = healthData;
    if (this.getMode() === "auto" && typeof window.CppStudio !== "undefined" && typeof window.CppStudio.applyPlatformConfig === "function") {
      window.CppStudio.applyPlatformConfig(false);
    }
  },

  getServerOSFamily() {
    const fam = String(this.serverHealth?.os_family || "").toLowerCase();
    if (this.OS_CONFIGS[fam]) return fam;
    const plat = String(this.serverHealth?.platform || "").toLowerCase();
    if (plat.startsWith("win")) return "windows";
    if (plat === "darwin") return "macos";
    if (plat.startsWith("linux")) return "linux";
    return null;
  },

  getEffectiveOS() {
    const mode = this.getMode();
    if (mode !== "auto" && this.OS_CONFIGS[mode]) return mode;
    const serverOs = this.getServerOSFamily();
    if (serverOs && this.OS_CONFIGS[serverOs]) return serverOs;
    return this.detectClientOS();
  },

  getConfig() {
    const osId = this.getEffectiveOS();
    const base = this.OS_CONFIGS[osId] || this.OS_CONFIGS.linux;
    const mode = this.getMode();
    const rec = mode === "auto" ? this.serverHealth?.recommended : null;
    return {
      ...base,
      mode,
      detectedOS: this.detectClientOS(),
      serverOS: this.getServerOSFamily(),
      startCommand: rec?.start_command || base.startCommand,
      scriptCommand: rec?.script_command || base.scriptCommand,
      cppCompiler: rec?.cpp_compiler || (this.serverHealth?.tools?.["g++"] ? "g++" : (this.serverHealth?.tools?.["clang++"] ? "clang++" : "g++")),
      cCompiler: rec?.c_compiler || (this.serverHealth?.tools?.gcc ? "gcc" : (this.serverHealth?.tools?.clang ? "clang" : "gcc")),
      terminal: rec?.terminal || null
    };
  },

  getStartCommand() {
    return this.getConfig().startCommand;
  },

  getScriptCommand() {
    return this.getConfig().scriptCommand;
  },

  getExeLabel() {
    return this.getConfig().exeLabel;
  },

  getBoardRunnerFlags(lang = "cpp") {
    const cfg = this.getConfig();
    const flags = [lang === "c" ? "-std=c11" : "-std=c++20", "-O3"];
    if (cfg.marchNative) flags.push("-march=native");
    if (lang === "c" && cfg.linkMath) flags.push("-lm");
    if (cfg.linkPthread) flags.push("-pthread");
    return flags;
  }
};

const APP = {
  currentPaper: null,
  currentUserState: null,
  activeTab: "overview",
  overviewEdit: null,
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
  spiceCircuitMemory: {},
  spiceModelMemory: {},
  model3dMemory: {},
  graphMemory: {},
  graphPresetMemory: {},
  graphStyleMemory: {},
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

/* ---------------- módulos baixáveis ---------------- */
// Baixado = existe o cache do módulo. Sem o service worker (ou antes dele separar os módulos),
// tudo conta como baixado. Módulo já carregado continua utilizável até recarregar a página
const ModuleState = {
  removed: new Set(),
  loaded: {
    board: () => typeof BoardEditor !== "undefined",
    kanban: () => typeof KanbanBoard !== "undefined",
    pdf: () => typeof window.PDFViewer !== "undefined",
    cpp: () => typeof window.CppStudio !== "undefined",
    markdown: () => typeof window.MarkdownStudio !== "undefined",
    latex: () => typeof window.LatexStudio !== "undefined",
    spice: () => typeof window.SpiceStudio !== "undefined",
    model3d: () => !!window.Model3DStudio?.combine, // a Lousa carrega só o esboço dele
    graficos: () => typeof window.GraficosStudio !== "undefined"
  },
  get manifest() { return window.PAPERDASH_MODULE_MANIFEST; },
  async refresh() {
    if (!("caches" in window) || !this.manifest) return;
    const keys = await caches.keys();
    // Antes de a instalação terminar, vale a escolha das boas-vindas: o que não foi marcado não está baixado
    let choice = null;
    if (!keys.includes("paperdash-modules-managed")) {
      if (keys.includes("paperdash-welcome-choice")) choice = await (await caches.open("paperdash-welcome-choice")).match("./welcome-choice").then((r) => r?.json()).catch(() => null);
      if (!choice) return this.removed.clear();
    }
    this.removed.clear();
    for (const module of this.manifest.modules) {
      const own = keys.filter((k) => k.startsWith(`paperdash-module-${module.id}-v`));
      if (!own.length && !choice?.includes(module.id)) this.removed.add(module.id);
    }
  },
  // Quem chega pelo link de uma sala abre o módulo dela mesmo sem o ter baixado: os arquivos vêm do servidor da sala
  invited: ((query) => (query.has("room") ? "board" : query.has("room3d") ? "model3d" : null))(new URLSearchParams(location.search)),
  canOpen(id) { return id === this.invited || !this.removed.has(id) || !!this.loaded[id]?.(); }
};
window.ModuleState = ModuleState;

// Lousa e Quadro trabalham desde a abertura: são carregados antes dos dados, se estiverem baixados
async function loadBootModules() {
  const wanted = (ModuleState.manifest?.modules || []).filter((m) => m.boot && ModuleState.canOpen(m.id) && !ModuleState.loaded[m.id]());
  const afterLoad = document.readyState === "complete";
  await Promise.all(wanted.flatMap((m) => m.boot).map((src) => new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false; // executa na ordem em que foi pedido
    script.onload = resolve;
    script.onerror = () => { console.warn("Não carregou:", src); resolve(); };
    document.head.appendChild(script);
  })));
  if (afterLoad && wanted.some((m) => m.id === "board")) window.Collab?.init();
}

const VENDORS = { mermaid: "./vendor/mermaid/mermaid.min.js", html2canvas: "./vendor/html2canvas/html2canvas.min.js" };
const vendorLoads = {};
function ensureVendor(name) {
  if (window[name]) return Promise.resolve();
  return (vendorLoads[name] ||= loadScriptOnce(VENDORS[name]).catch(() => { delete vendorLoads[name]; }));
}
window.ensureVendor = ensureVendor;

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
  },
  {
    id: "cpp",
    label: "C/C++ Studio",
    short: "C/C++",
    icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9.5L5.5 12l3 2.5M15.5 9.5l3 2.5-3 2.5M13 8.5l-2 7"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
  },
  {
    id: "markdown",
    label: "Markdown",
    short: "MD",
    icon: `<rect stroke="none" x="3.5" y="5" width="17" height="14" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 15V9l3 3.5L12.5 9v6M17.5 9v6m0 0l-2-2m2 2l2-2"/><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>`
  },
  {
    id: "latex",
    label: "LaTeX",
    short: "TeX",
    icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 9.5h4M8.5 9.5v5.5M12.5 11.5l3 3.5m0-3.5l-3 3.5"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
  },
  {
    id: "spice",
    label: "SPICE Studio",
    short: "SPICE",
    icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 13.5h2l1.5-4 3 7 1.5-3h4"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
  },
  {
    id: "model3d",
    label: "Modelagem 3D",
    short: "3D",
    icon: `<path stroke="none" d="M12 12l8-4.5v9L12 21V12z" fill="currentColor" fill-opacity="0.3"/><path stroke="none" d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 9l8-4.5M12 12L4 7.5M12 12v9"/>`
  },
  {
    id: "graficos",
    label: "Gráficos",
    short: "Gráficos",
    icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 7v9.5h10.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 14.5c1.8 0 1.8-5 3.6-5s1.8 5 3.6 5 1.8-3.4 3.3-3.4"/><circle stroke="none" cx="14.2" cy="14.5" r="1.35" fill="currentColor" fill-opacity="0.45"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
  }
];
// "storage" (página Armazenamento) não é módulo: abre pelas Configurações e não aparece na barra lateral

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

// Modo alarme: contagem regressiva separada, para não mexer no tempo de estudo do cronômetro.
const TIMER_STATE = {
  on: localStorage.getItem("paperdash-timer-mode") === "1",
  running: false,
  remainingMs: 0,
  durationMs: 0,
  endAt: 0,
  intervalId: null,
  audio: null,
  beepId: null
};

function timerRemainingMs() {
  return Math.max(0, TIMER_STATE.running ? TIMER_STATE.endAt - Date.now() : TIMER_STATE.remainingMs);
}

// Segundos mostrados no cabeçalho e nas Configurações, conforme o modo.
function clockSeconds() {
  return TIMER_STATE.on ? Math.ceil(timerRemainingMs() / 1000) : getStopwatchTotalSeconds();
}

function refreshTimerViews() {
  renderStopwatchDisplay();
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
}

function pauseTimer() {
  TIMER_STATE.remainingMs = timerRemainingMs();
  TIMER_STATE.running = false;
  clearInterval(TIMER_STATE.intervalId);
  refreshTimerViews();
}

function toggleTimer() {
  if (TIMER_STATE.running) return pauseTimer();
  if (TIMER_STATE.remainingMs <= 0) {
    showToast("Defina o tempo do alarme com o botão + nas Configurações.", "info");
    return;
  }
  // o navegador só libera som a partir de um clique, então o áudio é preparado aqui
  try {
    TIMER_STATE.audio = TIMER_STATE.audio || new (window.AudioContext || window.webkitAudioContext)();
    TIMER_STATE.audio.resume();
  } catch (e) { }
  TIMER_STATE.running = true;
  TIMER_STATE.endAt = Date.now() + TIMER_STATE.remainingMs;
  clearInterval(TIMER_STATE.intervalId);
  TIMER_STATE.intervalId = setInterval(() => {
    if (timerRemainingMs() <= 0) return finishTimer();
    renderStopwatchDisplay();
  }, 250);
  refreshTimerViews();
}

function resetTimer() {
  TIMER_STATE.running = false;
  TIMER_STATE.remainingMs = 0;
  TIMER_STATE.durationMs = 0;
  clearInterval(TIMER_STATE.intervalId);
  refreshTimerViews();
}

function adjustTimer(deltaMs) {
  TIMER_STATE.remainingMs = Math.max(0, timerRemainingMs() + deltaMs);
  TIMER_STATE.durationMs = TIMER_STATE.remainingMs;
  if (TIMER_STATE.running) TIMER_STATE.endAt = Date.now() + TIMER_STATE.remainingMs;
  refreshTimerViews();
}

function beepTimer() {
  const audio = TIMER_STATE.audio;
  if (!audio) return;
  [0, 0.25, 0.5].forEach(delay => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + delay;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.2);
  });
}

function finishTimer() {
  TIMER_STATE.running = false;
  clearInterval(TIMER_STATE.intervalId);
  TIMER_STATE.remainingMs = TIMER_STATE.durationMs; // pronto para repetir
  refreshTimerViews();
  dismissTimerAlert();
  const box = document.createElement("div");
  box.id = "timer-alert";
  box.setAttribute("role", "alertdialog");
  box.innerHTML = `<div><strong>O tempo acabou!</strong><button type="button" onclick="dismissTimerAlert()">OK</button></div>`;
  document.body.appendChild(box);
  box.querySelector("button").focus();
  beepTimer();
  let repeats = 0;
  TIMER_STATE.beepId = setInterval(() => {
    if (++repeats >= 20) return clearInterval(TIMER_STATE.beepId);
    beepTimer();
  }, 1500);
}

function dismissTimerAlert() {
  clearInterval(TIMER_STATE.beepId);
  document.getElementById("timer-alert")?.remove();
}

function toggleTimerMode() {
  if (TIMER_STATE.running) pauseTimer();
  if (STOPWATCH_STATE.running) pauseStopwatch(true);
  dismissTimerAlert();
  TIMER_STATE.on = !TIMER_STATE.on;
  try {
    localStorage.setItem("paperdash-timer-mode", TIMER_STATE.on ? "1" : "0");
  } catch (e) { }
  refreshTimerViews();
}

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

// Botões do menu superior que só precisam aparecer ou sumir.
const HEADER_HIDEABLE = [
  { key: "themebtn", btnId: "header-theme-btn", label: "Botão de tema", icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>' },
  { key: "perf", btnId: "header-perf-btn", label: "Desempenho", icon: '<path d="M3.5 17a8.5 8.5 0 1 1 17 0M12 17l4-6"/>' },
  { key: "tutorial", btnId: "header-tutorial-btn", label: "Tutorial", icon: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/>' },
  { key: "gdrive", btnId: "header-gdrive-btn", label: "Backup em pasta", icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17v-6M9.500 13.500L12 11l2.500 2.500"/>' },
  { key: "backup", btnId: "backup-btn", label: "Exportar backup", icon: '<path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>' },
  { key: "import", btnId: "header-import-btn", label: "Importar ou mesclar JSON", icon: '<path d="M12 5v14m7-7H5"/>' },
  { key: "library", btnId: "header-library-btn", label: "Biblioteca Local", icon: '<path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.500 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.500 18s3.332.477 4.500 1.253m0-13C13.168 5.477 14.754 5 16.500 5c1.747 0 3.332.477 4.500 1.253v13C19.832 18.477 18.247 18 16.500 18c-1.746 0-3.332.477-4.500 1.253"/>' }
];

// Janela de desempenho: o arquivo só é carregado no primeiro uso, para não pesar em quem não a abre
function togglePerfMonitor() {
  const open = () => window.PerfMonitor.toggle();
  if (window.PerfMonitor) return open();
  loadScriptOnce("./js/perf-monitor.js").then(open).catch(() => showToast("Não foi possível abrir a janela de desempenho.", "error"));
}

function applyHeaderActionsVisibility() {
  HEADER_HIDEABLE.forEach(({ key, btnId }) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const show = isHeaderActionEnabled(key);
    btn.classList.toggle("hidden", !show);
    btn.style.display = show ? "" : "none";
  });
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
  const running = TIMER_STATE.on ? TIMER_STATE.running : STOPWATCH_STATE.running;
  if (btn) btn.setAttribute("data-active", running ? "true" : "false");
  const current = document.getElementById("app-stopwatch-current-time");
  if (current) current.textContent = formatStopwatchTime(clockSeconds());
  if (disp) {
    disp.textContent = formatStopwatchTime(clockSeconds());
    disp.classList.toggle("text-brand-600", running);
    disp.classList.toggle("dark:text-brand-400", running);
    disp.classList.toggle("text-slate-500", !running);
    disp.classList.toggle("dark:text-slate-400", !running);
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
  if (TIMER_STATE.on) return toggleTimer();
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
  if (TIMER_STATE.on) return resetTimer();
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

// Zerar pede dois cliques com o botão direito, para um clique sem querer não apagar o tempo.
let lastStopwatchRightClick = 0;
function rightClickStopwatch() {
  const now = Date.now();
  if (now - lastStopwatchRightClick > 600) {
    lastStopwatchRightClick = now;
    showToast("Clique de novo com o botão direito para zerar.", "info");
    return;
  }
  lastStopwatchRightClick = 0;
  resetStopwatch();
}

function adjustStopwatchTime(amount, unit = "min", sign = -1) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) {
    showToast("Informe um valor maior que zero.", "info");
    return;
  }
  const deltaMs = Math.round(n * ({ sec: 1, hour: 3600 }[unit] || 60) * 1000);
  if (TIMER_STATE.on) return adjustTimer(sign * deltaMs);
  if (STOPWATCH_STATE.running && STOPWATCH_STATE.lastTickAt) {
    STOPWATCH_STATE.elapsedMs += Math.max(0, Date.now() - STOPWATCH_STATE.lastTickAt);
    STOPWATCH_STATE.lastTickAt = Date.now();
  }
  STOPWATCH_STATE.elapsedMs = Math.max(0, STOPWATCH_STATE.elapsedMs + sign * deltaMs);
  renderStopwatchDisplay();
  syncStopwatchToUserState(true);
  if (document.getElementById("app-stopwatch-current-time")) renderAppSettingsOptions();
  showToast(`${sign < 0 ? "Retirado" : "Somado"} ${n} ${{ sec: "s", hour: "h" }[unit] || "min"} ${sign < 0 ? "do" : "ao"} cronômetro.`, "info");
}

function adjustStopwatchTimeFromSettings(sign) {
  const valEl = document.getElementById("app-stopwatch-subtract-val");
  const unitEl = document.getElementById("app-stopwatch-subtract-unit");
  adjustStopwatchTime(valEl?.value, unitEl?.value || "min", sign);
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
    // As marcas de estilo da Lousa (board-text-styles.js) não fazem parte do título
    const base = slugifyMarkdownHeading(String(text || raw).replace(/[\uE000-\uF8FF]/g, "")) || `secao-${level}`;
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
    breaks: false,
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

  await ensureVendor("mermaid");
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
            await migrateSpiceCircuitsPaperRef(blankId, parsed.paper_id);
            await moveProjectContent(blankId, parsed.paper_id);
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

/* =========================================================================
   6. EXPORTAR BACKUP & BIBLIOTECA
========================================================================= */
/* ---- SPICE Studio: circuitos vinculados a um paper (seção 3.7 do plano) ---- */
async function getSpiceCircuitsForPaper(paperId) {
  try {
    const all = await DB.getAllCircuits();
    return (all || []).filter(c => c && c.paper_ref === `paper:${paperId}`);
  } catch (err) {
    console.warn("Aviso ao ler circuitos SPICE:", err);
    return [];
  }
}

// Remove dados transitórios (resultados/curvas/cache) e mantém apenas o circuito + savedSnapshot leve.
function sanitizeSpiceCircuitForBackup(circuit) {
  const clean = JSON.parse(JSON.stringify(circuit));
  for (const key of Object.keys(clean)) {
    if (key.startsWith("_") || ["last_result", "results", "raw_data", "waveforms", "sim_cache"].includes(key)) {
      delete clean[key];
    }
  }
  return clean;
}

async function migrateSpiceCircuitsPaperRef(oldPaperId, newPaperId) {
  const list = await getSpiceCircuitsForPaper(oldPaperId);
  for (const c of list) {
    await DB.saveCircuit({ ...c, paper_ref: `paper:${newPaperId}`, updated_at: new Date().toISOString() });
  }
}

/* ---- Conteúdo por projeto ---- */
// Os módulos leem o banco e o projeto aberto pelo window (const não vira propriedade dele)
window.DB = DB;
window.APP = APP;

// APP.scopeId é o projeto aberto. Modelos, gráficos, Markdown, LaTeX e circuitos pertencem a um projeto.
// O que já existia solto fica com o primeiro projeto aberto depois desta mudança ("legacy owner").
const LEGACY_OWNER_KEY = "paperdash-legacy-owner";

function projectRef(paperId = APP.scopeId) {
  return paperId ? `paper:${paperId}` : null;
}

function legacyProjectRef() {
  return projectRef(localStorage.getItem(LEGACY_OWNER_KEY) || APP.scopeId);
}

// Chave do localStorage do projeto aberto
function projectKey(base, paperId = APP.scopeId) {
  if (!paperId) return base;
  const key = `${base}:${paperId}`;
  if (localStorage.getItem(LEGACY_OWNER_KEY) === paperId && localStorage.getItem(key) === null) {
    const old = localStorage.getItem(base);
    if (old !== null) {
      localStorage.removeItem(base);
      try { localStorage.setItem(key, old); } catch (_) { localStorage.setItem(base, old); return base; }
    }
  }
  return key;
}

// Registros do banco que são do projeto; os sem dono são adotados antes
async function projectRecords(all, save, ref = projectRef()) {
  const loose = legacyProjectRef();
  for (const record of all || []) {
    if ((!record.paper_ref || record.paper_ref === "global") && loose) {
      record.paper_ref = loose;
      await save(record);
    }
  }
  return (all || []).filter(r => !loose || r.paper_ref === ref);
}

// Grava o que os módulos têm pendente (ainda no projeto atual)
async function leaveProjectModules() {
  for (const studio of [window.GraficosStudio, window.MarkdownStudio, window.LatexStudio, window.Model3DStudio, window.SpiceStudio]) {
    try { await studio?.leaveProject?.(); } catch (err) { console.warn("Aviso ao trocar de projeto:", err); }
  }
}

// Esquece o que está em memória; cada módulo relê o projeto atual ao ser desenhado
function enterProjectModules() {
  for (const studio of [window.GraficosStudio, window.MarkdownStudio, window.LatexStudio, window.Model3DStudio, window.SpiceStudio]) {
    try { studio?.enterProject?.(); } catch (err) { console.warn("Aviso ao trocar de projeto:", err); }
  }
}

async function switchProjectScope(paperId) {
  const next = paperId || null;
  if ((APP.scopeId || null) === next) return;
  await leaveProjectModules();
  APP.scopeId = next;
  if (next && !localStorage.getItem(LEGACY_OWNER_KEY)) localStorage.setItem(LEGACY_OWNER_KEY, next);
  enterProjectModules();
}

/* ---- arquivos da Lousa (a janela é js/board-editor/board-files.js) ----
   Cada documento tem um índice: { files: [{ id, name, folderId }], folders: [{ id, name, parentId }], current }.
   A primeira lousa guarda o id de antes de haver arquivos ("paper:<id>"); as outras são "paper:<id>#<código>" */
const BoardIndex = {
  _cache: {},
  base(paperId = APP.currentPaper?.paper_id) { return paperId ? `paper:${paperId}` : "global-board"; },
  key(base) { return `paperdash-board-files:${base}`; },

  read(base = this.base()) {
    if (this._cache[base]) return this._cache[base];
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.key(base))); } catch (_) { /* índice ilegível: recomeça e recupera as lousas do banco */ }
    const index = {
      files: Array.isArray(saved?.files) ? saved.files.filter(f => f?.id && f.name) : [],
      folders: Array.isArray(saved?.folders) ? saved.folders.filter(f => f?.id && f.name) : [],
      current: saved?.current
    };
    if (!index.files.length) index.files.push({ id: base, name: "Lousa", folderId: null });
    if (!index.files.some(f => f.id === index.current)) index.current = index.files[0].id;
    return (this._cache[base] = index);
  },

  write(index, base = this.base()) {
    this._cache[base] = index;
    try { localStorage.setItem(this.key(base), JSON.stringify(index)); } catch (e) { console.warn("Aviso ao guardar os arquivos da Lousa:", e); }
  },

  freeName(index, wanted) {
    const names = new Set(index.files.map(f => f.name));
    let name = wanted;
    for (let i = 2; names.has(name); i++) name = `${wanted} ${i}`;
    return name;
  },

  // Lousa que está no banco e sumiu do índice volta para a lista
  async adoptLost(base = this.base()) {
    if (!DB.available) return;
    const index = this.read(base), known = new Set(index.files.map(f => f.id));
    const lost = ((await DB.getBoardKeys().catch(() => [])) || []).filter(id => String(id).startsWith(`${base}#`) && !known.has(id));
    if (!lost.length) return;
    lost.forEach(id => index.files.push({ id, name: this.freeName(index, "Lousa recuperada"), folderId: null }));
    this.write(index, base);
  },

  record(id) {
    let live = typeof BoardEditor !== "undefined" && BoardEditor.board?.board_id === id ? BoardEditor.board : null;
    const root = live && BoardEditor._groupStack?.[0]; // dentro de um grupo, a lousa inteira está na base da pilha
    if (root) live = { ...live, viewport: root.parentViewport || live.viewport, nodes: root.parentNodes || live.nodes, arrows: root.parentArrows || live.arrows, strokes: root.parentStrokes || live.strokes, cadShapes: root.parentCadShapes || live.cadShapes };
    return Promise.resolve(live || APP.boardMemory[id] || (DB.available ? DB.getBoard(id).catch(() => null) : null));
  },

  // Backup: os ids vão sem o documento na frente, para valer em outro
  async pack(base) {
    const index = this.read(base);
    if (index.files.length === 1 && !index.folders.length && index.files[0].id === base && index.files[0].name === "Lousa") return null;
    const strip = id => id.slice(base.length), files = [];
    for (const f of index.files) files.push({ id: strip(f.id), name: f.name, folderId: f.folderId || null, board: JSON.parse(JSON.stringify(await this.record(f.id))) });
    return { files, folders: index.folders, current: strip(index.current) };
  },

  async unpack(data, base) {
    const index = this.read(base);
    let count = 0;
    for (const f of Array.isArray(data?.files) ? data.files : []) {
      if (!f?.name || typeof f.id !== "string" || (f.id && f.id[0] !== "#")) continue;
      const id = base + f.id;
      if (f.board && typeof f.board === "object") {
        APP.boardMemory[id] = { ...f.board, board_id: id };
        if (DB.available) await DB.saveBoard(APP.boardMemory[id]);
      }
      index.files = [...index.files.filter(old => old.id !== id), { id, name: String(f.name), folderId: f.folderId || null }];
      count++;
    }
    const folders = (Array.isArray(data?.folders) ? data.folders : []).filter(f => f?.id && f.name);
    index.folders = [...index.folders.filter(old => !folders.some(f => f.id === old.id)), ...folders];
    if (index.files.some(f => f.id === base + data?.current)) index.current = base + data.current;
    this.write(index, base);
    return count;
  },

  async move(from, to) {
    if (localStorage.getItem(this.key(from)) === null) return;
    const index = this.read(from), rename = id => to + id.slice(from.length);
    for (const f of index.files) {
      const rec = await this.record(f.id);
      if (rec) {
        APP.boardMemory[rename(f.id)] = { ...rec, board_id: rename(f.id) };
        if (DB.available) await DB.saveBoard(APP.boardMemory[rename(f.id)]);
      }
    }
    this.write({ files: index.files.map(f => ({ ...f, id: rename(f.id) })), folders: index.folders, current: rename(index.current) }, to);
    await this.clear(from);
  },

  // Apaga as lousas extras e o índice de um documento
  async clear(base) {
    for (const id of ((DB.available && await DB.getBoardKeys().catch(() => [])) || [])) {
      if (!String(id).startsWith(`${base}#`)) continue;
      delete APP.boardMemory[id];
      await DB.deleteBoard(id);
    }
    delete this._cache[base];
    localStorage.removeItem(this.key(base));
  }
};
window.BoardIndex = BoardIndex;

// Um projeto em branco substituído por um documento importado leva o conteúdo junto
async function moveProjectContent(oldId, newId) {
  await leaveProjectModules();
  const from = projectRef(oldId), to = projectRef(newId);
  for (const [all, save] of [["getAllModels3d", "saveModel3d"], ["getAllGraphs", "saveGraph"]]) {
    for (const r of (await DB[all]()) || []) if (r.paper_ref === from) await DB[save]({ ...r, paper_ref: to });
  }
  for (const base of ["paperdash-m3d-folders", "paperdash-m3d-images", "paperdash-m3d-last", "paperdash-graficos-last", "paperdash_md_studio_v1"]) {
    const value = localStorage.getItem(projectKey(base, oldId));
    if (value === null) continue;
    localStorage.removeItem(`${base}:${oldId}`);
    localStorage.setItem(`${base}:${newId}`, value);
  }
  await BoardIndex.move(from, to);
  if (localStorage.getItem(LEGACY_OWNER_KEY) === oldId) localStorage.setItem(LEGACY_OWNER_KEY, newId);
  enterProjectModules();
}

async function deleteProjectContent(paperId) {
  const ref = projectRef(paperId);
  await BoardIndex.clear(ref);
  for (const m of (await DB.getAllModels3d()) || []) if (m.paper_ref === ref) await DB.deleteModel3d(m.model_id);
  for (const g of (await DB.getAllGraphs()) || []) if (g.paper_ref === ref) await DB.deleteGraph(g.graph_id);
  for (const base of ["paperdash-m3d-folders", "paperdash-m3d-images", "paperdash-m3d-last", "paperdash-graficos-last", "paperdash_md_studio_v1"]) {
    localStorage.removeItem(`${base}:${paperId}`);
  }
}

/* ---- Modelagem 3D e Gráficos no backup ---- */
// Malhas importadas são binárias; no JSON viram { $bin: tipo, data: base64 }
function encodeBackupBinary(value) {
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { $bin: value.constructor.name, data: btoa(text) };
  }
  if (Array.isArray(value)) return value.map(encodeBackupBinary);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeBackupBinary(v)]));
  }
  return value;
}

function decodeBackupBinary(value) {
  if (Array.isArray(value)) return value.map(decodeBackupBinary);
  if (!value || typeof value !== "object") return value;
  if (typeof value.$bin === "string" && typeof value.data === "string") {
    const buffer = Uint8Array.from(atob(value.data), c => c.charCodeAt(0)).buffer;
    const Type = value.$bin !== "ArrayBuffer" && typeof window[value.$bin] === "function" ? window[value.$bin] : null;
    return Type ? new Type(buffer) : buffer;
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decodeBackupBinary(v)]));
}

function readStoredList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

async function addWorkshopToBackup(payload, paperId) {
  const ref = projectRef(paperId);
  const key = base => paperId ? projectKey(base, paperId) : base;
  try {
    // O modelo em branco criado ao abrir a aba não conta
    const models = (await projectRecords(await DB.getAllModels3d(), m => DB.saveModel3d(m), ref))
      .filter(m => m.features?.length || m.versions?.length || Object.keys(m.images || {}).length
        || m.folder_id || !/^Modelo( \d+)?$/.test(m.name || "")); // guardado numa pasta ou renomeado também conta
    const folders = readStoredList(key("paperdash-m3d-folders"));
    const images = [];
    for (const image of readStoredList(key("paperdash-m3d-images"))) {
      const asset = DB.available ? await DB.getBoardAsset(image.id) : null;
      if (asset?.data_url) images.push({ ...image, data_url: asset.data_url });
    }
    if (models.length || folders.length || images.length) {
      payload.model3d = { models: encodeBackupBinary(models), folders, images };
    }
  } catch (err) {
    console.warn("Aviso ao ler os modelos 3D para backup:", err);
  }
  try {
    await window.GraficosStudio?.leaveProject();
    const graphs = await projectRecords(await DB.getAllGraphs(), g => DB.saveGraph(g), ref);
    const presets = (await DB.getAllGraphPresets()) || [];
    const styles = (await DB.getAllGraphStyleSnapshots()) || [];
    if (graphs.length || presets.length || styles.length) payload.graphics = { graphs, presets, styles };
  } catch (err) {
    console.warn("Aviso ao ler os gráficos para backup:", err);
  }
}

// Junta por identificador: o que já existe aqui só é trocado por uma cópia mais nova
async function restoreModels3d(data, paperId) {
  const current = new Map(((await DB.getAllModels3d()) || []).map(m => [m.model_id, m]));
  const changed = [];
  for (const raw of data.models || []) {
    if (!raw?.model_id || !Array.isArray(raw.features)) continue;
    const old = current.get(raw.model_id);
    if (old && String(old.updated_at || "") >= String(raw.updated_at || "")) continue;
    const model = decodeBackupBinary(raw);
    if (paperId) model.paper_ref = projectRef(paperId);
    await DB.saveModel3d(model);
    changed.push(model);
  }
  const mergeList = (base, incoming) => {
    const key = paperId ? projectKey(base, paperId) : base;
    const list = readStoredList(key);
    const ids = new Set(list.map(i => i.id));
    const added = incoming.filter(i => i?.id && !ids.has(i.id));
    if (added.length) localStorage.setItem(key, JSON.stringify(list.concat(added)));
    return added;
  };
  mergeList("paperdash-m3d-folders", data.folders || []);
  for (const image of data.images || []) {
    if (!image?.id || !image.data_url || !DB.available) continue;
    if (!(await DB.getBoardAsset(image.id))) {
      await DB.saveBoardAsset({ asset_id: image.id, data_url: image.data_url, mime: "image/png", created_at: new Date().toISOString() });
    }
  }
  mergeList("paperdash-m3d-images", (data.images || []).map(({ data_url, ...meta }) => meta));

  return changed.length;
}

async function restoreGraphics(data, paperId) {
  const graphs = new Map(((await DB.getAllGraphs()) || []).map(g => [g.graph_id, g]));
  let restored = 0;
  for (const graph of data.graphs || []) {
    if (!graph?.graph_id) continue;
    const old = graphs.get(graph.graph_id);
    if (old && (old.updatedAt || 0) >= (graph.updatedAt || 0)) continue;
    await DB.saveGraph(paperId ? { ...graph, paper_ref: projectRef(paperId) } : graph);
    restored++;
  }
  const presets = (await DB.getAllGraphPresets()) || [];
  const ids = new Set(presets.map(p => p.preset_id));
  let number = presets.reduce((max, p) => Math.max(max, Number(p.presetNumber) || 0), 0);
  for (const preset of data.presets || []) {
    if (!preset?.preset_id || ids.has(preset.preset_id)) continue;
    await DB.saveGraphPreset({ ...preset, presetNumber: ++number });
  }
  const styles = new Set(((await DB.getAllGraphStyleSnapshots()) || []).map(s => s.style_id));
  for (const style of data.styles || []) {
    if (style?.style_id && !styles.has(style.style_id)) await DB.saveGraphStyleSnapshot(style);
  }
  return restored;
}

async function restoreBackupPayload(parsed, options = {}) {
  const { closeImportModal = false } = options;
  const paper = parsed?.paper_data || null;
  const hasLoose = !!parsed && ["board", "board_files", "kanban", "circuits", "pdf_annotations", "model3d", "graphics"].some(key => parsed[key]);
  if (!parsed || parsed.type !== "backup" || (paper ? !paper.paper_id : !hasLoose)) {
    throw new Error('Backup inválido: faltando "paper_data.paper_id".');
  }
  const paperId = paper?.paper_id || null;
  const boardId = paper ? `paper:${paperId}` : "global-board";
  const kanbanId = paper ? boardId : "global";
  const restoredItems = paper
    ? [`Backup "${paper.meta?.title || paperId}" restaurado`, "Conteúdo do documento carregado", "Progresso e anotações locais restaurados"]
    : ["Backup restaurado"];

  if (Array.isArray(parsed.board_assets) && parsed.board_assets.length) {
    for (const asset of parsed.board_assets) {
      if (!asset?.asset_id || !asset?.data_url) continue;
      if (typeof BoardEditor !== "undefined") BoardEditor.assetCache.set(asset.asset_id, asset.data_url);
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

  if (typeof BoardEditor !== "undefined") await BoardEditor.flushBoardSave(); // o que faltava gravar não pode cair por cima do restaurado
  if (parsed.board_files && typeof parsed.board_files === "object") {
    const count = await BoardIndex.unpack(parsed.board_files, boardId);
    if (count) restoredItems.push(count === 1 ? "1 lousa restaurada" : `${count} lousas restauradas`);
  } else if (parsed.board && typeof parsed.board === "object") {
    const boardRecord = {
      board_id: boardId,
      updated_at: parsed.board.updated_at || new Date().toISOString(),
      viewport: { panX: 120, panY: 80, zoom: 1, ...(parsed.board.viewport || {}) },
      nodes: Array.isArray(parsed.board.nodes) ? parsed.board.nodes : [],
      arrows: Array.isArray(parsed.board.arrows) ? parsed.board.arrows : [],
      strokes: Array.isArray(parsed.board.strokes) ? parsed.board.strokes : [],
      cadShapes: Array.isArray(parsed.board.cadShapes) ? parsed.board.cadShapes : []
    };
    APP.boardMemory[boardId] = boardRecord;
    if (DB.available) {
      await DB.saveBoard(boardRecord);
    }
    if (boardRecord.nodes.length || boardRecord.arrows.length || boardRecord.strokes.length || boardRecord.cadShapes.length) {
      restoredItems.push(paper ? "Lousa do documento restaurada" : "Lousa restaurada");
    }
  }

  if (Array.isArray(parsed.circuits) && parsed.circuits.length) {
    let restoredCircuits = 0;
    for (const c of parsed.circuits) {
      if (!c || !c.circuit_id) continue;
      await DB.saveCircuit({ ...c, paper_ref: paper ? boardId : "global" });
      restoredCircuits++;
    }
    if (restoredCircuits) restoredItems.push(`${restoredCircuits} circuito(s) SPICE restaurado(s)`);
  }

  if (parsed.kanban && typeof parsed.kanban === "object") {
    const kanbanRecord = {
      kanban_id: kanbanId,
      updated_at: parsed.kanban.updated_at || new Date().toISOString(),
      labels: Array.isArray(parsed.kanban.labels) ? parsed.kanban.labels : [],
      lists: Array.isArray(parsed.kanban.lists) ? parsed.kanban.lists : [],
      cards: Array.isArray(parsed.kanban.cards) ? parsed.kanban.cards : [],
      ...(Array.isArray(parsed.kanban.coverPalette) ? { coverPalette: parsed.kanban.coverPalette } : {})
    };
    APP.kanbanMemory[kanbanId] = kanbanRecord;
    if (DB.available) {
      await DB.saveKanban(kanbanRecord);
    }
    if (kanbanRecord.cards.length) {
      restoredItems.push(paper ? "Quadro do documento restaurado" : "Quadro restaurado");
    }
  }

  const pdfAnnList = Array.isArray(parsed.pdf_annotations)
    ? parsed.pdf_annotations
    : (parsed.pdf_annotations && typeof parsed.pdf_annotations === "object" ? [parsed.pdf_annotations] : []);
  let restoredPdfAnnCount = 0;
  const activePdfKey = getPdfRecordKey();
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
      if (typeof PDFViewer !== "undefined") PDFViewer.refreshAllAnnotations();
    }
    if (rec.items.length) restoredPdfAnnCount += rec.items.length;
  }
  if (restoredPdfAnnCount > 0) {
    restoredItems.push(`${restoredPdfAnnCount} marcação(ões) do PDF restaurada(s)`);
  }

  if (parsed.model3d || parsed.graphics) await leaveProjectModules();
  const targetId = paperId || APP.scopeId;
  if (parsed.model3d) {
    const count = await restoreModels3d(parsed.model3d, targetId);
    if (count) restoredItems.push(`${count} modelo(s) 3D restaurado(s)`);
  }
  if (parsed.graphics) {
    const count = await restoreGraphics(parsed.graphics, targetId);
    if (count) restoredItems.push(`${count} gráfico(s) restaurado(s)`);
  }
  if (parsed.model3d || parsed.graphics) enterProjectModules();

  if (!paper) {
    // Nada de documento: o que estiver aberto continua, só relendo Lousa e Quadro
    if (typeof BoardEditor !== "undefined") await BoardEditor.loadForCurrentContext();
    if (typeof KanbanBoard !== "undefined") await KanbanBoard.loadForCurrentContext();
    renderActiveModule();
    if (closeImportModal) closeModal("import-modal");
    return restoredItems;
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
    if (typeof BoardEditor !== "undefined") await BoardEditor.loadForCurrentContext();
    if (typeof KanbanBoard !== "undefined") await KanbanBoard.loadForCurrentContext();
    renderHeader();
    renderNavigation();
    renderActiveModule();
  }
  if (closeImportModal) closeModal("import-modal");
  return restoredItems;
}

// allowNoPaper: sem documento aberto, leva o que não pertence a um (Lousa e Quadro gerais, circuitos, modelos, gráficos)
async function buildPaperBackupPayload(targetPaper = null, { allowNoPaper = false } = {}) {
  const paper = targetPaper || APP.currentPaper;
  if (!paper && !allowNoPaper) return null;
  const paperId = paper?.paper_id || null;
  const boardId = paper ? `paper:${paperId}` : "global-board";
  const kanbanId = paper ? boardId : "global";
  const isCurrent = paper ? APP.currentPaper?.paper_id === paperId : !APP.currentPaper;
  if (paper && isCurrent) syncStopwatchToUserState(false);

  let userState = isCurrent ? APP.currentUserState : null;
  if (paper && !userState && DB.available) {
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
    ...(paper ? { paper_data: paper, user_state: userState || defaultUserState(paperId) } : {})
  };

  let boardRec = typeof BoardEditor !== "undefined" && BoardEditor.board?.board_id === boardId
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
    (boardRec.strokes && boardRec.strokes.length) ||
    (boardRec.cadShapes && boardRec.cadShapes.length)
  ));

  if (hasBoardContent) {
    payload.board = JSON.parse(JSON.stringify(boardRec));
  }
  // Mais de uma lousa, ou lousa com nome ou pasta: vão todas ("board" continua, para versões antigas do app)
  const boardFiles = await BoardIndex.pack(boardId);
  if (boardFiles) payload.board_files = boardFiles;

  const assetIdSet = new Set(
    [boardRec, ...(boardFiles?.files || []).map(f => f.board)].flatMap(b => b?.nodes || [])
      .filter(n => (n.type === "image" || n.type === "model3d") && n.assetId)
      .map(n => n.assetId)
  );
  for (const sec of (paper?.sections || [])) {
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
      const cachedUrl = typeof BoardEditor !== "undefined" ? BoardEditor.assetCache.get(assetId) : null;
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
    const activePdfKey = getPdfRecordKey();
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

  let kanbanRec = (typeof KanbanBoard !== "undefined" && KanbanBoard.kanban?.kanban_id === kanbanId)
    ? KanbanBoard.kanban
    : (APP.kanbanMemory[kanbanId] || null);
  if (!kanbanRec && DB.available) {
    try {
      kanbanRec = await DB.getKanban(kanbanId);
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

  const extras = paper ? ["documento", "seu progresso"] : [];
  const spiceCircuits = paper
    ? await getSpiceCircuitsForPaper(paperId)
    : ((await DB.getAllCircuits().catch(() => [])) || []).filter(c => c && (!c.paper_ref || c.paper_ref === "global"));
  if (spiceCircuits.length) {
    payload.circuits = spiceCircuits.map(sanitizeSpiceCircuitForBackup);
  }
  if (boardFiles?.files.length > 1) extras.push("lousas");
  else if (hasBoardContent || boardFiles) extras.push("lousa");
  if (hasKanbanContent) extras.push("quadro");
  if (payload.pdf_annotations?.length) extras.push("marcações do PDF");
  if (payload.circuits?.length) extras.push("circuitos SPICE");
  await addWorkshopToBackup(payload, paperId);
  if (payload.model3d) extras.push("modelos 3D");
  if (payload.graphics) extras.push("gráficos");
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
  const result = await buildPaperBackupPayload(APP.currentPaper, { allowNoPaper: true });
  if (!result) return;
  const { payload, extras } = result;
  if (!APP.currentPaper && !extras.length) {
    showToast("Ainda não há nada para exportar.", "info");
    return;
  }

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = APP.currentPaper
    ? buildPaperJsonFilename(APP.currentPaper)
    : `paperdash-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  showToast(`Backup .json exportado (${extras.join(", ")}).`, "success");
}

async function createBlankProject({ quiet = false } = {}) {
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
  if (!quiet) showToast("Novo projeto em branco criado. Dê duplo clique no título para renomear.", "success");
}

// A Biblioteca é uma janela de arquivos (js/library-explorer.js).
function openLibraryModal() {
  return LibraryExplorer.show();
}

async function selectPaperFromLibrary(paperId) {
  if (APP.activeTab === "pdf") APP.activeTab = "overview";
  await loadPaperById(paperId);
}

function setEmptyWorkspace() {
  APP.currentPaper = null;
  APP.currentUserState = null;
  localStorage.removeItem("paperdash-last-paper");
  if (typeof BoardEditor !== "undefined") BoardEditor.loadForCurrentContext();
  if (typeof KanbanBoard !== "undefined") KanbanBoard.loadForCurrentContext();
  renderHeader();
  renderNavigation();
  renderActiveModule();
  if (window.LibraryExplorer) LibraryExplorer.refresh();
}

function confirmDeletePaper(paperId, title) {
  const confirmText = document.getElementById("confirm-modal-text");
  const baseText = `Tem certeza que deseja excluir "${title}" e todas as suas anotações, modelos 3D e gráficos deste dispositivo?`;
  confirmText.textContent = baseText;
  getSpiceCircuitsForPaper(paperId).then(list => {
    if (list.length && confirmText.textContent === baseText) {
      confirmText.textContent = `${baseText} Isso também exclui ${list.length} circuito(s) SPICE vinculado(s) a este documento.`;
    }
  });
  const btn = document.getElementById("confirm-modal-btn");
  btn.onclick = async () => {
    delete APP.kanbanMemory[`paper:${paperId}`];
    try {
      for (const c of await getSpiceCircuitsForPaper(paperId)) await DB.deleteCircuit(c.circuit_id);
    } catch (e) { console.warn(e); }
    if (DB.available) {
      await DB.deletePaper(paperId);
      await DB.deleteUserState(paperId);
      try { await deleteProjectContent(paperId); } catch (e) { console.warn(e); }
      try { await DB.deleteKanban(`paper:${paperId}`); } catch (e) { console.warn(e); }
      closeModal("confirm-modal");
      const remaining = await DB.getAllPapers();
      if (remaining.length) {
        await loadPaperById(remaining[0].paper_id);
      } else {
        await createBlankProject({ quiet: true });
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
    const hidden = parsed.filter(id => validIds.has(id));
    // A barra nunca fica vazia: com tudo oculto, volta a mostrar todos
    return new Set(hidden).size < MODULES.length ? hidden : [];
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

// Setas para cima e para baixo trocam de menu, na ordem da barra lateral
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  // Quem está digitando ou com uma janela aberta continua usando as setas normalmente
  if (e.target.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
  const dialogs = document.querySelectorAll("[id$='-modal'], [role='dialog'], #pdf-link-picker");
  if (Array.from(dialogs).some(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden")) return;

  const hasPaper = !!APP.currentPaper;
  const free = ["pdf", "board", "kanban", "cpp", "markdown", "latex", "spice", "model3d", "graficos"];
  const tabs = getOrderedModules().filter(m => !isNavTabHidden(m.id) && (hasPaper || free.includes(m.id))).map(m => m.id);
  if (!tabs.length) return;
  e.preventDefault();
  const i = tabs.indexOf(APP.activeTab);
  const step = e.key === "ArrowDown" ? 1 : -1;
  switchTab(tabs[i < 0 ? 0 : (i + step + tabs.length) % tabs.length]);
});

function moduleNavClass(id) {
  return ModuleState.canOpen(id) ? "" : "storage-nav-missing ";
}

// Destaque da barra lateral: uma tecla roxa só, que desliza por cima das outras até o módulo aberto e lá afunda.
// Fica entre o fundo e o ícone dos botões, então os desenhos continuam à vista enquanto ela passa
let _navGlide = null; // { id, from, start, duration }: o deslize em andamento

function navGliderTop(nav) {
  const glider = nav.querySelector(".nav-glider");
  return glider?.offsetHeight ? glider.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop : null;
}

function placeNavGlider(nav, from = null) {
  const button = nav.querySelector('[data-active="true"]')?.closest("button");
  nav.querySelector(".nav-glider")?.remove();
  if (!button) { _navGlide = null; return; }
  const glider = document.createElement("div");
  glider.className = "nav-glider";
  glider.setAttribute("aria-hidden", "true");
  glider.style.top = `${button.offsetTop}px`;
  glider.style.height = `${button.offsetHeight}px`;
  nav.appendChild(glider);
  if (!nav._gliderWatch && typeof ResizeObserver === "function") {
    // Barra que estava escondida, ou que mudou de altura: o destaque volta para o lugar
    nav._gliderWatch = new ResizeObserver(() => {
      const open = nav.querySelector('[data-active="true"]')?.closest("button"), el = nav.querySelector(".nav-glider");
      if (!open || !el) return;
      el.style.top = `${open.offsetTop}px`;
      el.style.height = `${open.offsetHeight}px`;
    });
    nav._gliderWatch.observe(nav);
  }

  const id = button.dataset.navTabId, now = performance.now();
  const same = _navGlide?.id === id;
  const going = same && now - _navGlide.start < _navGlide.duration; // a barra foi redesenhada no meio do deslize
  if (!going) {
    const known = _navGlide && !same && from !== null && button.offsetHeight > 0;
    const steps = known ? Math.abs(from - button.offsetTop) / Math.max(1, button.offsetHeight) : 0;
    _navGlide = { id, from: known ? from : null, start: now, duration: known ? Math.min(760, 420 + steps * 45) : 0 };
  }
  if (!_navGlide.duration || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const raised = "inset 0 1px 0 #a5b4fc, inset 0 0 0 #a5b4fc, 3px 3px 0 #312e81, 2px 6px 6px rgba(49, 46, 129, 0.55)";
  const quiet = document.documentElement.classList.contains("dark") ? "#cbd5e1" : "#475569";
  const { duration, start } = _navGlide, delta = _navGlide.from - button.offsetTop;
  const run = (el, frames) => { const a = el.animate(frames, { duration }); a.currentTime = now - start; };
  run(glider, [
    { transform: `translate(0, ${delta}px)`, boxShadow: raised, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    { transform: "translate(0, 0)", boxShadow: raised, offset: 0.68, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
    { transform: "scale(0.94)", offset: 0.86, easing: "ease-out" },
    {}
  ]);
  for (const el of button.children) {
    run(el, [
      { color: quiet, transform: "none", offset: 0 },
      { color: quiet, transform: "none", offset: 0.5 },
      { color: "#fff", transform: "none", offset: 0.68 },
      { transform: "scale(0.84)", offset: 0.86 },
      {}
    ]);
  }
}

// Módulo aberto, para voltar a ele ao recarregar: primeiro o desta aba do navegador; numa aba nova, o último usado
const LAST_TAB_KEY = "paperdash-last-tab";

function rememberActiveTab() {
  try {
    sessionStorage.setItem(LAST_TAB_KEY, APP.activeTab);
    localStorage.setItem(LAST_TAB_KEY, APP.activeTab);
  } catch (_) { /* sem armazenamento, a página abre no primeiro módulo */ }
}

function restoreActiveTab() {
  let saved = null;
  try { saved = sessionStorage.getItem(LAST_TAB_KEY) || localStorage.getItem(LAST_TAB_KEY); } catch (_) { return; }
  if (!saved || (saved !== "storage" && !getOrderedModules().some(m => m.id === saved)) || !ModuleState.canOpen(saved)) return;
  APP.activeTab = saved;
  if (saved !== "pdf" && saved !== "storage") APP.lastStudyTab = saved;
}

function renderNavigation() {
  rememberActiveTab();
  const desktop = document.getElementById("desktop-nav");
  const mobile = document.getElementById("mobile-nav");
  const hasPaper = !!APP.currentPaper;
  const visibleModules = getOrderedModules().filter(m => !isNavTabHidden(m.id));

  const gliderTop = navGliderTop(desktop);
  desktop.innerHTML = visibleModules.map(m => {
    const enabled = hasPaper || m.id === "pdf" || m.id === "board" || m.id === "kanban" || m.id === "cpp" || m.id === "markdown" || m.id === "latex" || m.id === "spice" || m.id === "model3d" || m.id === "graficos";
    const active = enabled && APP.activeTab === m.id;
    return `
      <button data-nav-tab-id="${m.id}" onclick="switchTab('${m.id}')" title="${m.label} (arraste para reordenar)" aria-label="${m.label}" style="touch-action:none;" class="${moduleNavClass(m.id)}relative w-full flex items-center py-2 rounded-xl text-sm font-medium transition-colors duration-200 select-none ${active ? 'text-violet-700 dark:text-violet-300 font-semibold' : enabled ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60' : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/60 dark:hover:bg-slate-800/40'}">
        <span class="nav-icon-3d" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="sidebar-label truncate">${m.label}</span>
      </button>
    `;
  }).join("");
  placeNavGlider(desktop, gliderTop);

  const MOBILE_NAV_MAX = 6;
  const isEnabled = (m) => hasPaper || m.id === "__more" || m.id === "pdf" || m.id === "board" || m.id === "kanban" || m.id === "cpp" || m.id === "markdown" || m.id === "latex" || m.id === "spice" || m.id === "model3d" || m.id === "graficos";
  const useOverflow = visibleModules.length > MOBILE_NAV_MAX;
  const mainMods = useOverflow ? visibleModules.slice(0, MOBILE_NAV_MAX - 1) : visibleModules;
  const moreMods = useOverflow ? visibleModules.slice(MOBILE_NAV_MAX - 1) : [];
  const mobileBtn = (m, onclick, forceActive = false) => {
    const enabled = forceActive || isEnabled(m);
    const active = forceActive || (enabled && APP.activeTab === m.id);
    return `
      <button onclick="${onclick}" class="${moduleNavClass(m.id)}flex flex-col items-center justify-center py-1 rounded-lg transition-all duration-200 ${active ? 'text-brand-600 dark:text-brand-400 font-semibold' : enabled ? 'text-slate-500 dark:text-slate-400' : 'text-slate-400 dark:text-slate-600'}">
        <span class="nav-icon-3d mb-0.5 !w-7 !h-7" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="text-[10px] leading-tight truncate max-w-full">${m.short}</span>
      </button>
    `;
  };

  if (mobile) {
    mobile.style.gridTemplateColumns = `repeat(${Math.max(1, mainMods.length + (useOverflow ? 1 : 0))}, minmax(0, 1fr))`;
    let html = mainMods.map(m => mobileBtn(m, `switchTab('${m.id}')`)).join("");
    if (useOverflow) {
      const moreActive = moreMods.some(m => isEnabled(m) && APP.activeTab === m.id);
      html += mobileBtn({
        id: "__more",
        short: "Mais",
        icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h.01M12 12h.01M19 12h.01"/>'
      }, "toggleMobileMoreSheet()", moreActive);
    }
    mobile.innerHTML = html;
  }
  renderMobileMoreSheet(moreMods, isEnabled);
  window.SpiceStudio?.updateSendBoardButtonArrow?.();
}

function renderMobileMoreSheet(moreMods, isEnabled) {
  let sheet = document.getElementById("mobile-more-sheet");
  if (!moreMods.length) {
    if (sheet) sheet.remove();
    return;
  }
  if (!sheet) {
    sheet = document.createElement("div");
    sheet.id = "mobile-more-sheet";
    sheet.className = "mobile-more-sheet hidden";
    document.body.appendChild(sheet);
  }
  const wasOpen = !sheet.classList.contains("hidden");
  sheet.innerHTML = `
    <div class="mobile-more-backdrop" onclick="toggleMobileMoreSheet(false)"></div>
    <div class="mobile-more-panel">
      <div class="mobile-more-handle"></div>
      <div class="mobile-more-grid">
        ${moreMods.map(m => {
          const enabled = isEnabled(m);
          const active = enabled && APP.activeTab === m.id;
          return `
            <button onclick="toggleMobileMoreSheet(false);switchTab('${m.id}')" class="mobile-more-item ${moduleNavClass(m.id)}${active ? 'is-active' : ''} ${enabled ? '' : 'is-disabled'}">
              <span class="nav-icon-3d mb-0.5 !w-7 !h-7" data-active="${active ? 'true' : 'false'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
              </span>
              <span>${m.short}</span>
            </button>`;
        }).join("")}
      </div>
    </div>`;
  sheet.classList.toggle("hidden", !wasOpen);
}

function toggleMobileMoreSheet(force) {
  const sheet = document.getElementById("mobile-more-sheet");
  if (!sheet) return;
  const open = typeof force === "boolean" ? force : sheet.classList.contains("hidden");
  sheet.classList.toggle("hidden", !open);
}

function setProgressVisuals(leadPct, darkPct, displayPct, understood, total) {
  const secLead = document.getElementById("sections-progress-lead");
  const secBar = document.getElementById("sections-progress-bar");
  const secText = document.getElementById("sections-progress-text");
  if (secLead) secLead.style.width = `${leadPct.toFixed(2)}%`;
  if (secBar) secBar.style.width = `${darkPct.toFixed(2)}%`;
  if (secText) secText.textContent = `${Math.round(displayPct)}% (${understood}/${total})`;
  // O círculo do cartão de progresso da Visão Geral
  const ringLead = document.getElementById("sections-ring-lead");
  const ringBar = document.getElementById("sections-ring-bar");
  const ringText = document.getElementById("sections-ring-text");
  if (ringLead) ringLead.style.strokeDashoffset = 100 - leadPct;
  if (ringBar) ringBar.style.strokeDashoffset = 100 - darkPct;
  if (ringText) ringText.textContent = `${Math.round(displayPct)}%`;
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

// O nome do arquivo aberto é o nome da aba do navegador
function syncPageTitle() {
  const p = APP.currentPaper;
  document.title = String(p?.meta?.title || p?.paper_id || "").trim() || "PaperDash";
}

function renderHeader() {
  const p = APP.currentPaper;
  syncPageTitle();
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
    return;
  }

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
  syncPageTitle();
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

// Nas Configurações, o botão direito (ou segurar, no toque) num ícone oferece deixar só ele na barra lateral.
const NAV_TOGGLE = "#app-sidebar-visibility-options .pd-tog";
function openOnlyNavMenu(toggle, x, y) {
  const module = getOrderedModules()[Array.from(toggle.parentElement.children).indexOf(toggle)];
  if (module) openNavTabContextMenu(module.id, x, y, module.label);
}

document.addEventListener("contextmenu", (e) => {
  const toggle = e.target.closest?.(NAV_TOGGLE);
  if (!toggle) return;
  e.preventDefault();
  openOnlyNavMenu(toggle, e.clientX, e.clientY);
});

(function bindNavToggleLongPress() {
  let press = null;
  let held = null; // ícone que abriu o menu: o clique que vem ao soltar não deve ligar/desligar
  const cancel = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  document.addEventListener("pointerdown", (e) => {
    cancel();
    held = null;
    const toggle = e.button === 0 && e.target.closest?.(NAV_TOGGLE);
    if (!toggle) return;
    const { clientX: x, clientY: y } = e;
    press = {
      x, y,
      timer: setTimeout(() => {
        press = null;
        held = toggle;
        openOnlyNavMenu(toggle, x, y);
      }, 500)
    };
  });
  document.addEventListener("pointermove", (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) cancel();
  });
  document.addEventListener("pointerup", cancel);
  document.addEventListener("pointercancel", cancel);
  document.addEventListener("click", (e) => {
    if (!held || e.target.closest?.(NAV_TOGGLE) !== held) return;
    held = null;
    e.preventDefault();
    e.stopPropagation();
  }, true);
})();

// Botão direito num canto vazio da barra lateral: traz todos os ícones de volta sem abrir as Configurações.
document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest?.("#desktop-sidebar") || e.target.closest("button")) return;
  e.preventDefault();
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  menu.className = "fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
  menu.innerHTML = `<button type="button" class="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left">
    <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg><span>Mostrar todos</span></button>`;
  menu.firstElementChild.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    showAllNavTabs();
  });
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - r.width - 8, e.clientX)))}px`;
  menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - r.height - 8, e.clientY)))}px`;
});

function openNavTabContextMenu(tabId, clientX, clientY, onlyLabel = "") {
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
    if (onlyLabel) focusOnlyNavTab(tabId);
    else toggleHiddenNavTab(tabId);
  });
  if (onlyLabel) {
    btn.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg><span>Mostrar apenas ${escapeHtml(onlyLabel)}</span>`;
  }

  menu.appendChild(btn);
  if (!onlyLabel) {
    const only = document.createElement("button");
    only.type = "button";
    only.className = btn.className;
    only.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg><span>Mostrar apenas</span>`;
    only.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeNavTabContextMenu();
      focusOnlyNavTab(tabId);
    });
    menu.appendChild(only);
  }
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

// Botões do topo soltos pela página: id -> posição como fração da janela, para continuarem na tela ao redimensionar.
function getHeaderFloatPositions() {
  try {
    return JSON.parse(localStorage.getItem("paperdash-header-actions-float") || "{}") || {};
  } catch (e) {
    return {};
  }
}

function saveHeaderFloatPosition(id, pos) {
  const all = getHeaderFloatPositions();
  if (pos) all[id] = pos;
  else delete all[id];
  try {
    localStorage.setItem("paperdash-header-actions-float", JSON.stringify(all));
  } catch (e) { }
}

function placeFloatingHeaderAction(el, pos) {
  el.classList.add("header-floating");
  if (el.parentElement !== document.body) document.body.appendChild(el);
  const free = (size, total) => Math.max(0, total - size - 8);
  const clamp = v => Math.min(1, Math.max(0, Number(v) || 0));
  el.style.left = `${Math.round(4 + clamp(pos.x) * free(el.offsetWidth || 40, window.innerWidth))}px`;
  el.style.top = `${Math.round(4 + clamp(pos.y) * free(el.offsetHeight || 40, window.innerHeight))}px`;
}

function applyHeaderFloatingActions() {
  Object.entries(getHeaderFloatPositions()).forEach(([id, pos]) => {
    const el = document.querySelector(`[data-header-action-id="${CSS.escape(id)}"]`);
    if (el) placeFloatingHeaderAction(el, pos);
  });
}

// O player abre centralizado logo abaixo do botão. Perto de uma borda ele se alinha à lateral do botão,
// e quando não cabe embaixo vai para cima ou para o lado: nunca cobre o botão.
function placeMusicPopover() {
  const pop = document.getElementById("music-player-popover");
  const button = document.getElementById("header-music-btn");
  if (!pop || !button || !pop.offsetWidth) return;
  const r = button.getBoundingClientRect();
  const gap = 8;
  const edge = 8;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const w = pop.offsetWidth;
  const h = pop.scrollHeight + pop.offsetHeight - pop.clientHeight; // altura do conteúdo com a borda, mesmo que já esteja limitada
  const clamp = (v, max) => Math.max(edge, Math.min(max, v));
  const centered = () => {
    let left = r.left + r.width / 2 - w / 2;
    if (left + w > vw - edge) left = r.right - w;
    else if (left < edge) left = r.left;
    return clamp(left, vw - w - edge);
  };
  const below = vh - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  const besideRight = vw - r.right - gap - edge >= w;
  const besideLeft = r.left - gap - edge >= w;
  let left;
  let top;
  let maxHeight = "";
  if (h <= below) {
    left = centered();
    top = r.bottom + gap;
  } else if (h <= above) {
    left = centered();
    top = r.top - gap - h;
  } else if (besideRight || besideLeft) {
    const height = Math.min(h, vh - edge * 2);
    left = besideRight ? r.right + gap : r.left - gap - w;
    top = clamp(r.top + r.height / 2 - height / 2, vh - height - edge);
    if (height < h) maxHeight = `${height}px`;
  } else {
    // janela pequena: usa o lado com mais espaço e rola o conteúdo
    const height = Math.max(120, Math.max(below, above));
    left = centered();
    top = below >= above ? r.bottom + gap : r.top - gap - height;
    maxHeight = `${height}px`;
  }
  Object.assign(pop.style, {
    right: "auto",
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    maxHeight,
    overflowY: maxHeight ? "auto" : ""
  });
}

// Animações dos menus de arquivos (as mesmas da Biblioteca Local): surgir ao criar, sumir ao excluir
window.PDFileFx = {
  seen: {},
  id(tile) { return tile.dataset.key || `${tile.dataset.kind}:${tile.dataset.id}`; },
  // Chamada depois de desenhar a grade: só o que apareceu na pasta atual ganha a entrada
  enter(scope, folder, grid) {
    const tiles = [...grid.children].filter(t => t.dataset.key || t.dataset.id);
    let seen = this.seen[scope];
    if (!seen || seen.folder !== folder) seen = this.seen[scope] = { folder, ids: new Set(tiles.map(t => this.id(t))), born: {} };
    const now = Date.now();
    tiles.forEach(t => {
      const id = this.id(t);
      if (!seen.ids.has(id)) seen.born[id] = now;
      if (now - seen.born[id] < 400) t.classList.add("is-new");
    });
    seen.ids = new Set(tiles.map(t => this.id(t)));
  },
  // Encolhe o item e só então executa a exclusão
  leave(grid, id, done) {
    const tile = [...(grid?.children || [])].find(t => (t.dataset.key || t.dataset.id) === id);
    if (!tile || !tile.offsetParent) return done();
    if (tile.classList.contains("is-leaving")) return;
    tile.classList.add("is-leaving");
    setTimeout(done, 240);
  }
};

function initHeaderActionsDrag() {
  if (window._headerActionsDragBound) return;
  window._headerActionsDragBound = true;
  let state = null;
  let suppressClickUntil = 0;

  const ACTION = "#header-actions-bar > [data-header-action-id], .header-floating[data-header-action-id]";

  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest("#header-actions-bar, .header-floating")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.target.closest("#header-music-btn")) requestAnimationFrame(placeMusicPopover);
  }, true);

  // a lista de músicas muda a altura do player; ele se reposiciona junto
  const musicPop = document.getElementById("music-player-popover");
  if (musicPop && window.ResizeObserver) {
    const observer = new ResizeObserver(() => placeMusicPopover());
    observer.observe(musicPop);
    new MutationObserver(() => placeMusicPopover()).observe(musicPop, { childList: true, subtree: true });
  }

  window.addEventListener("resize", () => {
    applyHeaderFloatingActions();
    placeMusicPopover();
  });

  // Área que "puxa" o botão de volta: o menu superior, do lado dos botões.
  const nearHeader = (x, y) => {
    const header = document.getElementById("app-header");
    const bar = document.getElementById("header-actions-bar");
    if (!header || !bar || header.dataset.collapsed === "true") return false;
    return y <= header.getBoundingClientRect().bottom + 36 && x >= bar.getBoundingClientRect().left - 140;
  };

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest("#music-player-popover")) return;
    const item = e.target.closest(ACTION);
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
      ghost.classList.remove("header-floating");
      ghost.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      ghost.style.cssText = `position:fixed; left:${e.clientX - state.offsetX}px; top:${e.clientY - state.offsetY}px; width:${state.width}px; height:${state.height}px; z-index:90; pointer-events:none; opacity:0.9; transform:scale(1.06);`;
      document.body.appendChild(ghost);
      state.ghost = ghost;

      const ph = document.createElement("div");
      ph.className = "rounded-xl border-2 border-dashed border-brand-400/70 bg-brand-50/40 dark:bg-brand-950/30 shrink-0";
      ph.style.width = `${state.width}px`;
      ph.style.height = `${state.height}px`;
      state.placeholder = ph;

      if (state.item.parentElement === bar) bar.insertBefore(ph, state.item.nextSibling);
      state.item.style.display = "none";
    }

    const bar = document.getElementById("header-actions-bar");
    if (!bar || !state.placeholder) return;
    const freeLeft = e.clientX - state.offsetX;
    const freeTop = e.clientY - state.offsetY;
    state.docking = nearHeader(e.clientX, e.clientY);
    state.ghost?.classList.toggle("is-snapped", state.docking);
    if (!state.docking) {
      state.placeholder.remove();
      if (state.ghost) Object.assign(state.ghost.style, { left: `${freeLeft}px`, top: `${freeTop}px` });
      return;
    }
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
    // ímã: o botão salta para o encaixe em vez de seguir o ponteiro
    const slot = state.placeholder.getBoundingClientRect();
    if (state.ghost) Object.assign(state.ghost.style, { left: `${slot.left}px`, top: `${slot.top}px` });
  });

  const finish = (e) => {
    if (!state || e.pointerId !== state.pointerId) return;
    const st = state;
    state = null;
    if (!st.dragging) return;
    suppressClickUntil = Date.now() + 300;
    const bar = document.getElementById("header-actions-bar");
    const id = st.item.dataset.headerActionId;
    const drop = st.ghost?.getBoundingClientRect();
    st.item.style.display = "";
    if (bar && st.docking && st.placeholder?.isConnected) {
      st.item.classList.remove("header-floating");
      st.item.style.left = st.item.style.top = "";
      bar.insertBefore(st.item, st.placeholder);
      saveHeaderFloatPosition(id, null);
    } else if (!st.docking && e.type === "pointerup" && drop) {
      const frac = (value, size, total) => Math.min(1, Math.max(0, (value - 4) / Math.max(1, total - size - 8)));
      const pos = {
        x: frac(e.clientX - st.offsetX, st.width, window.innerWidth),
        y: frac(e.clientY - st.offsetY, st.height, window.innerHeight)
      };
      saveHeaderFloatPosition(id, pos);
      placeFloatingHeaderAction(st.item, pos);
    }
    st.placeholder?.remove();
    st.ghost?.remove();
    placeMusicPopover();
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

function switchTab(tabId, evenHidden = false) {
  if (Date.now() < _navDragSuppressClickUntil) return;
  if (!evenHidden && isNavTabHidden(tabId)) {
    showToast("Esta aba está oculta nas Configurações.", "info");
    return;
  }
  if (tabId === APP.activeTab) return;
  const prevTab = APP.activeTab;
  if (!APP.tabScrollPositions) APP.tabScrollPositions = {};
  if (prevTab) APP.tabScrollPositions[prevTab] = window.scrollY || window.pageYOffset || 0;
  if (tabId !== "pdf" && tabId !== "storage") APP.lastStudyTab = tabId;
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

function isUntouchedProject(paper) {
  return !!paper?._isBlankProject && APP.overviewEdit?.paperId !== paper.paper_id && !paper.sections?.length && !paper.overview?.tldr && !paper.glossary?.length;
}

function buildEmptyStateHTML() {
  const blank = !!APP.currentPaper;
  return `
    <div class="min-h-[62vh] flex items-center justify-center">
      <div class="max-w-md w-full text-center p-8 rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 shadow-sm space-y-5">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center">
          <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
        </div>
        <div class="space-y-1.5">
          <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${blank ? "Projeto em branco" : "Nenhum documento carregado"}</h2>
          <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            ${blank ? "Use os módulos à vontade." : "A interface está vazia e pronta para uso."} Importe um arquivo JSON, carregue um PDF ou abra o tutorial interativo para conhecer todos os módulos.
          </p>
        </div>
        <div class="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2.5 pt-1">
          <button onclick="openImportModal()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Importar JSON
          </button>
          <button onclick="loadTutorial()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
            Abrir Tutorial
          </button>
          ${blank ? `<button onclick="startOverviewEdit('tldr')" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Escrever a Visão Geral</button>` : ""}
          <button onclick="switchTab('pdf')" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            Carregar PDF
          </button>
        </div>
      </div>
    </div>
  `;
}

function loadCppStudioModule() {
  if (typeof window.CppStudio !== "undefined") {
    return Promise.resolve(window.CppStudio);
  }
  if (APP._cppStudioLoadPromise) return APP._cppStudioLoadPromise;
  APP._cppStudioLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./js/cpp-studio.js";
    script.async = true;
    script.onload = () => {
      if (typeof window.CppStudio !== "undefined") {
        resolve(window.CppStudio);
      } else {
        APP._cppStudioLoadPromise = null;
        reject(new Error("CppStudio não inicializado."));
      }
    };
    script.onerror = () => {
      APP._cppStudioLoadPromise = null;
      reject(new Error("Falha ao carregar js/cpp-studio.js"));
    };
    document.head.appendChild(script);
  });
  return APP._cppStudioLoadPromise;
}

function loadMarkdownStudioModule() {
  if (typeof window.MarkdownStudio !== "undefined") {
    return Promise.resolve(window.MarkdownStudio);
  }
  if (APP._mdStudioLoadPromise) return APP._mdStudioLoadPromise;
  APP._mdStudioLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./js/markdown-studio.js";
    script.async = true;
    script.onload = () => {
      if (typeof window.MarkdownStudio !== "undefined") {
        resolve(window.MarkdownStudio);
      } else {
        APP._mdStudioLoadPromise = null;
        reject(new Error("MarkdownStudio não inicializado."));
      }
    };
    script.onerror = () => {
      APP._mdStudioLoadPromise = null;
      reject(new Error("Falha ao carregar js/markdown-studio.js"));
    };
    document.head.appendChild(script);
  });
  return APP._mdStudioLoadPromise;
}

function loadLatexStudioModule() {
  if (typeof window.LatexStudio !== "undefined") {
    return Promise.resolve(window.LatexStudio);
  }
  if (APP._latexStudioLoadPromise) return APP._latexStudioLoadPromise;
  APP._latexStudioLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./js/latex-studio.js";
    script.async = true;
    script.onload = () => {
      if (typeof window.LatexStudio !== "undefined") {
        resolve(window.LatexStudio);
      } else {
        APP._latexStudioLoadPromise = null;
        reject(new Error("LatexStudio não inicializado."));
      }
    };
    script.onerror = () => {
      APP._latexStudioLoadPromise = null;
      reject(new Error("Falha ao carregar js/latex-studio.js"));
    };
    document.head.appendChild(script);
  });
  return APP._latexStudioLoadPromise;
}

function loadStorageModule() {
  return (APP._storageLoadPromise ||= loadScriptOnce("./js/storage-manager.js").catch((e) => {
    APP._storageLoadPromise = null;
    showToast("Não foi possível abrir o Armazenamento.", "error");
    throw e;
  }));
}

function showMissingModule(main, id) {
  loadStorageModule().then(() => { if (APP.activeTab === id && !ModuleState.canOpen(id)) window.PaperStorage.renderMissing(main, id); });
}

function renderActiveModule() {
  const main = document.getElementById("main-content");
  if (!ModuleState.canOpen(APP.activeTab)) {
    syncPdfLayout();
    showMissingModule(main, APP.activeTab);
    return;
  }

  if (APP.activeTab === "storage") {
    syncPdfLayout();
    if (window.PaperStorage) return window.PaperStorage.renderWorkspace();
    loadStorageModule().then(() => { if (APP.activeTab === "storage") window.PaperStorage.renderWorkspace(); });
    return;
  }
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

  if (APP.activeTab === "cpp") {
    syncPdfLayout();
    if (typeof window.CppStudio !== "undefined") {
      window.CppStudio.renderWorkspace();
    } else {
      main.innerHTML = `
        <div class="min-h-[50vh] flex items-center justify-center">
          <div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-medium text-slate-600 dark:text-slate-300">
            <span class="w-3.5 h-3.5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span>
            <span>Carregando C/C++ Studio...</span>
          </div>
        </div>`;
      loadCppStudioModule().then(() => {
        if (APP.activeTab === "cpp" && typeof window.CppStudio !== "undefined") {
          window.CppStudio.renderWorkspace();
        }
      }).catch(() => {
        if (APP.activeTab === "cpp") {
          main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/cpp-studio.js</code>.</div>`;
        }
      });
    }
    return;
  }

  if (APP.activeTab === "markdown") {
    syncPdfLayout();
    if (typeof window.MarkdownStudio !== "undefined") {
      window.MarkdownStudio.renderWorkspace();
    } else {
      main.innerHTML = `
        <div class="min-h-[50vh] flex items-center justify-center">
          <div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-medium text-slate-600 dark:text-slate-300">
            <span class="w-3.5 h-3.5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span>
            <span>Carregando Markdown Studio...</span>
          </div>
        </div>`;
      loadMarkdownStudioModule().then(() => {
        if (APP.activeTab === "markdown" && typeof window.MarkdownStudio !== "undefined") {
          window.MarkdownStudio.renderWorkspace();
        }
      }).catch(() => {
        if (APP.activeTab === "markdown") {
          main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/markdown-studio.js</code>.</div>`;
        }
      });
    }
    return;
  }

  if (APP.activeTab === "latex") {
    syncPdfLayout();
    if (typeof window.LatexStudio !== "undefined") {
      window.LatexStudio.renderWorkspace();
    } else {
      main.innerHTML = `
        <div class="min-h-[50vh] flex items-center justify-center">
          <div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-medium text-slate-600 dark:text-slate-300">
            <span class="w-3.5 h-3.5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span>
            <span>Carregando LaTeX Studio...</span>
          </div>
        </div>`;
      loadLatexStudioModule().then(() => {
        if (APP.activeTab === "latex" && typeof window.LatexStudio !== "undefined") {
          window.LatexStudio.renderWorkspace();
        }
      }).catch(() => {
        if (APP.activeTab === "latex") {
          main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/latex-studio.js</code>.</div>`;
        }
      });
    }
    return;
  }

  if (APP.activeTab === "model3d") {
    syncPdfLayout();
    const open = () => {
      if (APP.activeTab === "model3d") window.Model3DStudio.renderWorkspace();
    };
    if (window.Model3DStudio) open();
    else {
      main.innerHTML = `<div class="min-h-[50vh] flex items-center justify-center text-xs font-medium text-slate-500">Carregando Modelagem 3D…</div>`;
      APP._model3dLoadPromise ||= loadScriptOnce("./js/model3d-studio.js");
      APP._model3dLoadPromise.then(open).catch(() => {
        APP._model3dLoadPromise = null;
        if (APP.activeTab === "model3d") main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/model3d-studio.js</code>.</div>`;
      });
    }
    return;
  }

  if (APP.activeTab === "graficos") {
    syncPdfLayout();
    const open = () => {
      if (APP.activeTab === "graficos") window.GraficosStudio.renderWorkspace();
    };
    if (window.GraficosStudio) open();
    else {
      main.innerHTML = `<div class="min-h-[50vh] flex items-center justify-center text-xs font-medium text-slate-500">Carregando Gráficos…</div>`;
      APP._graficosLoadPromise ||= loadScriptOnce("./js/graficos-studio.js");
      APP._graficosLoadPromise.then(open).catch(() => {
        APP._graficosLoadPromise = null;
        if (APP.activeTab === "graficos") main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/graficos-studio.js</code>.</div>`;
      });
    }
    return;
  }

  if (APP.activeTab === "spice") {
    syncPdfLayout();
    if (typeof window.SpiceStudio !== "undefined") {
      window.SpiceStudio.renderWorkspace();
    } else {
      main.innerHTML = `
        <div class="min-h-[50vh] flex items-center justify-center">
          <div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-medium text-slate-600 dark:text-slate-300">
            <span class="w-3.5 h-3.5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span>
            <span>Carregando SPICE Studio...</span>
          </div>
        </div>`;
      loadSpiceStudioModule().then(() => {
        if (APP.activeTab === "spice" && typeof window.SpiceStudio !== "undefined") {
          window.SpiceStudio.renderWorkspace();
        }
      }).catch(() => {
        if (APP.activeTab === "spice") {
          main.innerHTML = `<div class="p-6 text-center text-sm text-rose-600 dark:text-rose-400">Não foi possível carregar o módulo <code class="font-mono">js/spice-studio.js</code>.</div>`;
        }
      });
    }
    return;
  }

  if (!APP.currentPaper || (APP.activeTab === "overview" && isUntouchedProject(APP.currentPaper))) {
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
  }, 220); // a troca de aba leva 140 ms para desenhar a Trilha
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
    // listas de opções curtas podem pedir um menu mais estreito com data-menu-min
    const minW = Math.max(rect.width, Number(sel.dataset.menuMin ?? 180));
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
  document.documentElement.classList.add("theme-anim");
  clearTimeout(setTheme.timer);
  setTheme.timer = setTimeout(() => document.documentElement.classList.remove("theme-anim"), 450);
  document.documentElement.classList.toggle("dark", isDark);
  localStorage.setItem("paperdash-theme", theme);
  renderAppSettingsOptions();
  if (APP.currentPaper && APP.activeTab === "overview") postRenderOverview();
  if (APP.activeTab === "board" && typeof BoardEditor !== "undefined") BoardEditor.renderNodesAndSvg();
}

function toggleTheme() {
  setTheme(getCurrentTheme() === "dark" ? "light" : "dark");
}

function openSettingsModal() {
  renderAppSettingsOptions();
  document.querySelectorAll("#app-settings-modal .pd-sec").forEach(sec => {
    sec.open = false;
    sec.classList.remove("closing");
  });
  openModal("app-settings-modal");
}

// Esc fecha as Configurações sem chegar ao módulo que está atrás; com uma lista ou uma janela de ajuda aberta, fecha só ela
window.addEventListener("keydown", (e) => {
  const modal = document.getElementById("app-settings-modal");
  if (e.key !== "Escape" || !modal || modal.classList.contains("hidden") || PDSelect.activeSelect || document.querySelector(".pd-btn-help")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeModal("app-settings-modal");
}, true);

// Botão só com ícone. Guarda o estado anterior para a transição rodar após o redesenho.
const SETTING_TOGGLE_STATE = {};

function settingToggle(id, on, label, onclick, icons, extraClass = "") {
  const was = id in SETTING_TOGGLE_STATE ? SETTING_TOGGLE_STATE[id] : on;
  SETTING_TOGGLE_STATE[id] = on;
  return `<button type="button" role="switch" aria-checked="${on}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"
    onclick="${onclick}" class="pd-tog ${extraClass}" data-on="${was}" data-next="${on}">${icons}${extraClass ? "" : '<svg class="pd-tog-slash" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16"/></svg>'}</button>`;
}

function playSettingToggles() {
  document.querySelectorAll("#app-settings-modal .pd-tog").forEach(btn => {
    if (btn.dataset.on === btn.dataset.next) return;
    void btn.offsetWidth; // aplica o estado antigo antes de trocar
    btn.dataset.on = btn.dataset.next;
  });
}

// Seções de Configurações: o <details> fecharia na hora, então a altura e a opacidade são animadas aqui.
document.addEventListener("click", (ev) => {
  const summary = ev.target.closest?.("#app-settings-modal .pd-sec > summary");
  if (!summary) return;
  ev.preventDefault();
  const sec = summary.parentElement;
  const body = summary.nextElementSibling;
  const opening = !sec.open || sec.classList.contains("closing");
  // parte de onde a animação anterior estiver, se houver uma em andamento
  const from = sec.open
    ? { height: `${body.offsetHeight}px`, opacity: getComputedStyle(body).opacity }
    : { height: "0px", opacity: 0, marginTop: "0px" };
  body.getAnimations().forEach(a => a.cancel());
  sec.open = true;
  sec.classList.toggle("closing", !opening);
  const to = opening
    ? { height: `${body.scrollHeight}px`, opacity: 1 }
    : { height: "0px", opacity: 0, marginTop: "0px" };
  body.style.overflow = "hidden";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anim = body.animate([from, to], { duration: reduced ? 0 : 280, easing: "ease" });
  // ao abrir, a rolagem acompanha o crescimento para o conteúdo aparecer sozinho,
  // sem deixar o título da seção sair por cima
  const scroller = sec.parentElement;
  const reveal = () => {
    const view = scroller.getBoundingClientRect();
    const box = sec.getBoundingClientRect();
    scroller.scrollTop += Math.max(0, Math.min(box.bottom + 12 - view.bottom, box.top - view.top - 8));
  };
  if (opening) {
    const follow = () => {
      reveal();
      if (anim.playState === "running") requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }
  anim.onfinish = () => {
    if (opening) reveal();
    body.style.overflow = "";
    if (!opening) {
      sec.open = false;
      sec.classList.remove("closing");
    }
  };
});

function renderAppSettingsOptions() {
  const container = document.getElementById("app-theme-options");
  if (!container) return;
  queueMicrotask(playSettingToggles);
  // o redesenho não pode apagar o valor e a unidade que a pessoa escolheu
  const kept = ["app-stopwatch-subtract-val", "app-stopwatch-subtract-unit"]
    .map(id => [id, document.getElementById(id)?.value]).filter(([, value]) => value !== undefined);
  queueMicrotask(() => kept.forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (field) field.value = value;
  }));
  // o cartão é redesenhado a cada ajuste: a lista precisa receber o visual do app de novo
  queueMicrotask(() => PDSelect.init(document.getElementById("app-settings-modal")));

  const showStopwatch = isStopwatchEnabled();
  const showHeaderMusic = isHeaderActionEnabled("music");
  const showHeaderPdf = isHeaderActionEnabled("pdf");
  const svg = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${d}</svg>`;
  container.innerHTML = `
    <div class="pd-tog-row">
      ${settingToggle("stopwatch", showStopwatch, `Cronômetro: ${showStopwatch ? "visível" : "oculto"}`, "toggleStopwatchVisibility()",
        svg('<path d="M10 2h4M12 2v3m0 4v4l2.5 2.5M19.5 6.5l-1.5 1.5"/><circle cx="12" cy="13" r="8"/>'))}
      ${settingToggle("music", showHeaderMusic, `Player de música: ${showHeaderMusic ? "visível" : "oculto"}`, "toggleHeaderActionVisibility('music')",
        svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'))}
      ${settingToggle("pdf", showHeaderPdf, `Leitor de PDF: ${showHeaderPdf ? "visível" : "oculto"}`, "toggleHeaderActionVisibility('pdf')",
        svg('<path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/><path d="M13 3.5V9h5.5M9 13h6M9 17h4"/>'))}
      ${HEADER_HIDEABLE.map(a => {
        const on = isHeaderActionEnabled(a.key);
        return settingToggle(a.key, on, `${a.label}: ${on ? "visível" : "oculto"}`, `toggleHeaderActionVisibility('${a.key}')`, svg(a.icon));
      }).join("")}
    </div>
    ${window.HeaderHelp ? `
    <button type="button" role="switch" aria-checked="${HeaderHelp.enabled()}" onclick="HeaderHelp.toggle(); renderAppSettingsOptions()" class="opt-toggle">
      <b>Ajuda dos botões</b>
      <span>Botão direito num botão do topo explica para que ele serve.</span>
    </button>` : ""}
  `;

  const stopwatchContainer = document.getElementById("app-stopwatch-options");
  if (stopwatchContainer) stopwatchContainer.innerHTML = `
    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">${TIMER_STATE.on ? "Alarme (contagem regressiva)" : "Ajustar Tempo do Cronômetro"}</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">${TIMER_STATE.on ? "Tempo restante" : "Tempo atual"}: <strong id="app-stopwatch-current-time" class="font-mono text-slate-700 dark:text-slate-200">${formatStopwatchTime(clockSeconds())}</strong></div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${TIMER_STATE.on ? `<button type="button" onclick="toggleTimer()" title="${TIMER_STATE.running ? "Pausar alarme" : "Iniciar alarme"}" aria-label="${TIMER_STATE.running ? "Pausar alarme" : "Iniciar alarme"}"
            class="pd-lift timer-btn shrink-0 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="${TIMER_STATE.running ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5l11 7-11 7z"}"/></svg>
          </button>` : ""}
          <button type="button" role="switch" aria-checked="${TIMER_STATE.on}" onclick="toggleTimerMode()" title="Modo alarme" aria-label="Modo alarme" data-on="${TIMER_STATE.on}"
            class="pd-lift timer-btn shrink-0 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.500"/><path d="M12 10v3.500l2 1.500M5 4L2.500 6.500M19 4l2.500 2.500"/></svg>
          </button>
        <button type="button" onclick="resetStopwatch()"
          class="pd-lift pd-lift-close px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/70 transition shrink-0">
          Zerar
        </button>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <input id="app-stopwatch-subtract-val" type="number" min="1" step="1" value="5"
          aria-label="Quantidade de tempo"
          class="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500" />
        <select id="app-stopwatch-subtract-unit" aria-label="Unidade de tempo" data-menu-min="0"
          class="px-2 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500">
          <option value="sec">seg</option>
          <option value="min" selected>min</option>
          <option value="hour">h</option>
        </select>
        <button type="button" onclick="adjustStopwatchTimeFromSettings(-1)" title="Retirar tempo" aria-label="Retirar tempo"
          class="pd-lift shrink-0 flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        </button>
        <button type="button" onclick="adjustStopwatchTimeFromSettings(1)" title="Somar tempo" aria-label="Somar tempo"
          class="pd-lift shrink-0 flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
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
    sidebarContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
        <div class="text-[11px] text-slate-500 dark:text-slate-400">
          Ícones desativados somem da barra lateral e não podem ser acessados. Use o botão direito num ícone para mostrar só ele.
        </div>
        ${hiddenTabs.size ? `
          <button type="button" onclick="showAllNavTabs()"
            class="block ml-auto text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:underline">
            Mostrar todos
          </button>
        ` : ""}
        <div class="pd-tog-row">
          ${getOrderedModules().map(m => {
          const visible = !hiddenTabs.has(m.id);
          return settingToggle(`nav-${m.id}`, visible, `${m.label}: ${visible ? "visível" : "oculto"}`, `toggleHiddenNavTab('${m.id}')`,
            `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>`);
        }).join("")}
        </div>
      </div>
    `;
  }

  const progContainer = document.getElementById("app-programming-options");
  if (progContainer && typeof PaperDashPlatform !== "undefined") {
    const cfg = PaperDashPlatform.getConfig();
    const detectedCfg = PaperDashPlatform.OS_CONFIGS[cfg.detectedOS] || PaperDashPlatform.OS_CONFIGS.linux;
    const mode = cfg.mode;
    const flagsSummary = [
      cfg.linkMath ? "-lm (C math)" : null,
      cfg.linkPthread ? "-pthread" : null,
      `executável: ${cfg.exeLabel}`,
      `compilador: ${cfg.cppCompiler}/${cfg.cCompiler}`
    ].filter(Boolean).join(" • ");

    progContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Sistema Operacional (C/C++)</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">
              Detectado: <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(detectedCfg.label)}</strong>${cfg.serverOS ? ` • Bridge: ${escapeHtml(PaperDashPlatform.OS_CONFIGS[cfg.serverOS]?.label || cfg.serverOS)}` : ""}
            </div>
          </div>
          <select aria-label="Sistema operacional para programação C/C++"
            onchange="PaperDashPlatform.setMode(this.value)"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-brand-500">
            <option value="auto" ${mode === "auto" ? "selected" : ""}>Automático (${escapeHtml(cfg.label)})</option>
            <option value="linux" ${mode === "linux" ? "selected" : ""}>Linux</option>
            <option value="windows" ${mode === "windows" ? "selected" : ""}>Windows</option>
            <option value="macos" ${mode === "macos" ? "selected" : ""}>macOS</option>
            <option value="android" ${mode === "android" ? "selected" : ""}>Android (Termux)</option>
          </select>
        </div>
        <div class="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-2 space-y-1">
          <div><span class="font-semibold">Perfil ativo:</span> ${escapeHtml(cfg.label)} (${escapeHtml(flagsSummary)})</div>
          <div class="truncate"><span class="font-semibold">Bridge:</span> <code class="font-mono">${escapeHtml(cfg.startCommand)}</code> ou <code class="font-mono">${escapeHtml(cfg.scriptCommand)}</code></div>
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
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Backup em pasta</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            ${connected ? `Conectado${email ? ` como ${escapeHtml(email)}` : ""}` : "Salve e restaure backups em uma pasta do computador"}
          </div>
        </div>
        <button type="button" onclick="closeModal('app-settings-modal'); if (typeof GDriveSync !== 'undefined') GDriveSync.openModal();"
          class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shrink-0 transition">
          ${connected ? "Gerenciar" : "Abrir"}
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
  if (typeof BoardEditor === "undefined") return;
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
  if (localStorage.getItem("paperdash-sidebar-hidden") === "1") queueMicrotask(() => setSidebarHidden(true));
  applySidebarState(saved);
}

// Barra lateral oculta: some por inteiro; o botão que a traz de volta só aparece com o mouse no lugar dele.
function isSidebarHidden() {
  return document.getElementById("desktop-sidebar")?.dataset.hidden === "true";
}

function setSidebarHidden(hidden) {
  const aside = document.getElementById("desktop-sidebar");
  const btn = document.getElementById("sidebar-toggle-btn");
  if (!aside || !btn) return;
  aside.dataset.hidden = String(!!hidden);
  try {
    localStorage.setItem("paperdash-sidebar-hidden", hidden ? "1" : "0");
  } catch (e) { }
  if (hidden) {
    btn.title = "Mostrar barra lateral";
    btn.setAttribute("aria-label", "Mostrar barra lateral");
  } else {
    applySidebarState(APP.sidebarCollapsed); // devolve o título de recolher/expandir
  }
  // quem desenha pelo tamanho da janela se ajusta depois da transição de largura
  setTimeout(() => window.dispatchEvent(new Event("resize")), 850);
}

function openSidebarHideMenu(x, y) {
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  menu.className = "fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
  menu.innerHTML = `<button type="button" class="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left">
    <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M16 9l-3 3 3 3"/></svg><span>Ocultar barra lateral</span></button>`;
  menu.firstElementChild.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    setSidebarHidden(true);
  });
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - r.width - 8, x)))}px`;
  menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - r.height - 8, y)))}px`;
}

document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest?.("#sidebar-toggle-btn")) return;
  e.preventDefault();
  if (isSidebarHidden()) setSidebarHidden(false);
  else openSidebarHideMenu(e.clientX, e.clientY);
});

function toggleSidebar() {
  if (isSidebarHidden()) return setSidebarHidden(false);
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

function getPdfRecordKey(rec = APP.currentPdfRecord) {
  if (!rec) return null;
  return `${rec.fileName || "documento.pdf"}::${rec.size || 0}`;
}

function updatePdfHeaderIndicatorLite() {
  const btn = document.getElementById("header-pdf-btn");
  const dot = document.getElementById("header-pdf-dot");
  const hasPdf = !!APP.currentPdfRecord;
  const isVisible = APP.activeTab === "pdf" || (APP.pdfSplitOpen && window.innerWidth >= 1024);
  if (btn) {
    btn.setAttribute("data-active", isVisible ? "true" : "false");
    btn.title = hasPdf
      ? `Leitor de PDF (${APP.currentPdfRecord.fileName || "documento.pdf"})`
      : "Abrir Leitor de PDF (Split View)";
  }
  if (dot) dot.classList.toggle("hidden", !hasPdf);
}

// Scripts do SPICE Studio em ordem de carga. Acrescentar aqui os módulos das próximas fases
// (spice-utils, spice-engine-*, spice-waveforms, ...) à medida que forem criados.
const SPICE_STUDIO_SCRIPTS = [
  "./js/spice/spice-utils.js",
  "./js/spice/spice-raw-parser.js",
  "./js/spice/spice-templates.js",
  "./js/spice/spice-engine-wasm.js",
  "./js/spice/spice-engine-ideal.js",
  "./js/spice/spice-models.js",
  "./js/spice/spice-engine-bridge.js",
  "./js/spice/spice-engine-adapter.js",
  "./js/spice/spice-netlist-editor.js",
  "./js/spice/spice-radial.js",
  "./js/spice/spice-waveforms.js",
  "./js/spice/spice-report.js",
  "./js/spice/spice-json-io.js",
  "./js/spice/spice-symbols.js",
  "./js/spice/spice-schematic.js",
  "./js/spice/spice-netlist-gen.js",
  "./js/spice/spice-probe.js",
  "./js/spice/spice-live.js",
  "./js/spice/spice-examples-explorer.js",
  "./js/spice/spice-model-code-editor.js",
  "./js/spice/spice-model-formats.js",
  "./js/spice/spice-model-import.js",
  "./js/spice/spice-design-editor.js",
  "./js/spice/spice-digital-models.js",
  "./js/spice/spice-digital-templates.js",
  "./js/spice/spice-models-explorer.js",
  "./js/spice/arduino/avr-chips.js",
  "./js/spice/arduino/atmega328p-map.js",
  "./js/spice/arduino/lcd-view.js",
  "./js/spice/arduino/servo-view.js",
  "./js/spice/arduino/oled-view.js",
  "./js/spice/arduino/arduino-programs.js",
  "./js/spice/arduino/arduino-examples.js",
  "./js/spice/arduino/arduino-code.js",
  "./js/spice/arduino/arduino-registers.js",
  "./js/spice/arduino/arduino-breaks.js",
  "./js/spice/arduino/arduino-elf.js",
  "./js/spice/arduino/arduino-dwarf.js",
  "./js/spice/arduino/avr-disasm.js",
  "./js/spice/arduino/arduino-memory.js",
  "./js/spice-studio.js"
];

function loadSpiceStudioModule() {
  if (typeof window.SpiceStudio !== "undefined") {
    return Promise.resolve(window.SpiceStudio);
  }
  if (APP._spiceStudioLoadPromise) return APP._spiceStudioLoadPromise;
  APP._spiceStudioLoadPromise = (async () => {
    for (const src of SPICE_STUDIO_SCRIPTS) {
      await loadScriptOnce(src);
    }
    if (typeof window.SpiceStudio === "undefined") {
      throw new Error("SpiceStudio não inicializado.");
    }
    return window.SpiceStudio;
  })().catch((err) => {
    APP._spiceStudioLoadPromise = null;
    throw err;
  });
  return APP._spiceStudioLoadPromise;
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
    document.head.appendChild(s);
  });
}
window.loadScriptOnce = loadScriptOnce;

function loadPdfViewerModule() {
  if (!ModuleState.canOpen("pdf")) return Promise.reject(new Error("O Leitor de PDF não está baixado."));
  if (typeof window.PDFViewer !== "undefined" && typeof window.pdfjsLib !== "undefined") {
    return Promise.resolve(window.PDFViewer);
  }
  if (APP._pdfViewerLoadPromise) return APP._pdfViewerLoadPromise;
  APP._pdfViewerLoadPromise = (async () => {
    if (typeof window.pdfjsLib === "undefined") {
      await loadScriptOnce("./vendor/pdfjs/pdf.min.js");
    }
    if (typeof window.PDFViewer === "undefined") {
      await loadScriptOnce("./js/pdf-viewer.js");
    }
    if (typeof window.PDFViewer === "undefined") {
      throw new Error("PDFViewer não inicializado.");
    }
    window.PDFViewer.bindGestures();
    if (APP.currentPdfRecord && (!Array.isArray(APP.currentPdfAnnotations) || !APP.currentPdfAnnotations.length)) {
      await window.PDFViewer.loadAnnotationsForCurrentPdf();
    }
    return window.PDFViewer;
  })().catch(err => {
    APP._pdfViewerLoadPromise = null;
    throw err;
  });
  return APP._pdfViewerLoadPromise;
}

function toggleSplitOrientation() {
  APP.splitOrientation = APP.splitOrientation === "vertical" ? "horizontal" : "vertical";
  localStorage.setItem("paperdash-split-orientation", APP.splitOrientation);
  syncPdfLayout();
  if (typeof PDFViewer !== "undefined" && typeof PDFViewer.renderToolbar === "function") {
    PDFViewer.renderToolbar();
  }
  if (typeof PDFViewer !== "undefined" && PDFViewer.pdfDoc) PDFViewer.onViewportResized();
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
    if (typeof PDFViewer !== "undefined" && PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  };

  resizer.addEventListener("pointerup", finishDrag);
  resizer.addEventListener("pointercancel", finishDrag);

  resizer.addEventListener("dblclick", (e) => {
    if (e.target.closest("#workspace-split-flip-btn")) return;
    APP.splitRatio = 50;
    localStorage.setItem("paperdash-split-ratio", "50");
    syncPdfLayout();
    if (typeof PDFViewer !== "undefined" && PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  });
}

function syncPdfLayout(forceRender = false) {
  const main = document.getElementById("main-content");
  const panel = document.getElementById("pdf-panel");
  const resizer = document.getElementById("workspace-split-resizer");
  if (!main || !panel) return;

  if (!ModuleState.canOpen("pdf")) APP.pdfSplitOpen = false;
  const isPdfTab = APP.activeTab === "pdf" && ModuleState.canOpen("pdf");
  const isBoardTab = APP.activeTab === "board";
  const isMarkdownTab = APP.activeTab === "markdown";
  const isLatexTab = APP.activeTab === "latex";
  const isSpiceTab = APP.activeTab === "spice";
  const isDesktopWide = window.innerWidth >= 1024;
  const showSplit = !isPdfTab && APP.pdfSplitOpen && isDesktopWide;
  const showPdf = isPdfTab || showSplit;

  document.body.classList.toggle("board-fullscreen-lock", isBoardTab);
  document.body.classList.toggle("md-studio-lock", isMarkdownTab);
  document.body.classList.toggle("latex-studio-lock", isLatexTab);
  document.body.classList.toggle("spice-studio-lock", isSpiceTab);
  const bodyShell = document.getElementById("app-body-shell");
  if (bodyShell) {
    bodyShell.classList.toggle("overflow-hidden", isBoardTab || isSpiceTab);
  }

  if (isPdfTab) {
    applyWorkspaceSplitStyles(main, panel, resizer, false, isBoardTab, isDesktopWide);
    main.className = "hidden";
    panel.className = `flex flex-col flex-none w-full min-w-0 min-h-0 overflow-hidden ${APP.headerCollapsed ? "pdf-tab-collapsed" : "pdf-tab-open"} bg-slate-100/70 dark:bg-slate-950/60`;
  } else if (showSplit) {
    applyWorkspaceSplitStyles(main, panel, resizer, true, isBoardTab, isDesktopWide);
    if (isSpiceTab) window.SpiceStudio?.onLayoutResize?.();
  } else {
    applyWorkspaceSplitStyles(main, panel, resizer, false, isBoardTab, isDesktopWide);
    main.className = (isBoardTab || isSpiceTab)
      ? "flex-1 p-0 pb-16 md:pb-0 min-w-0 min-h-0 flex flex-col overflow-hidden"
      : (isMarkdownTab || isLatexTab)
        ? "flex-1 p-2 sm:p-3 pb-20 md:pb-1.5 min-w-0 min-h-0 flex flex-col"
        : "flex-1 p-4 sm:p-6 pb-24 md:pb-10 min-w-0";
    panel.className = "hidden flex-col min-w-0 bg-slate-100/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800";
  }

  if (showPdf) {
    if (typeof PDFViewer !== "undefined") {
      PDFViewer.ensureRendered(forceRender);
    } else {
      updatePdfHeaderIndicatorLite();
      const vp = document.getElementById("pdf-viewport");
      if (vp && !vp.dataset.pdfLoading) {
        vp.dataset.pdfLoading = "1";
        vp.innerHTML = `<div class="h-full min-h-[240px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-2"><span class="w-3.5 h-3.5 rounded-full border-2 border-brand-500 border-t-transparent animate-spin"></span><span>Carregando Leitor de PDF...</span></div>`;
      }
      loadPdfViewerModule().then(() => {
        if (vp) delete vp.dataset.pdfLoading;
        const stillVisible = APP.activeTab === "pdf" || (APP.pdfSplitOpen && window.innerWidth >= 1024);
        if (stillVisible) PDFViewer.ensureRendered(forceRender);
      }).catch(() => {
        if (vp) {
          delete vp.dataset.pdfLoading;
          vp.innerHTML = `<div class="p-6 text-center text-xs text-rose-600 dark:text-rose-400">Não foi possível carregar o Leitor de PDF.</div>`;
        }
      });
    }
  } else {
    if (typeof PDFViewer !== "undefined") PDFViewer.renderHeaderIndicator();
    else updatePdfHeaderIndicatorLite();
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
  if (!ModuleState.canOpen("pdf")) return switchTab("pdf");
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

  await loadPdfViewerModule();
  await PDFViewer.ensureRendered();
  await PDFViewer.goToPage(p, true);
}

window.addEventListener("resize", () => {
  syncPdfLayout();
  if (typeof PDFViewer !== "undefined") PDFViewer.onViewportResized();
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
  await switchProjectScope(paperId);
  APP.currentPaper = paper;
  APP.currentUserState = state;
  loadStopwatchFromCurrentContext();
  localStorage.setItem("paperdash-last-paper", paperId);
  if (window.LibraryExplorer) LibraryExplorer.refresh();
  if (typeof BoardEditor !== "undefined") await BoardEditor.loadForCurrentContext();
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
  applyHeaderFloatingActions();
  initHeaderActionsDrag();
  initHeaderCollapse();
  applyStopwatchVisibility();
  applyHeaderActionsVisibility();
  bindSectionHighlightEvents();
  renderStopwatchDisplay();
  // Proteção contra limpeza automática, pedida sozinha (quem concede é o navegador)
  navigator.storage?.persisted?.().then((on) => on || navigator.storage.persist?.()).catch(() => {});
  // Limpeza de dados pedida na página Armazenamento: antes de qualquer módulo abrir os dados
  if (localStorage.getItem("paperdash-clear-pending")) await loadStorageModule().then(() => window.PaperStorage.runPendingClear()).catch(console.warn);
  await ModuleState.refresh().catch(console.warn);
  await loadBootModules();
  if (typeof MusicPlayer !== "undefined") MusicPlayer.init();
  bindDeepDiveImageShortcuts();
  restoreActiveTab();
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
  try {
    await DB.open();
    try {
      const savedPdf = await DB.getActivePdf();
      if (savedPdf && savedPdf.data) {
        APP.currentPdfRecord = savedPdf;
        const pdfKey = getPdfRecordKey(savedPdf);
        if (pdfKey) {
          const annRec = await DB.getPdfAnnotations(pdfKey);
          APP.currentPdfAnnotations = Array.isArray(annRec?.items) ? annRec.items : [];
        }
      }
    } catch (pdfErr) {
      console.warn("Aviso ao restaurar PDF ativo:", pdfErr);
    }
    if (typeof PDFViewer !== "undefined") PDFViewer.renderHeaderIndicator();
    else updatePdfHeaderIndicatorLite();

    const papers = await DB.getAllPapers();
    if (papers.length) {
      const lastId = localStorage.getItem("paperdash-last-paper");
      const initial = papers.find(p => p.paper_id === lastId) || papers[0];
      await loadPaperById(initial.paper_id);
    } else {
      await createBlankProject({ quiet: true });
    }
  } catch (err) {
    console.error("Erro ao iniciar IndexedDB:", err);
    DB.available = false;
    setEmptyWorkspace();
    showToast("Rodando em memória (IndexedDB indisponível neste contexto).", "info");
  }

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    // Primeira visita: os módulos acabaram de ser separados; já marca os que não estão baixados
    navigator.serviceWorker.addEventListener("controllerchange", () => ModuleState.refresh().then(renderNavigation).catch(console.warn));
    navigator.serviceWorker.register("./sw.js").catch((swErr) => {
      console.warn("Aviso ao registrar Service Worker:", swErr);
    });
  }
});
