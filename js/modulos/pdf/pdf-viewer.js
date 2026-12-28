/* =========================================================================
   9.5 LEITOR DE PDF EMBUTIDO (PDF.js + SPLIT VIEW + ABA DEDICADA + 1 PDF)
========================================================================= */

/* Aqui ficam o estado, abrir e guardar o PDF e as marcações, e as configurações. O resto do objeto vem dos outros arquivos da pasta,
   por assunto. Eles são carregados antes deste (ver modulo.json) e entram todos juntos no fim: PDFViewer só existe quando está completo. */
const PDFViewer = {
  pdfDoc: null,
  numPages: 0,
  currentPage: 1,
  renderedPages: new Set(),
  renderingPages: new Set(),
  observer: null,
  searchOpen: false,
  searchOptionsOpen: false,
  searchCaseSensitive: false,
  searchHighlightColor: "yellow",
  searchMatches: [],
  searchOccurrences: [],
  searchMatchIdx: -1,
  renderedKey: null,
  page1Size: null,
  renderedZoom: 1.0,
  minZoom: 0.5,
  maxZoom: 10.0,
  lastFocusClient: null,
  scrollTimer: null,
  resizeTimer: null,
  wheelCommitTimer: null,
  pinchState: null,
  tapCandidate: null,
  gesturesBound: false,
  pdfFullscreen: false,

  togglePdfFullscreen(forceState) {
    this.pdfFullscreen = typeof forceState === "boolean" ? forceState : !this.pdfFullscreen;
    const panel = document.getElementById("pdf-panel");
    const btn = document.getElementById("pdf-fullscreen-btn");
    if (panel) panel.classList.toggle("is-pdf-fullscreen", this.pdfFullscreen);
    if (btn) {
      btn.innerHTML = this.pdfFullscreen
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5" /></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>`;
      const lbl = this.pdfFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do leitor PDF";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.pdfFullscreen ? "Sair da tela cheia" : "Tela cheia do leitor PDF");
      btn.setAttribute("aria-pressed", this.pdfFullscreen ? "true" : "false");
    }
  },
  lastViewportWidth: 0,
  lastCentralTap: null,
  lastTouchEndTime: 0,
  lastTouchActivity: 0,
  lastMouseRightDown: 0,
  finger1Anchor: null,
  secondFingerTap: null,
  lastSecondFingerTap: null,
  lastStrokeFinishTime: 0,
  isMouseSelecting: false,
  selectionTimer: null,
  activeStroke: null,
  _strokePathCache: new WeakMap(),

  HIGHLIGHT_COLORS: {
    yellow: { label: "Amarelo", bg: "rgba(250, 204, 21, 0.40)", strokeHi: "rgba(250, 204, 21, 0.42)", strokePen: "#eab308", swatch: "#facc15" },
    green: { label: "Verde", bg: "rgba(74, 222, 128, 0.36)", strokeHi: "rgba(74, 222, 128, 0.38)", strokePen: "#16a34a", swatch: "#4ade80" },
    blue: { label: "Azul", bg: "rgba(96, 165, 250, 0.36)", strokeHi: "rgba(96, 165, 250, 0.38)", strokePen: "#2563eb", swatch: "#60a5fa" },
    pink: { label: "Rosa", bg: "rgba(244, 114, 182, 0.36)", strokeHi: "rgba(244, 114, 182, 0.38)", strokePen: "#db2777", swatch: "#f472b6" }
  },

  getPdfKey(rec = APP.currentPdfRecord) {
    if (!rec) return null;
    return `${rec.fileName || "documento.pdf"}::${rec.size || 0}`;
  },

  async loadAnnotationsForCurrentPdf() {
    const key = this.getPdfKey();
    if (!key) {
      APP.currentPdfAnnotations = [];
      this.renderAnnotationsSidebar();
      return;
    }
    if (DB.available) {
      try {
        const rec = await DB.getPdfAnnotations(key);
        APP.currentPdfAnnotations = Array.isArray(rec?.items) ? rec.items : [];
        this.renderAnnotationsSidebar();
        return;
      } catch (err) {
        console.warn("Aviso ao carregar marcações do PDF:", err);
      }
    }
    APP.currentPdfAnnotations = [];
    this.renderAnnotationsSidebar();
  },

  async persistCurrentPdfAnnotations() {
    this.renderAnnotationsSidebar();
    const key = this.getPdfKey();
    if (!key || !DB.available) return;
    try {
      await DB.savePdfAnnotations({
        pdf_key: key,
        updatedAt: new Date().toISOString(),
        items: APP.currentPdfAnnotations || []
      });
    } catch (err) {
      console.warn("Erro ao salvar marcações do PDF:", err);
      showToast("Marcação salva em memória (erro ao gravar no IndexedDB).", "info");
    }
  },

  selectedStrokeId: null,

  activeShape: null,

  strokeRedoStack: [],

  formatBytes(bytes) {
    if (!bytes) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  },

  ensureWorker() {
    if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.min.js";
    }
  },

  async saveAndOpen(arrayBuffer, fileName) {
    const bytes = new Uint8Array(arrayBuffer);
    const header = String.fromCharCode(...bytes.slice(0, 5));
    if (header !== "%PDF-") {
      showToast("O arquivo selecionado não é um PDF válido.", "error");
      return;
    }

    const storedCopy = arrayBuffer.slice(0);
    const record = {
      slot_id: "active",
      fileName: fileName || "documento.pdf",
      size: storedCopy.byteLength,
      updatedAt: new Date().toISOString(),
      data: storedCopy
    };

    APP.currentPdfRecord = record;
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    if (DB.available) {
      try {
        await DB.saveActivePdf(record);
      } catch (err) {
        console.warn("Erro ao salvar PDF no IndexedDB:", err);
        showToast("PDF aberto em memória (não foi possível gravar no IndexedDB).", "info");
      }
    }
    await this.loadAnnotationsForCurrentPdf();

    this.currentPage = 1;
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchOptionsOpen = false;
    this.searchMatchIdx = -1;
    APP.pdfSearchQuery = "";
    this.renderedKey = null;
    this.page1Size = null;
    this.renderHeaderIndicator();
    this.renderSelectionPopover();

    if (!this.isPanelVisible()) {
      if (window.innerWidth >= 1024 && APP.activeTab !== "pdf") {
        APP.pdfSplitOpen = true;
      } else {
        APP.activeTab = "pdf";
        renderNavigation();
      }
    }

    syncPdfLayout(true);
    showToast(`PDF ativo salvo: ${record.fileName}`, "success");
  },

  async removeActivePdf() {
    if (DB.available) {
      try { await DB.clearActivePdf(); } catch (err) { console.warn(err); }
    }
    if (this.pdfDoc) {
      try { await this.pdfDoc.destroy(); } catch (_) { }
    }
    this.pdfDoc = null;
    this.numPages = 0;
    this.currentPage = 1;
    this.renderedKey = null;
    this.page1Size = null;
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchOptionsOpen = false;
    this.searchMatchIdx = -1;
    APP.currentPdfRecord = null;
    APP.pdfSearchQuery = "";
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    APP.currentPdfAnnotations = [];
    this.renderHeaderIndicator();
    this.renderToolbar();
    this.renderSelectionPopover();
    this.renderEmptyUpload();
    showToast("PDF removido do armazenamento local.", "info");
  },

  loadTutorialTestPdf() {
    const bin = atob(TUTORIAL_TEST_PDF_BASE64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.saveAndOpen(bytes.buffer, "tutorial-paperdash-teste.pdf");
  },

  isPanelVisible() {
    const panel = document.getElementById("pdf-panel");
    return panel && !panel.classList.contains("hidden");
  },

  renderHeaderIndicator() {
    const dot = document.getElementById("header-pdf-dot");
    const btn = document.getElementById("header-pdf-btn");
    const hasPdf = !!APP.currentPdfRecord;
    if (dot) dot.classList.toggle("hidden", !hasPdf);

    if (btn) {
      const isOpen = this.isPanelVisible();
      btn.dataset.active = isOpen ? "true" : "false";
      btn.setAttribute("aria-pressed", isOpen ? "true" : "false");
      btn.title = isOpen
        ? (APP.activeTab === "pdf" ? "Voltar para Split View" : "Fechar Split View do PDF")
        : (hasPdf ? "Abrir Leitor de PDF (Split View)" : "Carregar ou Abrir PDF");
    }
  },

  async readAndLoadFile(file) {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      showToast("Selecione um arquivo com extensão .pdf.", "error");
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      await this.saveAndOpen(buf, file.name);
    } catch (err) {
      console.error(err);
      showToast("Não foi possível ler o arquivo PDF.", "error");
    }
  },

  refreshAllAnnotations() {
    const vp = document.getElementById("pdf-viewport");
    if (vp) {
      vp.querySelectorAll(".pdf-page-wrap").forEach(wrap => {
        const pageNum = parseInt(wrap.dataset.page, 10);
        if (!Number.isFinite(pageNum)) return;
        this.renderPageHighlights(pageNum);
        this.renderPageDraws(pageNum);
      });
    }
    this.renderToolbar();
  }
};

