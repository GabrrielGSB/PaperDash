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
    this.eraseUndo = [];
    this.strokeRedoStack = [];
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

  // Escrevendo, cada traço grava o seu, mas só quando a mão descansa: no meio de uma palavra, a gravação atrasaria a letra seguinte
  marksTimer: 0,
  marksWaiting: 0, // desde quando há algo por gravar
  persistSoon() {
    this.marksChanged();
    this.marksWaiting ||= performance.now();
    const left = () => this.marksWaiting + 8000 - performance.now(); // escrevendo sem parar, grava mesmo assim a cada 8 s
    clearTimeout(this.marksTimer);
    this.marksTimer = setTimeout(() => (this.activeStroke && left() > 0 ? this.persistSoon() : this.persistCurrentPdfAnnotations()), Math.max(0, Math.min(500, left())));
  },
  // O que ainda espera é gravado já: a página vai fechar, ou outro PDF vai abrir
  flushMarks() { return this.marksWaiting ? this.persistCurrentPdfAnnotations() : Promise.resolve(); },

  // O número no botão e o painel. A barra inteira não precisa ser refeita por causa de uma marcação
  marksChanged() {
    this.syncMarkCount();
    this.renderAnnotationsSidebar();
  },

  async persistCurrentPdfAnnotations() {
    clearTimeout(this.marksTimer);
    this.marksWaiting = 0;
    this.marksChanged();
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

  // Guarda o PDF na lista (js/modulos/pdf/pdf-files.js) e abre
  async saveAndOpen(arrayBuffer, fileName) {
    const record = await PdfFiles.add(arrayBuffer, fileName || "documento.pdf", PdfFiles.open ? PdfFiles.folderId : null);
    if (!record) {
      showToast("O arquivo selecionado não é um PDF válido.", "error");
      return;
    }
    await this.showRecord(record);
    PdfFiles.render();
    showToast(`PDF guardado no navegador: ${record.fileName}`, "success");
  },

  // Põe no leitor um PDF da lista
  async showRecord(record) {
    await this.flushMarks();
    this.closeAreaViews();
    this.freeInk("ink");
    APP.currentPdfRecord = record;
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    if (DB.available && record.file_id) await DB.setActivePdf(record.file_id).catch((err) => console.warn("PDF aberto:", err));
    await this.loadAnnotationsForCurrentPdf();
    this.currentPage = 1;
    this.resetSearch();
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
  },

  resetSearch() {
    this.searchRun++;
    this.searchTexts = new Map();
    this.searchMatches = [];
    this.searchOccurrences = [];
    this.searchOptionsOpen = false;
    this.searchMatchIdx = -1;
    APP.pdfSearchQuery = "";
  },

  stripPdfExt(name) {
    return String(name || "").replace(/\.pdf$/i, "");
  },

  async renameActivePdf(value) {
    const id = APP.currentPdfRecord?.file_id;
    await this.flushMarks(); // as marcações mudam de nome junto, no banco
    if (id) await PdfFiles.rename(id, value);
    this.syncTitle();
    PdfFiles.render();
  },

  // Só o campo muda: redesenhar a barra aqui engoliria o clique num botão dela, que é o que tira o foco do campo
  syncTitle() {
    const input = document.getElementById("pdf-title-input"), rec = APP.currentPdfRecord;
    if (!input || !rec) return;
    input.value = input.defaultValue = this.stripPdfExt(rec.fileName);
    input.parentElement.title = `${rec.fileName} (${this.formatBytes(rec.size)})`;
  },

  // Tira o PDF do leitor. Quem o exclui do navegador é PdfFiles.erase()
  async closePdf() {
    await this.flushMarks();
    this.closeAreaViews();
    this.observer?.disconnect();
    this.observer = null;
    this.resetRenders();
    this.freeInk("ink");
    if (DB.available) {
      try { await DB.clearActivePdf(); } catch (err) { console.warn(err); }
    }
    APP.currentPdfRecord = null;
    if (this.pdfDoc) {
      try { await this.pdfDoc.destroy(); } catch (_) { }
    }
    this.pdfDoc = null;
    this.numPages = 0;
    this.currentPage = 1;
    this.renderedKey = null;
    this.page1Size = null;
    this.resetSearch();
    APP.pdfMarkMode = false;
    APP.pendingPdfSelection = null;
    APP.currentPdfAnnotations = [];
    this.renderHeaderIndicator();
    this.renderToolbar();
    this.renderSelectionPopover();
    this.renderEmptyUpload();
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
    for (const pageNum of this.livePages) {
      this.renderPageHighlights(pageNum);
      this.renderPageDraws(pageNum);
    }
    this.marksChanged();
  }
};

