/* O leitor de PDF na tela: aba própria ou ao lado do que estiver aberto. Vem sempre, mesmo com o leitor não baixado. */

function applyWorkspaceSplitStyles(main, panel, resizer, showSplit, isFull, isDesktopWide) {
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
    main.className = isFull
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
    main.className = isFull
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

function updatePdfHeaderIndicator() {
  if (typeof PDFViewer !== "undefined") PDFViewer.renderHeaderIndicator();
  else updatePdfHeaderIndicatorLite();
}

// Sem o leitor carregado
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

// O leitor, com as marcações do PDF aberto
let pdfViewerReady = null;
function loadPdfViewerModule() {
  return (pdfViewerReady ||= loadModule("pdf").then(async (viewer) => {
    viewer.bindGestures();
    if (APP.currentPdfRecord && (!Array.isArray(APP.currentPdfAnnotations) || !APP.currentPdfAnnotations.length)) {
      await viewer.loadAnnotationsForCurrentPdf();
    }
    return viewer;
  }).catch((err) => { pdfViewerReady = null; throw err; }));
}

// Abre um PDF vindo de outra janela (pasta do computador, Drive), mesmo com o leitor ainda não carregado. Devolve o leitor
async function openPdfData(buffer, name) {
  const viewer = await loadPdfViewerModule();
  await viewer.saveAndOpen(buffer, name);
  return viewer;
}

function toggleSplitOrientation() {
  APP.splitOrientation = APP.splitOrientation === "vertical" ? "horizontal" : "vertical";
  localStorage.setItem("paperdash-pdf-divisao-orientation", APP.splitOrientation);
  syncPdfLayout();
  if (typeof PDFViewer !== "undefined" && typeof PDFViewer.renderToolbar === "function") {
    PDFViewer.renderToolbar();
  }
  if (typeof PDFViewer !== "undefined" && PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  studioOf(moduleOfTab(APP.activeTab))?.onLayoutResize?.();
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
    localStorage.setItem("paperdash-pdf-divisao-ratio", String(Math.round(APP.splitRatio)));
    if (typeof PDFViewer !== "undefined" && PDFViewer.pdfDoc) PDFViewer.onViewportResized();
  };

  resizer.addEventListener("pointerup", finishDrag);
  resizer.addEventListener("pointercancel", finishDrag);

  resizer.addEventListener("dblclick", (e) => {
    if (e.target.closest("#workspace-split-flip-btn")) return;
    APP.splitRatio = 50;
    localStorage.setItem("paperdash-pdf-divisao-ratio", "50");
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
  const active = moduleOfTab(APP.activeTab), screen = active?.screen || {}; // "tela" no modulo.json
  const isFull = screen.margin === "nenhuma";
  const isDesktopWide = window.innerWidth >= 1024;
  const showSplit = !isPdfTab && APP.pdfSplitOpen && isDesktopWide;
  const showPdf = isPdfTab || showSplit;

  for (const m of allModules()) if (m.screen?.bodyClass) document.body.classList.toggle(m.screen.bodyClass, m === active);
  const bodyShell = document.getElementById("app-body-shell");
  if (bodyShell) {
    bodyShell.classList.toggle("overflow-hidden", isFull);
  }

  if (isPdfTab) {
    applyWorkspaceSplitStyles(main, panel, resizer, false, false, isDesktopWide);
    main.className = "hidden";
    panel.className = `flex flex-col flex-none w-full min-w-0 min-h-0 overflow-hidden ${APP.headerCollapsed ? "pdf-tab-collapsed" : "pdf-tab-open"} bg-slate-100/70 dark:bg-slate-950/60`;
  } else if (showSplit) {
    applyWorkspaceSplitStyles(main, panel, resizer, true, screen.splitMargin === "nenhuma", isDesktopWide);
    studioOf(active)?.onLayoutResize?.();
  } else {
    applyWorkspaceSplitStyles(main, panel, resizer, false, false, isDesktopWide);
    main.className = isFull
      ? "flex-1 p-0 pb-16 md:pb-0 min-w-0 min-h-0 flex flex-col overflow-hidden"
      : screen.margin === "curta"
        ? "flex-1 p-2 sm:p-3 pb-20 md:pb-1.5 min-w-0 min-h-0 flex flex-col"
        : "flex-1 p-4 sm:p-6 pb-24 md:pb-10 min-w-0";
    panel.className = "hidden flex-col min-w-0 bg-slate-100/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800";
  }

  if (!showPdf) {
    window.PdfFiles?.close();
    window.PDFViewer?.closeAreaViews();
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
    updatePdfHeaderIndicator();
  }
}

function togglePdfFromHeader() {
  const isDesktopWide = window.innerWidth >= 1024;
  if (isDesktopWide) {
    if (APP.activeTab === "pdf") {
      APP.pdfSplitOpen = true;
      switchTab(APP.lastStudyTab || "visao-geral");
    } else {
      APP.pdfSplitOpen = !APP.pdfSplitOpen;
      syncPdfLayout();
    }
  } else {
    if (APP.activeTab === "pdf") {
      switchTab(APP.lastStudyTab || "visao-geral");
    } else {
      switchTab("pdf");
    }
  }
}

function togglePdfMode() {
  if (APP.activeTab === "pdf") {
    APP.pdfSplitOpen = true;
    switchTab(APP.lastStudyTab || "visao-geral");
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