function openPdfSettingsModal() {
  renderPdfSettingsOptions();
  openModal("pdf-settings-modal");
}

function renderPdfSettingsOptions() {
  const container = document.getElementById("pdf-view-mode-options");
  if (!container) return;

  const options = [
    {
      id: "scroll",
      title: "Tira longa",
      desc: "Todas as páginas em fluxo contínuo vertical.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3h10a1 1 0 011 1v4a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zm0 9h10a1 1 0 011 1v4a1 1 0 01-1 1H7a1 1 0 01-1-1v-4a1 1 0 011-1zm0 9h10"/>`
    },
    {
      id: "single",
      title: "Uma página",
      desc: "Exibe apenas uma página centralizada por vez.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z"/>`
    },
    {
      id: "double",
      title: "Duas páginas",
      desc: "Exibe pares de páginas lado a lado como livro aberto.",
      icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 5a2 2 0 012-2h5v18H6a2 2 0 01-2-2V5zm16 0a2 2 0 00-2-2h-5v18h5a2 2 0 002-2V5z"/>`
    }
  ];

  container.innerHTML = options.map(opt => {
    const active = APP.pdfViewMode === opt.id;
    return `
      <button type="button" onclick="setPdfViewMode('${opt.id}')" title="${opt.desc}"
        class="p-2.5 rounded-xl border flex flex-col items-center justify-center text-center gap-2 transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 shadow-sm' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${opt.icon}</svg>
        </div>
        <div class="text-xs font-semibold leading-tight text-slate-900 dark:text-white">${opt.title}</div>
      </button>
    `;
  }).join("");

  const toggleHost = document.getElementById("pdf-annots-sidebar-toggle");
  if (toggleHost) {
    const enabled = !!APP.pdfAnnotsSidebarOpen;
    toggleHost.innerHTML = `
      <button type="button" onclick="PDFViewer.toggleAnnotationsSidebar()"
        class="w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition ${enabled ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 shadow-sm' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Painel lateral de marcações</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Exibe uma tira à direita com atalhos para destaques e traços.</div>
        </div>
        <span class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${enabled ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}">
          <span class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${enabled ? 'translate-x-4' : 'translate-x-0'}"></span>
        </span>
      </button>
    `;
  }
}

async function setPdfViewMode(mode) {
  if (!["scroll", "single", "double"].includes(mode)) return;
  APP.pdfViewMode = mode;
  APP.pdfFitWidth = true;
  localStorage.setItem("paperdash-pdf-view-mode", mode);
  renderPdfSettingsOptions();
  if (PDFViewer.pdfDoc) {
    await PDFViewer.buildPageContainers();
  } else {
    PDFViewer.renderToolbar();
  }
}

function triggerPdfUpload() {
  document.getElementById("pdf-file-input")?.click();
}

function handlePdfFileSelect(e) {
  const file = e.target?.files?.[0];
  if (file) PDFViewer.readAndLoadFile(file);
  e.target.value = "";
}

Object.assign(PDFViewer, window.PDFViewerParts);

// "const" não cria window.PDFViewer, e o carregador sob demanda (js/base/modulos.js) procura por ele
window.PDFViewer = PDFViewer;