// Janelas e popovers do leitor, soltos fora do painel: com o PDF ao lado de outra aba, herdariam a fonte dela
for (const id of ["pdf-settings-modal", "pdf-highlight-modal", "pdf-context-menu", "pdf-selection-popover"]) window.PDFonts?.scope(document.getElementById(id), "pdf");

function openPdfSettingsModal() {
  renderPdfSettingsOptions();
  openModal("pdf-settings-modal");
}

function renderPdfSettingsOptions() {
  PDFViewer.renderCornerOptions();
  PDFViewer.renderScrubOption();
  const exportBtn = document.getElementById("pdf-export-btn");
  if (exportBtn) exportBtn.disabled = !APP.currentPdfRecord;
  renderPdfSideOptions();
  const body = document.querySelector("#pdf-settings-modal .pdf-win-body");
  if (body) window.PDFonts?.row("pdf", body);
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
      desc: "Uma página por vez. Deslize para os lados ou toque nas laterais para passar.",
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
      <button type="button" onclick="setPdfViewMode('${opt.id}')" title="${opt.desc}" aria-pressed="${active}" class="pdf-btn pdf-mode ${active ? "is-on" : ""}">
        <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">${opt.icon}</svg>
        <span>${opt.title}</span>
      </button>
    `;
  }).join("");

  const toggleHost = document.getElementById("pdf-annots-sidebar-toggle");
  if (toggleHost) {
    const enabled = !!APP.pdfAnnotsSidebarOpen;
    toggleHost.innerHTML = `
      <button type="button" role="switch" aria-checked="${enabled}" onclick="PDFViewer.toggleAnnotationsSidebar()" class="opt-toggle">
        <b>Painel lateral de marcações</b>
        <span>Uma tira à direita com atalhos para destaques e traços.</span>
      </button>
    `;
  }
}

// Os módulos à vista na barra lateral: escolhido um, ele abre à esquerda do PDF
function renderPdfSideOptions() {
  const host = document.getElementById("pdf-side-options");
  if (!host) return;
  const tabs = getOrderedModules().filter((tab) => tab.id !== "pdf" && !isNavTabHidden(tab.id) && ModuleState.canOpen(tab.id));
  const wide = window.innerWidth >= 1024;
  host.innerHTML = `
    ${tabs.length ? `<div class="pdf-side-tabs">${tabs.map((tab) => {
      const on = APP.pdfSplitOpen && APP.activeTab === tab.id;
      return `<button type="button" ${wide ? "" : "disabled"} onclick="openBesidePdf('${tab.id}')" title="${escapeHtml(tab.label)}" aria-pressed="${on}" class="pdf-btn pdf-mode ${on ? "is-on" : ""}">
        <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">${tab.icon}</svg>
        <span>${escapeHtml(tab.label.replace(/ Studio$/, ""))}</span>
      </button>`;
    }).join("")}</div>` : ""}
    <p class="pdf-win-hint">${!wide ? "Precisa de uma janela mais larga para mostrar os dois lado a lado."
      : tabs.length ? "Aparecem os módulos ligados na barra lateral. O escolhido abre à esquerda do PDF."
      : "Nenhum outro módulo está ligado na barra lateral. Ligue nas Configurações do app."}</p>
  `;
}

function openBesidePdf(tabId) {
  closeModal("pdf-settings-modal");
  if (PDFViewer.pdfFullscreen) PDFViewer.togglePdfFullscreen(false);
  const beside = APP.pdfSplitOpen && APP.activeTab !== "pdf";
  // Vindo do PDF em aba própria, abre lado a lado; quem já dividiu a tela mantém a posição que escolheu
  if (!beside && APP.splitOrientation !== "horizontal") {
    APP.splitOrientation = "horizontal";
    localStorage.setItem("paperdash-pdf-divisao-orientation", "horizontal");
  }
  APP.pdfSplitOpen = true;
  if (APP.activeTab === tabId) syncPdfLayout();
  else switchTab(tabId);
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
PDFViewer.initCorner();
PDFViewer.initScrub();
document.addEventListener("visibilitychange", () => { if (document.hidden) PDFViewer.flushMarks(); });
window.addEventListener("pagehide", () => PDFViewer.flushMarks());
